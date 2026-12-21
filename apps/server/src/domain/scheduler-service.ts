import { ulid } from 'ulid';
import { and, desc, eq, ne } from 'drizzle-orm';
import {
  isInboxFlash,
  addDaysToDateKey,
  dateKeyInTimeZone,
  PersonalSchedulePrefsSchema,
  ScheduleBaselineSchema,
  ERROR_CODES,
  WorkPlatformError,
  zonedDateTimeToUtcIso,
  type CreateScheduleAllocationInput,
  type PersonalSchedulePrefs,
  type ScheduleAllocationConflict,
  type UpdateScheduleAllocationInput,
} from '@workplatform/shared';
import { db } from '../db/index.js';
import {
  tasks,
  goalTasks,
  taskDependencies,
  proposals,
  scheduleAllocations,
  memories,
} from '../db/schema.js';
import { config, nowIso } from '../config.js';
import { appendDomainEventTx, broadcastSse } from './events.js';
import { assertDagAcyclic } from './goal-service.js';
import {
  computePayloadHash,
  SCHEDULE_PLAN_OPERATION,
} from '../ai-control/proposals/proposal-service.js';

function calendarRevision(rows: (typeof scheduleAllocations.$inferSelect)[]) {
  return computePayloadHash({ rows: [...rows].sort((a, b) => a.id.localeCompare(b.id)) });
}

function syncPlannedStart(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], taskId: string, ts: string) {
  const first = tx.select({ start: scheduleAllocations.startAt }).from(scheduleAllocations)
    .where(eq(scheduleAllocations.taskId, taskId)).orderBy(scheduleAllocations.startAt).limit(1).get();
  tx.update(tasks).set({ plannedStartAt: first?.start ?? null, updatedAt: ts })
    .where(eq(tasks.id, taskId)).run();
}

function mapPlanStatus(status: string): string {
  if (status === 'executed') return 'confirmed';
  if (status === 'stale') return 'superseded';
  return status;
}

function toPlanVersion(row: typeof proposals.$inferSelect) {
  return {
    id: row.id,
    planId: row.targetId || '',
    versionNo: row.baseVersion ?? 1,
    status: mapPlanStatus(row.status),
    proposalJson: row.payloadJson,
    confirmedAt: row.executedAt ?? row.decidedAt ?? null,
    createdBy: 'deterministic_scheduler',
    createdAt: row.createdAt,
  };
}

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

function parseScheduleMemoryConstraints(nowIsoStr: string): {
  minStartMinute: number;
  eveningTaskCap: number | null;
  avoidEvening: boolean;
} {
  const rows = db
    .select()
    .from(memories)
    .where(eq(memories.confirmationStatus, 'user_confirmed'))
    .all()
    .filter((m) => !m.validUntil || m.validUntil >= nowIsoStr);

  let minStartMinute = 9 * 60;
  let eveningTaskCap: number | null = null;
  let avoidEvening = false;

  for (const row of rows) {
    const text = row.content;
    const notBeforeMatch = /不早于\s*(\d{1,2})(?::(\d{2})|点|时)?/.exec(text);
    if (notBeforeMatch) {
      const hour = Number(notBeforeMatch[1]);
      const min = notBeforeMatch[2] ? Number(notBeforeMatch[2]) : 0;
      if (hour >= 0 && hour <= 22 && min >= 0 && min < 60) {
        minStartMinute = Math.max(minStartMinute, hour * 60 + min);
      }
    }
    const eveningCapMatch = /(?:晚上|每晚|晚间)(?:只排|最多排?|不超过)\s*(\d+)\s*(?:件|个|项)/.exec(text);
    if (eveningCapMatch) {
      const cap = Number(eveningCapMatch[1]);
      if (Number.isFinite(cap) && cap >= 0) {
        eveningTaskCap = eveningTaskCap === null ? cap : Math.min(eveningTaskCap, cap);
      }
    }
    if (/晚上不排|晚间不排|避免晚上/.test(text)) {
      avoidEvening = true;
    }
  }

  return { minStartMinute, eveningTaskCap, avoidEvening };
}

function diffDateKeys(fromKey: string, toKey: string): number {
  const [fy, fm, fd] = fromKey.split('-').map(Number);
  const [ty, tm, td] = toKey.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

function hasOverlap(
  intervals: Array<{ start: number; end: number }>,
  start: number,
  end: number
): boolean {
  return intervals.some((iv) => iv.start < end && start < iv.end);
}

const SCHEDULE_PREFS_ID = 'pref_schedule_available_time';

export const DEFAULT_PERSONAL_SCHEDULE_PREFS: PersonalSchedulePrefs = {
  weekdaySlots: [
    { start: '09:00', end: '12:00', label: '上午' },
    { start: '14:00', end: '18:00', label: '下午' },
    { start: '19:00', end: '22:30', label: '晚间' },
  ],
  weekendSlots: [
    { start: '09:00', end: '12:00', label: '上午' },
    { start: '14:00', end: '18:00', label: '下午' },
    { start: '19:00', end: '22:30', label: '晚间' },
  ],
  dailyFocusMinutes: 180,
  dailyEnergyBudget: 8,
};

function parseHHMM(value: string): number {
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}

function dayOfWeekFromDateKey(dayKey: string): number {
  const [y, m, d] = dayKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function getPersonalSchedulePrefs(): PersonalSchedulePrefs {
  const row = db.select().from(memories).where(eq(memories.id, SCHEDULE_PREFS_ID)).get();
  if (!row) return DEFAULT_PERSONAL_SCHEDULE_PREFS;
  try {
    const parsed = PersonalSchedulePrefsSchema.safeParse(JSON.parse(row.content));
    if (parsed.success) return parsed.data;
  } catch {
    // Fallback to defaults if stored preference JSON is malformed.
  }
  return DEFAULT_PERSONAL_SCHEDULE_PREFS;
}

export function updatePersonalSchedulePrefs(input: PersonalSchedulePrefs): PersonalSchedulePrefs {
  const parsed = PersonalSchedulePrefsSchema.parse(input);
  for (const slot of [...parsed.weekdaySlots, ...parsed.weekendSlots]) {
    if (parseHHMM(slot.end) <= parseHHMM(slot.start)) {
      throw new WorkPlatformError(
        ERROR_CODES.VALIDATION_ERROR,
        `INVALID_TIME_SLOT: ${slot.start}–${slot.end}`,
        400
      );
    }
  }
  const ts = nowIso();
  const payloadStr = JSON.stringify(parsed);
  const existing = db.select().from(memories).where(eq(memories.id, SCHEDULE_PREFS_ID)).get();
  if (existing) {
    db.update(memories)
      .set({
        content: payloadStr,
        confirmationStatus: 'system_pref',
        updatedAt: ts,
      })
      .where(eq(memories.id, SCHEDULE_PREFS_ID))
      .run();
  } else {
    db.insert(memories)
      .values({
        id: SCHEDULE_PREFS_ID,
        workspaceId: 'default',
        scope: 'system_prefs',
        type: 'procedural',
        content: payloadStr,
        sourceType: 'user_schedule_prefs',
        sourceId: null,
        confidence: 1.0,
        confirmationStatus: 'system_pref',
        supersedesMemoryId: null,
        sensitivity: 'normal',
        validFrom: ts,
        validUntil: null,
        createdAt: ts,
        updatedAt: ts,
      })
      .run();
  }
  broadcastSse('preferences.schedule_updated', { prefs: parsed });
  return parsed;
}

/**
 * 确定性排期优化器：
 * 1) 对候选任务（含 inbox/todo/doing，自动排除窗口内已排期任务）与前置依赖做拓扑排序；
 * 2) 尊重个人中心可支配时间、已确认排期记忆约束与所有既有日程块（避免重叠）；
 * 3) 当今天落入排期窗口时，自动跳过已过去的日期；
 * 4) 仅在当日可支配时间段内顺序查找空档；
 * 5) 产出可审阅、可回滚的 plan_versions(status='draft')，绝不未经确认覆盖正式日程。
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
  const nowMs = now.getTime();
  const prefs = getPersonalSchedulePrefs();
  const windowStart = input.windowStart || now.toISOString();
  const windowEnd =
    input.windowEnd || new Date(nowMs + 7 * 24 * 3600 * 1000).toISOString();
  const dailyEnergyBudget = Math.max(2, Math.min(20, input.dailyEnergyBudget ?? prefs.dailyEnergyBudget));
  const dailyFocusMinutes = Math.max(30, Math.min(720, input.dailyFocusMinutes ?? prefs.dailyFocusMinutes));

  const startMs = Date.parse(windowStart);
  const endMs = Date.parse(windowEnd);
  const totalDays = Math.max(1, Math.min(30, Math.ceil((endMs - startMs) / (24 * 3600 * 1000))));

  const allTasks = db.select().from(tasks).all().filter((t) => !t.deletedAt);
  const links = db.select().from(goalTasks).all();
  const linked = new Set(links.map((link) => link.taskId));
  const inGoal = new Set(links.filter((link) => link.goalId === input.goalId).map((link) => link.taskId));
  const taskMap = new Map(allTasks.map((t) => [t.id, t]));
  const allDeps = db.select().from(taskDependencies).all();
  assertDagAcyclic(allDeps);

  const allAllocs = db.select().from(scheduleAllocations).all();
  const alreadyScheduledInWindow = new Set(
    allAllocs
      .filter((a) => Date.parse(a.endAt) > startMs && Date.parse(a.startAt) < endMs)
      .map((a) => a.taskId)
  );

  // 选择候选未完成任务（未显式传 taskIds 时包含 inbox/todo/doing，且排除本窗口已有排期任务）
  const candidateTasks = (
    input.taskIds && input.taskIds.length > 0
      ? input.taskIds
          .map((id) => taskMap.get(id))
          .filter((t): t is NonNullable<typeof t> => Boolean(t))
      : allTasks.filter(
          (t) =>
            (t.status === 'inbox' || t.status === 'todo' || t.status === 'doing') &&
            !alreadyScheduledInWindow.has(t.id)
        )
  ).filter((t) => (!input.goalId || inGoal.has(t.id)) && !isInboxFlash({ ...t, hasGoal: linked.has(t.id) }) && t.status !== 'done' && t.status !== 'canceled');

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
    if (b.priority !== a.priority) return b.priority - a.priority;
    const dueA = a.dueAt ? Date.parse(a.dueAt) : Number.MAX_SAFE_INTEGER;
    const dueB = b.dueAt ? Date.parse(b.dueAt) : Number.MAX_SAFE_INTEGER;
    return dueA - dueB;
  });

  // 统计窗口内所有既有时间块的占用区间、精力与分钟（防止与已锁定或既有日程重叠）
  const dayEnergyUsed = new Map<string, number>();
  const dayMinutesUsed = new Map<string, number>();
  const dayBusyIntervals = new Map<string, Array<{ start: number; end: number }>>();
  const dayEveningCount = new Map<string, number>();

  for (const alloc of allAllocs) {
    const aStart = Date.parse(alloc.startAt);
    const aEnd = Date.parse(alloc.endAt);
    if (!Number.isFinite(aStart) || !Number.isFinite(aEnd) || aEnd <= aStart) continue;
    const dayKey = dateKeyInTimeZone(new Date(aStart), config.appTimezone);
    const list = dayBusyIntervals.get(dayKey) ?? [];
    list.push({ start: aStart, end: aEnd });
    dayBusyIntervals.set(dayKey, list);

    if (alloc.locked) {
      dayEnergyUsed.set(dayKey, (dayEnergyUsed.get(dayKey) || 0) + alloc.energyCost);
      const mins = Math.max(15, Math.round((aEnd - aStart) / 60000));
      dayMinutesUsed.set(dayKey, (dayMinutesUsed.get(dayKey) || 0) + mins);
    }

    const eveningStartMs = Date.parse(zonedDateTimeToUtcIso(dayKey, 18, 0, config.appTimezone));
    if (aEnd > eveningStartMs) {
      dayEveningCount.set(dayKey, (dayEveningCount.get(dayKey) || 0) + 1);
    }
  }

  const constraints = parseScheduleMemoryConstraints(now.toISOString());
  const windowIncludesNow = nowMs >= startMs && nowMs <= endMs;
  const windowStartKey = dateKeyInTimeZone(new Date(windowStart), config.appTimezone);
  const todayKey = dateKeyInTimeZone(now, config.appTimezone);
  const minDayIndex = windowIncludesNow
    ? Math.max(0, Math.min(totalDays - 1, diffDateKeys(windowStartKey, todayKey)))
    : 0;
  const nextQuarterMs = Math.ceil(nowMs / (15 * 60000)) * (15 * 60000);

  const allocations: ProposedSlot[] = [];
  const conflicts: ScheduleProposalResult['conflicts'] = [];
  const unscheduledTasks: ScheduleProposalResult['unscheduledTasks'] = [];
  const scheduledEnds = new Map<string, number>();
  const scheduledDayIndex = new Map<string, number>();

  for (const task of sortedTasks) {
    const estMins = Math.max(30, Math.min(240, task.estimatedMinutes || 60));
    const energy = Math.max(1, Math.min(5, task.energyCost || 2));

    // 检查前置依赖是否已在当前窗口排定或已完成
    let earliestDay = minDayIndex;
    let earliestStart = startMs;
    let blockedByExternal = false;
    const upstreams = allDeps.filter((d) => d.taskId === task.id);
    for (const u of upstreams) {
      const upTask = taskMap.get(u.dependsOnTaskId);
      if (!upTask || upTask.status === 'done') continue;
      if (scheduledDayIndex.has(upTask.id)) {
        earliestStart = Math.max(earliestStart, scheduledEnds.get(upTask.id)!);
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

      if (usedE + energy > dailyEnergyBudget || usedM + estMins > dailyFocusMinutes) {
        continue;
      }

      const busy = dayBusyIntervals.get(dayStr) ?? [];
      const dayStartBaseMs = Date.parse(zonedDateTimeToUtcIso(dayStr, 0, 0, config.appTimezone));
      const eveningBoundaryMs = dayStartBaseMs + 18 * 60 * 60000;
      const eveningCount = dayEveningCount.get(dayStr) || 0;
      const eveningAllowed =
        !constraints.avoidEvening &&
        (constraints.eveningTaskCap === null || eveningCount < constraints.eveningTaskCap);

      const dow = dayOfWeekFromDateKey(dayStr);
      const isWeekend = dow === 0 || dow === 6;
      const activeWindows = (isWeekend ? prefs.weekendSlots : prefs.weekdaySlots)
        .map((slot) => ({ startMin: parseHHMM(slot.start), endMin: parseHHMM(slot.end) }))
        .filter((w) => w.endMin > w.startMin)
        .sort((a, b) => a.startMin - b.startMin);

      const isToday = windowIncludesNow && dayStr === todayKey;
      let chosenStartMs: number | null = null;
      for (const win of activeWindows) {
        const winStart = Math.max(win.startMin, constraints.minStartMinute);
        const winMaxStart = win.endMin - estMins;
        if (winMaxStart < winStart) continue;
        for (let sm = winStart; sm <= winMaxStart; sm += 15) {
          if (!eveningAllowed && sm + estMins > 18 * 60) break;
          const candStart = dayStartBaseMs + sm * 60000;
          const candEnd = candStart + estMins * 60000;
          if (candStart < earliestStart || candEnd > endMs || (isToday && candStart < nextQuarterMs)) continue;
          if (!hasOverlap(busy, candStart, candEnd)) {
            chosenStartMs = candStart;
            break;
          }
        }
        if (chosenStartMs !== null) break;
      }

      if (chosenStartMs === null) continue;

      const slotStart = new Date(chosenStartMs);
      const slotEnd = new Date(chosenStartMs + estMins * 60000);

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

      busy.push({ start: chosenStartMs, end: slotEnd.getTime() });
      dayBusyIntervals.set(dayStr, busy);
      if (slotEnd.getTime() > eveningBoundaryMs) {
        dayEveningCount.set(dayStr, eveningCount + 1);
      }
      dayEnergyUsed.set(dayStr, usedE + energy);
      dayMinutesUsed.set(dayStr, usedM + estMins);
      scheduledEnds.set(task.id, slotEnd.getTime());
      scheduledDayIndex.set(task.id, dIdx);
      placed = true;
      break;
    }

    if (!placed) {
      unscheduledTasks.push({
        taskId: task.id,
        displayCode: task.displayCode,
        title: task.title,
        reason: `窗口内可用时段、每日精力预算 (${dailyEnergyBudget}) 或专注时长 (${dailyFocusMinutes}m) 已满`,
      });
    }
  }

  // 持久化为版本化草案：Phase 1.2e 起使用唯一 proposals 表（operation=schedule.plan）。
  const ts = nowIso();
  const planId = `pln_${ulid()}`;
  const planVersionId = `plv_${ulid()}`;
  const proposalPayload = {
    ...ScheduleBaselineSchema.parse({
      calendarRevision: calendarRevision(allAllocs),
      taskVersions: Object.fromEntries(allocations.map(a => [a.taskId, taskMap.get(a.taskId)!.version])),
    }),
    planTitle: input.planTitle || `确定性排期草案 (${windowStart.slice(0, 10)})`,
    goalId: input.goalId || null,
    windowStart,
    windowEnd,
    dailyEnergyBudget,
    dailyFocusMinutes,
    allocations,
    conflicts,
    unscheduledTasks,
  };

  db.insert(proposals)
    .values({
      id: planVersionId,
      ownerId: 'default',
      sourceRunId: null,
      workflowRunId: null,
      operation: SCHEDULE_PLAN_OPERATION,
      targetType: 'schedule_plan',
      targetId: planId,
      payloadJson: proposalPayload,
      payloadHash: computePayloadHash(proposalPayload),
      baseVersion: 1,
      rationale: '确定性排期草案（内部计划版本，不进入人工审批流）',
      evidenceRefsJson: [],
      riskLevel: 'R0',
      status: 'draft',
      idempotencyKey: `plan_version::${planVersionId}`,
      decisionNote: null,
      decidedAt: null,
      userDecisionJson: null,
      executedAt: null,
      expiresAt: null,
      createdAt: ts,
      updatedAt: ts,
    })
    .run();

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
  const row = db
    .select()
    .from(proposals)
    .where(
      and(
        eq(proposals.id, input.planVersionId),
        eq(proposals.operation, SCHEDULE_PLAN_OPERATION)
      )
    )
    .get();
  if (!row) throw new Error(`PlanVersion not found: ${input.planVersionId}`);
  if (row.status === 'executed') {
    const existing = db
      .select()
      .from(scheduleAllocations)
      .where(eq(scheduleAllocations.planVersionId, row.id))
      .all();
    return {
      planVersion: toPlanVersion(row),
      allocations: existing,
      alreadyConfirmed: true,
    };
  }
  if (row.status !== 'draft') {
    throw new Error(`PLAN_VERSION_NOT_DRAFT: status=${row.status}`);
  }

  const pv = toPlanVersion(row);
  const proposal = row.payloadJson as unknown as ScheduleProposalResult;
  const slots = Array.isArray(proposal.allocations) ? proposal.allocations : [];
  const ts = nowIso();

  const committed = db.transaction((tx) => {
    const stale = () => new WorkPlatformError(ERROR_CODES.CONFLICT, '排期已变化，请重新生成草案', 409);
    const baseline = ScheduleBaselineSchema.safeParse(row.payloadJson);
    const current = tx.select().from(scheduleAllocations).all();
    if (!baseline.success || baseline.data.calendarRevision !== calendarRevision(current)) throw stale();
    const busy = current.map(a => ({ start: Date.parse(a.startAt), end: Date.parse(a.endAt) }));
    const seen = new Set<string>();
    for (const slot of slots) {
      const task = tx.select().from(tasks).where(eq(tasks.id, slot.taskId)).get();
      const start = Date.parse(slot.startAt);
      const end = Date.parse(slot.endAt);
      if (!task || task.deletedAt || task.status === 'done' || task.status === 'canceled' ||
          task.version !== baseline.data.taskVersions[slot.taskId] || seen.has(slot.taskId) ||
          !(start < end) || hasOverlap(busy, start, end)) throw stale();
      seen.add(slot.taskId);
      busy.push({ start, end });
    }
    const claimed = tx.update(proposals)
      .set({
        status: 'executed',
        decisionNote: '确定性排期确认提交',
        decidedAt: ts,
        executedAt: ts,
        updatedAt: ts,
      })
      .where(and(eq(proposals.id, row.id), eq(proposals.status, 'draft')))
      .run();
    if (claimed.changes !== 1) throw stale();

    for (const s of slots) {
      // 检查是否已有未锁定排期且时间发生变化 -> 累加 rescheduleCount 供哨兵监控
      const prevAllocs = tx
        .select()
        .from(scheduleAllocations)
        .where(and(eq(scheduleAllocations.taskId, s.taskId), eq(scheduleAllocations.locked, false)))
        .all().filter(a => Date.parse(a.startAt) < Date.parse(proposal.windowEnd) &&
          Date.parse(a.endAt) > Date.parse(proposal.windowStart));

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
        for (const previous of prevAllocs) {
          tx.delete(scheduleAllocations).where(eq(scheduleAllocations.id, previous.id)).run();
        }
      }

      tx.insert(scheduleAllocations)
        .values({
          id: `alc_${ulid()}`,
          planVersionId: row.id,
          taskId: s.taskId,
          startAt: s.startAt,
          endAt: s.endAt,
          energyCost: s.energyCost,
          locked: Boolean(input.lockAllocations),
          reasonCodesJson: s.reasonCodes || [],
          createdAt: ts,
        })
        .run();

      syncPlannedStart(tx, s.taskId, ts);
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
        planVersionId: row.id,
        allocatedCount: slots.length,
      },
    });

    const updatedRow = tx.select().from(proposals).where(eq(proposals.id, row.id)).get()!;
    return {
      planVersion: toPlanVersion(updatedRow),
      allocations: tx
        .select()
        .from(scheduleAllocations)
        .where(eq(scheduleAllocations.planVersionId, row.id))
        .all(),
      alreadyConfirmed: false,
    };
  }, { behavior: 'immediate' });

  broadcastSse('plan.committed', {
    planId: pv.planId,
    planVersionId: row.id,
    allocatedCount: slots.length,
  });
  return committed;
}

export function listPlanVersions(limit = 12) {
  return db
    .select()
    .from(proposals)
    .where(eq(proposals.operation, SCHEDULE_PLAN_OPERATION))
    .orderBy(desc(proposals.createdAt))
    .limit(limit)
    .all()
    .map(toPlanVersion);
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

export function createScheduleAllocation(input: CreateScheduleAllocationInput): {
  allocation: typeof scheduleAllocations.$inferSelect;
  conflicts: ScheduleAllocationConflict[];
} {
  const task = db.select().from(tasks).where(eq(tasks.id, input.taskId)).get();
  if (!task || task.deletedAt) {
    throw new WorkPlatformError(
      ERROR_CODES.NOT_FOUND,
      `TASK_NOT_FOUND: ${input.taskId}`,
      404
    );
  }

  const startMs = Date.parse(input.startAt);
  const endMs = Date.parse(input.endAt);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    throw new WorkPlatformError(
      ERROR_CODES.VALIDATION_ERROR,
      'INVALID_ALLOCATION_RANGE: endAt must be later than startAt',
      400
    );
  }

  const startIso = new Date(startMs).toISOString();
  const endIso = new Date(endMs).toISOString();
  const existing = db.select().from(scheduleAllocations).all();
  const allTasks = db.select().from(tasks).all();
  const taskMap = new Map(allTasks.map((t) => [t.id, t]));

  const conflicts: ScheduleAllocationConflict[] = existing
    .filter((other) => other.startAt < endIso && startIso < other.endAt)
    .map((other) => ({
      allocationId: other.id,
      taskId: other.taskId,
      title: other.title || taskMap.get(other.taskId)?.title || '已排期任务',
      startAt: other.startAt,
      endAt: other.endAt,
    }));

  const allocationId = `alc_${ulid()}`;
  const ts = nowIso();
  const created = db.transaction((tx) => {
    tx.insert(scheduleAllocations)
      .values({
        id: allocationId,
        planVersionId: null,
        taskId: task.id,
        startAt: startIso,
        endAt: endIso,
        energyCost: task.energyCost,
        locked: input.locked ?? false,
        title: input.title ?? null,
        note: input.note ?? null,
        reasonCodesJson: ['manual_quick_capture'],
        createdAt: ts,
      })
      .run();

    syncPlannedStart(tx, task.id, ts);

    appendDomainEventTx(tx, {
      aggregateType: 'schedule_allocation',
      aggregateId: allocationId,
      aggregateVersion: 1,
      eventType: 'schedule.allocation_created',
      actorType: 'user',
      actorId: 'user',
      payload: {
        allocationId,
        taskId: task.id,
        startAt: startIso,
        endAt: endIso,
        conflictCount: conflicts.length,
      },
    });

    return tx
      .select()
      .from(scheduleAllocations)
      .where(eq(scheduleAllocations.id, allocationId))
      .get()!;
  });

  broadcastSse('schedule.allocation_created', {
    allocationId,
    taskId: task.id,
    startAt: startIso,
    endAt: endIso,
  });

  return { allocation: created, conflicts };
}

export function updateScheduleAllocation(
  allocationId: string,
  patch: UpdateScheduleAllocationInput
): {
  allocation: typeof scheduleAllocations.$inferSelect;
  conflicts: ScheduleAllocationConflict[];
} {
  const current = db
    .select()
    .from(scheduleAllocations)
    .where(eq(scheduleAllocations.id, allocationId))
    .get();
  if (!current) {
    throw new WorkPlatformError(
      ERROR_CODES.NOT_FOUND,
      `SCHEDULE_ALLOCATION_NOT_FOUND: ${allocationId}`,
      404
    );
  }

  const nextStartAt = patch.startAt ?? current.startAt;
  const nextEndAt = patch.endAt ?? current.endAt;
  const startMs = Date.parse(nextStartAt);
  const endMs = Date.parse(nextEndAt);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    throw new WorkPlatformError(
      ERROR_CODES.VALIDATION_ERROR,
      'INVALID_ALLOCATION_RANGE: endAt must be later than startAt',
      400
    );
  }

  const nextStartIso = new Date(startMs).toISOString();
  const nextEndIso = new Date(endMs).toISOString();
  const timeChanged = nextStartIso !== current.startAt || nextEndIso !== current.endAt;

  const others = db
    .select()
    .from(scheduleAllocations)
    .where(ne(scheduleAllocations.id, allocationId))
    .all();
  const allTasks = db.select().from(tasks).all();
  const taskMap = new Map(allTasks.map((t) => [t.id, t]));

  const conflicts: ScheduleAllocationConflict[] = others
    .filter((other) => other.startAt < nextEndIso && nextStartIso < other.endAt)
    .map((other) => ({
      allocationId: other.id,
      taskId: other.taskId,
      title: other.title || taskMap.get(other.taskId)?.title || '已排期任务',
      startAt: other.startAt,
      endAt: other.endAt,
    }));

  const ts = nowIso();
  const updated = db.transaction((tx) => {
    tx.update(scheduleAllocations)
      .set({
        startAt: nextStartIso,
        endAt: nextEndIso,
        locked: patch.locked ?? current.locked,
        title: patch.title !== undefined ? patch.title : current.title,
        note: patch.note !== undefined ? patch.note : current.note,
      })
      .where(eq(scheduleAllocations.id, allocationId))
      .run();

    if (timeChanged) {
      syncPlannedStart(tx, current.taskId, ts);
      const task = tx.select().from(tasks).where(eq(tasks.id, current.taskId)).get();
      if (task) {
        tx.update(tasks)
          .set({ rescheduleCount: task.rescheduleCount + 1, updatedAt: ts })
          .where(eq(tasks.id, task.id))
          .run();
      }
    }

    appendDomainEventTx(tx, {
      aggregateType: 'schedule_allocation',
      aggregateId: allocationId,
      aggregateVersion: 1,
      eventType: 'schedule.allocation_updated',
      actorType: 'user',
      actorId: 'user',
      payload: {
        allocationId,
        taskId: current.taskId,
        startAt: nextStartIso,
        endAt: nextEndIso,
        timeChanged,
        conflictCount: conflicts.length,
      },
    });

    return tx
      .select()
      .from(scheduleAllocations)
      .where(eq(scheduleAllocations.id, allocationId))
      .get()!;
  });

  broadcastSse('schedule.allocation_updated', {
    allocationId,
    taskId: current.taskId,
    startAt: nextStartIso,
    endAt: nextEndIso,
  });

  return { allocation: updated, conflicts };
}

export function deleteScheduleAllocation(allocationId: string): {
  deleted: true;
  allocationId: string;
  taskId: string;
} {
  const current = db
    .select()
    .from(scheduleAllocations)
    .where(eq(scheduleAllocations.id, allocationId))
    .get();
  if (!current) {
    throw new WorkPlatformError(
      ERROR_CODES.NOT_FOUND,
      `SCHEDULE_ALLOCATION_NOT_FOUND: ${allocationId}`,
      404
    );
  }

  db.transaction((tx) => {
    tx.delete(scheduleAllocations)
      .where(eq(scheduleAllocations.id, allocationId))
      .run();

    syncPlannedStart(tx, current.taskId, nowIso());

    appendDomainEventTx(tx, {
      aggregateType: 'schedule_allocation',
      aggregateId: allocationId,
      aggregateVersion: 1,
      eventType: 'schedule.allocation_removed',
      actorType: 'user',
      actorId: 'user',
      payload: {
        allocationId,
        taskId: current.taskId,
      },
    });
  });

  broadcastSse('schedule.allocation_removed', {
    allocationId,
    taskId: current.taskId,
  });

  return {
    deleted: true,
    allocationId,
    taskId: current.taskId,
  };
}
