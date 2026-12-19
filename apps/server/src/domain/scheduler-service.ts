import { ulid } from 'ulid';
import { and, desc, eq } from 'drizzle-orm';
import { addDaysToDateKey, dateKeyInTimeZone, zonedDateTimeToUtcIso } from '@workplatform/shared';
import { db } from '../db/index.js';
import {
  tasks,
  taskDependencies,
  plans,
  planVersions,
  scheduleAllocations,
} from '../db/schema.js';
import { config, nowIso } from '../config.js';
import { appendDomainEventTx, broadcastSse } from './events.js';
import { assertDagAcyclic } from './goal-service.js';

export interface ProposedSlot {
  taskId: string;
  displayCode: string;
  title: string;
  categoryDir: string;
  startAt: string;
  endAt: string;
  durationMinutes: number;
  energyCost: number;
  reasonCodes: string[];
}

export interface ScheduleProposalResult {
  planId: string;
  planVersionId: string;
  versionNo: number;
  windowStart: string;
  windowEnd: string;
  dailyEnergyBudget: number;
  dailyFocusMinutes: number;
  allocations: ProposedSlot[];
  conflicts: Array<{ taskId: string; displayCode: string; code: string; message: string }>;
  unscheduledTasks: Array<{ taskId: string; displayCode: string; title: string; reason: string }>;
}

function addDaysIsoDate(baseIso: string, dayOffset: number): string {
  const baseDay = dateKeyInTimeZone(new Date(baseIso), config.appTimezone);
  return addDaysToDateKey(baseDay, dayOffset);
}

/**
 * 确定性排期优化器：
 * 1) 对候选任务与前置依赖做拓扑排序（确保 finish_to_start 上游先于下游排期）；
 * 2) 尊重已锁定日程块（locked=true）占用的时间与精力配额；
 * 3) 每天按工作日/周末窗口分配专注时段，严格不超过 dailyEnergyBudget 与 dailyFocusMinutes；
 * 4) 产出可审阅、可回滚的 plan_versions(status='draft')，绝不未经确认覆盖正式日程。
 */
export function proposeDeterministicSchedule(input: {
  goalId?: string;
  planTitle?: string;
  taskIds?: string[];
  windowStart?: string;
  windowEnd?: string;
  dailyEnergyBudget?: number;
  dailyFocusMinutes?: number;
}): ScheduleProposalResult {
  const now = new Date();
  const windowStart = input.windowStart || now.toISOString();
  const windowEnd =
    input.windowEnd || new Date(now.getTime() + 7 * 24 * 3600 * 1000).toISOString();
  const dailyEnergyBudget = Math.max(2, Math.min(20, input.dailyEnergyBudget ?? 8));
  const dailyFocusMinutes = Math.max(30, Math.min(480, input.dailyFocusMinutes ?? 180));

  const allTasks = db.select().from(tasks).all().filter((t) => !t.deletedAt);
  const taskMap = new Map(allTasks.map((t) => [t.id, t]));
  const allDeps = db.select().from(taskDependencies).all();
  assertDagAcyclic(allDeps);

  // 选择候选未完成任务
  const candidateTasks = (
    input.taskIds && input.taskIds.length > 0
      ? input.taskIds.map((id) => taskMap.get(id)).filter((t): t is NonNullable<typeof t> => Boolean(t))
      : allTasks.filter((t) => t.status === 'todo' || t.status === 'doing')
  ).filter((t) => t.status !== 'done' && t.status !== 'canceled');

  // 计算拓扑层级（上游未完成任务越深，层级越靠后）
  const depthMemo = new Map<string, number>();
  function getDepth(tid: string, seen = new Set<string>()): number {
    if (depthMemo.has(tid)) return depthMemo.get(tid)!;
    if (seen.has(tid)) return 0;
    seen.add(tid);
    const upstreams = allDeps.filter((d) => d.taskId === tid);
    let maxUp = -1;
    for (const u of upstreams) {
      const upTask = taskMap.get(u.dependsOnTaskId);
      if (upTask && upTask.status !== 'done') {
        maxUp = Math.max(maxUp, getDepth(u.dependsOnTaskId, seen));
      }
    }
    const res = maxUp + 1;
    depthMemo.set(tid, res);
    return res;
  }

  const sortedTasks = [...candidateTasks].sort((a, b) => {
    const da = getDepth(a.id);
    const dbDepth = getDepth(b.id);
    if (da !== dbDepth) return da - dbDepth;
    if (a.priority !== b.priority) return a.priority - b.priority;
    const dueA = a.dueAt ? Date.parse(a.dueAt) : Number.MAX_SAFE_INTEGER;
    const dueB = b.dueAt ? Date.parse(b.dueAt) : Number.MAX_SAFE_INTEGER;
    return dueA - dueB;
  });

  // 统计窗口内已锁定时间块的精力与分钟占用
  const lockedAllocs = db
    .select()
    .from(scheduleAllocations)
    .where(eq(scheduleAllocations.locked, true))
    .all();

  const dayEnergyUsed = new Map<string, number>();
  const dayMinutesUsed = new Map<string, number>();
  for (const la of lockedAllocs) {
    const dayKey = dateKeyInTimeZone(new Date(la.startAt), config.appTimezone);
    dayEnergyUsed.set(dayKey, (dayEnergyUsed.get(dayKey) || 0) + la.energyCost);
    const mins = Math.max(15, Math.round((Date.parse(la.endAt) - Date.parse(la.startAt)) / 60000));
    dayMinutesUsed.set(dayKey, (dayMinutesUsed.get(dayKey) || 0) + mins);
  }

  const startMs = Date.parse(windowStart);
  const endMs = Date.parse(windowEnd);
  const totalDays = Math.max(1, Math.min(30, Math.ceil((endMs - startMs) / (24 * 3600 * 1000))));

  const allocations: ProposedSlot[] = [];
  const conflicts: ScheduleProposalResult['conflicts'] = [];
  const unscheduledTasks: ScheduleProposalResult['unscheduledTasks'] = [];
  const scheduledDayIndex = new Map<string, number>();

  for (const task of sortedTasks) {
    const estMins = Math.max(30, Math.min(240, task.estimatedMinutes || 60));
    const energy = Math.max(1, Math.min(5, task.energyCost || 2));

    // 检查前置依赖是否已在当前窗口排定或已完成
    let earliestDay = 0;
    let blockedByExternal = false;
    const upstreams = allDeps.filter((d) => d.taskId === task.id);
    for (const u of upstreams) {
      const upTask = taskMap.get(u.dependsOnTaskId);
      if (!upTask || upTask.status === 'done') continue;
      if (scheduledDayIndex.has(upTask.id)) {
        earliestDay = Math.max(earliestDay, scheduledDayIndex.get(upTask.id)!);
      } else {
        blockedByExternal = true;
        conflicts.push({
          taskId: task.id,
          displayCode: task.displayCode,
          code: 'UPSTREAM_UNSCHEDULED',
          message: `前置任务 ${upTask.displayCode}《${upTask.title}》尚未排期完成`,
        });
      }
    }

    if (blockedByExternal) {
      unscheduledTasks.push({
        taskId: task.id,
        displayCode: task.displayCode,
        title: task.title,
        reason: '前置依赖任务未纳入本窗口或尚未完成',
      });
      continue;
    }

    let placed = false;
    for (let dIdx = earliestDay; dIdx < totalDays; dIdx++) {
      const dayStr = addDaysIsoDate(windowStart, dIdx);
      const usedE = dayEnergyUsed.get(dayStr) || 0;
      const usedM = dayMinutesUsed.get(dayStr) || 0;

      if (usedE + energy <= dailyEnergyBudget && usedM + estMins <= dailyFocusMinutes) {
        // 默认排在该时区晚间个人专注时段 19:00，再按当日已占用分钟顺延。
        const startHourOffset = Math.floor(usedM / 60);
        const startMinOffset = usedM % 60;
        const slotStart = new Date(
          zonedDateTimeToUtcIso(dayStr, 19, 0, config.appTimezone)
        );
        slotStart.setUTCMinutes(slotStart.getUTCMinutes() + startHourOffset * 60 + startMinOffset);
        const slotEnd = new Date(slotStart.getTime() + estMins * 60000);

        const reasons = [`P${task.priority}`, `精力消耗 ${energy}/${dailyEnergyBudget}`];
        if (upstreams.length > 0) reasons.push('满足前置依赖顺序');
        if (task.dueAt && slotEnd.toISOString() > task.dueAt) {
          reasons.push('WARN: 排期晚于截止时间');
          conflicts.push({
            taskId: task.id,
            displayCode: task.displayCode,
            code: 'DEADLINE_OVERFLOW',
            message: `排期结束 (${dateKeyInTimeZone(slotEnd, config.appTimezone)}) 晚于截止日期 (${dateKeyInTimeZone(new Date(task.dueAt), config.appTimezone)})`,
          });
        }

        allocations.push({
          taskId: task.id,
          displayCode: task.displayCode,
          title: task.title,
          categoryDir: task.categoryDir,
          startAt: slotStart.toISOString(),
          endAt: slotEnd.toISOString(),
          durationMinutes: estMins,
          energyCost: energy,
          reasonCodes: reasons,
        });

        dayEnergyUsed.set(dayStr, usedE + energy);
        dayMinutesUsed.set(dayStr, usedM + estMins);
        scheduledDayIndex.set(task.id, dIdx);
        placed = true;
        break;
      }
    }

    if (!placed) {
      unscheduledTasks.push({
        taskId: task.id,
        displayCode: task.displayCode,
        title: task.title,
        reason: `窗口内每日精力预算 (${dailyEnergyBudget}) 或专注时长 (${dailyFocusMinutes}m) 已满`,
      });
    }
  }

  // 持久化为版本化草案 plan_versions(status='draft')
  const ts = nowIso();
  const planId = `pln_${ulid()}`;
  const planVersionId = `plv_${ulid()}`;

  const proposalPayload = {
    windowStart,
    windowEnd,
    dailyEnergyBudget,
    dailyFocusMinutes,
    allocations,
    conflicts,
    unscheduledTasks,
  };

  db.transaction((tx) => {
    tx.insert(plans)
      .values({
        id: planId,
        goalId: input.goalId || null,
        title: input.planTitle || `确定性排期草案 (${windowStart.slice(0, 10)})`,
        version: 1,
        createdAt: ts,
        updatedAt: ts,
      })
      .run();

    tx.insert(planVersions)
      .values({
        id: planVersionId,
        planId,
        versionNo: 1,
        status: 'draft',
        proposalJson: proposalPayload,
        createdBy: 'deterministic_scheduler',
        createdAt: ts,
      })
      .run();
  });

  return {
    planId,
    planVersionId,
    versionNo: 1,
    windowStart,
    windowEnd,
    dailyEnergyBudget,
    dailyFocusMinutes,
    allocations,
    conflicts,
    unscheduledTasks,
  };
}

/**
 * 确认并落盘排期版本：保留历史版本可回溯，写入 schedule_allocations，并检测改期次数
 */
export function commitPlanVersion(input: {
  planVersionId: string;
  lockAllocations?: boolean;
  idempotencyKey?: string;
}) {
  const pv = db
    .select()
    .from(planVersions)
    .where(eq(planVersions.id, input.planVersionId))
    .get();
  if (!pv) throw new Error(`PlanVersion not found: ${input.planVersionId}`);
  if (pv.status === 'confirmed') {
    const existing = db
      .select()
      .from(scheduleAllocations)
      .where(eq(scheduleAllocations.planVersionId, pv.id))
      .all();
    return { planVersion: pv, allocations: existing, alreadyConfirmed: true };
  }

  const proposal = pv.proposalJson as unknown as ScheduleProposalResult;
  const slots = proposal.allocations || [];
  const ts = nowIso();

  const committed = db.transaction((tx) => {
    tx.update(planVersions)
      .set({ status: 'confirmed', confirmedAt: ts })
      .where(eq(planVersions.id, pv.id))
      .run();

    tx.update(plans)
      .set({ activeVersionId: pv.id, updatedAt: ts })
      .where(eq(plans.id, pv.planId))
      .run();

    for (const s of slots) {
      // 检查是否已有未锁定排期且时间发生变化 -> 累加 rescheduleCount 供哨兵监控
      const prevAllocs = tx
        .select()
        .from(scheduleAllocations)
        .where(and(eq(scheduleAllocations.taskId, s.taskId), eq(scheduleAllocations.locked, false)))
        .all();

      if (prevAllocs.length > 0) {
        const changed = prevAllocs.some((pa) => pa.startAt !== s.startAt);
        if (changed) {
          const t = tx.select().from(tasks).where(eq(tasks.id, s.taskId)).get();
          if (t) {
            tx.update(tasks)
              .set({ rescheduleCount: t.rescheduleCount + 1, updatedAt: ts })
              .where(eq(tasks.id, t.id))
              .run();
          }
        }
        tx.delete(scheduleAllocations)
          .where(and(eq(scheduleAllocations.taskId, s.taskId), eq(scheduleAllocations.locked, false)))
          .run();
      }

      tx.insert(scheduleAllocations)
        .values({
          id: `alc_${ulid()}`,
          planVersionId: pv.id,
          taskId: s.taskId,
          startAt: s.startAt,
          endAt: s.endAt,
          energyCost: s.energyCost,
          locked: Boolean(input.lockAllocations),
          reasonCodesJson: s.reasonCodes || [],
          createdAt: ts,
        })
        .run();
    }

    appendDomainEventTx(tx, {
      aggregateType: 'plan',
      aggregateId: pv.planId,
      aggregateVersion: pv.versionNo,
      eventType: 'plan.committed',
      actorType: 'user',
      actorId: 'user',
      idempotencyKey: input.idempotencyKey,
      payload: {
        planId: pv.planId,
        planVersionId: pv.id,
        allocatedCount: slots.length,
      },
    });

    return {
      planVersion: tx.select().from(planVersions).where(eq(planVersions.id, pv.id)).get()!,
      allocations: tx
        .select()
        .from(scheduleAllocations)
        .where(eq(scheduleAllocations.planVersionId, pv.id))
        .all(),
      alreadyConfirmed: false,
    };
  });

  broadcastSse('plan.committed', {
    planId: pv.planId,
    planVersionId: pv.id,
    allocatedCount: slots.length,
  });
  return committed;
}

export function listPlanVersions(limit = 12) {
  return db
    .select()
    .from(planVersions)
    .orderBy(desc(planVersions.createdAt))
    .limit(limit)
    .all();
}

export function getCalendarWindow(startAt?: string, endAt?: string) {
  const all = db
    .select()
    .from(scheduleAllocations)
    .orderBy(desc(scheduleAllocations.startAt))
    .all();
  return all.filter((a) => {
    if (startAt && a.endAt < startAt) return false;
    if (endAt && a.startAt > endAt) return false;
    return true;
  });
}
