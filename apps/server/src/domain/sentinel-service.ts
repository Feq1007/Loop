import { ulid } from 'ulid';
import { eq, like } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  tasks,
  taskDependencies,
  idempotencyCache,
  scheduleAllocations,
  proposals,
} from '../db/schema.js';
import { dateKeyInTimeZone, type SentinelAlert } from '@workplatform/shared';
import { config, nowIso } from '../config.js';
import { createProposal } from '../ai-control/proposals/proposal-service.js';
import { broadcastSse } from './events.js';
import { sendMobilePushNotification } from './push-service.js';
import { listApprovals } from './approval-service.js';
import { proposeDeterministicSchedule } from './scheduler-service.js';

export type { SentinelAlert };

const MAX_PROPOSALS_PER_SWEEP = 3;
const SEVERITY_RANK: Record<SentinelAlert['severity'], number> = {
  critical: 0,
  warning: 1,
  info: 2,
};

function isQuietHoursInAppTimeZone(now = new Date()): boolean {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: config.appTimezone,
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '12');
  return hour >= 0 && hour < 8;
}

export function evaluateSentinelAlerts(): SentinelAlert[] {
  const now = Date.now();
  const todayStr = dateKeyInTimeZone(new Date(now), config.appTimezone);
  const allTasks = db.select().from(tasks).all().filter((t) => !t.deletedAt);
  const taskMap = new Map(allTasks.map((t) => [t.id, t]));
  const allDeps = db.select().from(taskDependencies).all();
  const allAllocations = db.select().from(scheduleAllocations).all();
  const pendingApprovals = listApprovals('pending');
  const futureScheduledTaskIds = new Set(
    allAllocations
      .filter((a) => {
        const endMs = Date.parse(a.endAt);
        return Number.isFinite(endMs) && endMs > now;
      })
      .map((a) => a.taskId)
  );

  const alerts: SentinelAlert[] = [];

  for (const t of allTasks) {
    if (t.status === 'done' || t.status === 'canceled' || t.status === 'archived') continue;

    // 规则 1：48 小时内截止或已逾期
    if (t.dueAt) {
      const dueMs = Date.parse(t.dueAt);
      const diffHours = (dueMs - now) / (3600 * 1000);
      if (!Number.isNaN(diffHours) && diffHours <= 48) {
        const overdue = diffHours < 0;
        alerts.push({
          id: `alt_${ulid()}`,
          rule: 'DEADLINE_AT_RISK',
          severity: overdue ? 'critical' : 'warning',
          targetType: 'task',
          targetId: t.id,
          displayCode: t.displayCode,
          title: overdue
            ? `任务已逾期：${t.displayCode}《${t.title}》`
            : `48h 内即将截止：${t.displayCode}《${t.title}》`,
          summary: overdue
            ? `已超过截止时间 ${Math.abs(Math.round(diffHours))} 小时，当前状态仍为 ${t.status}。`
            : `距离截止仅剩 ${Math.max(1, Math.round(diffHours))} 小时，请确认今日时间块锁定。`,
          suggestedAction: '执行确定性重排或拆解最小闭环交付物',
          dedupeKey: `sentinel::${todayStr}::DEADLINE_AT_RISK::${t.id}`,
          detectedAt: nowIso(),
        });
      }
    }

    // 规则 2：频繁改期 / 慢性拖延 (rescheduleCount >= 3)
    if (t.rescheduleCount >= 3) {
      alerts.push({
        id: `alt_${ulid()}`,
        rule: 'CHRONIC_RESCHEDULE',
        severity: 'warning',
        targetType: 'task',
        targetId: t.id,
        displayCode: t.displayCode,
        title: `频繁改期预警（已延期 ${t.rescheduleCount} 次）：${t.displayCode}`,
        summary: `《${t.title}》已被重排 ${t.rescheduleCount} 次，可能存在任务颗粒度过大或阻塞未解除。`,
        suggestedAction: '建议拆分首个 30 分钟最小验证子任务',
        dedupeKey: `sentinel::${todayStr}::CHRONIC_RESCHEDULE::${t.id}`,
        detectedAt: nowIso(),
      });
    }

    // 规则 3：进行中任务被未完成前置依赖阻塞
    if (t.status === 'doing') {
      const blockers = allDeps
        .filter((d) => d.taskId === t.id)
        .map((d) => taskMap.get(d.dependsOnTaskId))
        .filter((up): up is NonNullable<typeof up> => up !== undefined && up.status !== 'done');

      if (blockers.length > 0) {
        alerts.push({
          id: `alt_${ulid()}`,
          rule: 'DEPENDENCY_BLOCKED',
          severity: 'warning',
          targetType: 'task',
          targetId: t.id,
          displayCode: t.displayCode,
          title: `前置依赖阻塞：${t.displayCode}《${t.title}》`,
          summary: `该任务正在进行中，但其前置任务 ${blockers.map((b) => b.displayCode).join(', ')} 尚未验收闭环。`,
          suggestedAction: '优先推进前置任务闭环，避免返工',
          dedupeKey: `sentinel::${todayStr}::DEPENDENCY_BLOCKED::${t.id}`,
          detectedAt: nowIso(),
        });
      }
    }

    // 规则 6：72 小时内截止但尚未排期（排除 01_idea记录 与已排期任务）
    if (t.dueAt && t.categoryDir !== '01_idea记录' && !t.plannedStartAt && !futureScheduledTaskIds.has(t.id)) {
      const dueMs = Date.parse(t.dueAt);
      const diffHours = (dueMs - now) / (3600 * 1000);
      if (!Number.isNaN(diffHours) && diffHours >= 0 && diffHours <= 72) {
        alerts.push({
          id: `alt_${ulid()}`,
          rule: 'DUE_SOON_UNSCHEDULED',
          severity: 'warning',
          targetType: 'task',
          targetId: t.id,
          displayCode: t.displayCode,
          title: `临期未排期：${t.displayCode}《${t.title}》`,
          summary: `距离截止约 ${Math.max(1, Math.round(diffHours))} 小时，但尚未锁定任何时间块。`,
          suggestedAction: '一键审批确定性排期提案，锁定未来 7 天可用时间块',
          dedupeKey: `sentinel::${todayStr}::DUE_SOON_UNSCHEDULED::${t.id}`,
          detectedAt: nowIso(),
        });
      }
    }
  }

  // 规则 5：未来 7 天内日程时间块重叠冲突
  const windowEndMs = now + 7 * 24 * 3600 * 1000;
  const upcomingAllocs = allAllocations
    .map((a) => ({
      row: a,
      startMs: Date.parse(a.startAt),
      endMs: Date.parse(a.endAt),
    }))
    .filter(
      (x) =>
        Number.isFinite(x.startMs) &&
        Number.isFinite(x.endMs) &&
        x.endMs > x.startMs &&
        x.endMs > now &&
        x.startMs < windowEndMs
    )
    .sort((a, b) => a.startMs - b.startMs);

  const seenPairs = new Set<string>();
  for (let i = 0; i < upcomingAllocs.length; i += 1) {
    const a = upcomingAllocs[i];
    for (let j = i + 1; j < upcomingAllocs.length; j += 1) {
      const b = upcomingAllocs[j];
      if (b.startMs >= a.endMs) break;
      const [idA, idB] = a.row.id < b.row.id ? [a.row.id, b.row.id] : [b.row.id, a.row.id];
      const pairKey = `${idA}_${idB}`;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);

      const taskA = taskMap.get(a.row.taskId);
      const taskB = taskMap.get(b.row.taskId);
      const primaryTask = taskB || taskA;
      alerts.push({
        id: `alt_${ulid()}`,
        rule: 'SCHEDULE_CONFLICT',
        severity: 'critical',
        targetType: 'task',
        targetId: primaryTask?.id || b.row.taskId,
        displayCode: primaryTask?.displayCode,
        title: `日程时间块冲突：${taskA?.displayCode || a.row.taskId} 与 ${taskB?.displayCode || b.row.taskId}`,
        summary: `《${taskA?.title || '未命名'}》与《${taskB?.title || '未命名'}》在未来 7 天内存在时间重叠，可能导致执行中断。`,
        suggestedAction: '审批重排建议，将冲突任务移至可用空档',
        dedupeKey: `sentinel::${todayStr}::SCHEDULE_CONFLICT::${pairKey}`,
        detectedAt: nowIso(),
      });
    }
  }

  // 规则 4：审批卡片挂起超过 24 小时未处理
  for (const apr of pendingApprovals) {
    const ageHours = (now - Date.parse(apr.createdAt)) / (3600 * 1000);
    if (!Number.isNaN(ageHours) && ageHours >= 24) {
      alerts.push({
        id: `alt_${ulid()}`,
        rule: 'APPROVAL_STALE',
        severity: 'info',
        targetType: 'approval',
        targetId: apr.id,
        title: `待审批卡片已挂起 ${Math.round(ageHours)} 小时`,
        summary: `「${apr.title}」仍在等待你的确认，Python Worker 现场已持久化保存。`,
        suggestedAction: '打开手机审批页一键拍板恢复执行',
        dedupeKey: `sentinel::${todayStr}::APPROVAL_STALE::${apr.id}`,
        detectedAt: nowIso(),
      });
    }
  }

  return alerts;
}

function createRestrainedProposalForAlert(
  alt: SentinelAlert,
  taskMap: Map<string, typeof tasks.$inferSelect>
): { proposalId: string; deduplicated: boolean } | null {
  const idemKey = `sentinel_prop::${alt.dedupeKey}`;
  const existingProp = db
    .select({ id: proposals.id })
    .from(proposals)
    .where(eq(proposals.idempotencyKey, idemKey))
    .get();
  if (existingProp) {
    return { proposalId: existingProp.id, deduplicated: true };
  }

  if (
    alt.targetType === 'task' &&
    (alt.rule === 'DUE_SOON_UNSCHEDULED' ||
      alt.rule === 'DEADLINE_AT_RISK' ||
      alt.rule === 'SCHEDULE_CONFLICT')
  ) {
    const task = taskMap.get(alt.targetId);
    const label = task?.displayCode || alt.displayCode || alt.targetId;
    try {
      const plan = proposeDeterministicSchedule({
        taskIds: [alt.targetId],
        planTitle: `哨兵自动排期建议：${label}`,
      });
      if (plan.allocations.length > 0) {
        const slot = plan.allocations[0];
        const out = createProposal({
          operation: 'approval.request',
          targetType: 'task',
          targetId: alt.targetId,
          riskLevel: 'R2',
          rationale: `${alt.title} — 建议锁定时间块 ${slot.startAt.slice(0, 16).replace('T', ' ')}`,
          payload: {
            capability: 'schedule.lock',
            title: `锁定排期：${label}《${task?.title || alt.title}》`,
            planVersionId: plan.planVersionId,
            paramsSnapshot: {
              planVersionId: plan.planVersionId,
              rule: alt.rule,
              displayCode: label,
              proposedSlot: slot,
            },
            cardSchema: {
              type: 'schedule_lock',
              rule: alt.rule,
              slotStartAt: slot.startAt,
              slotEndAt: slot.endAt,
              durationMinutes: slot.durationMinutes,
            },
          },
          idempotencyKey: idemKey,
        });
        return { proposalId: out.proposal.id, deduplicated: out.deduplicated };
      }
    } catch {
      // Fall through to reschedule advice card when auto-scheduling cannot place the task.
    }

    const out = createProposal({
      operation: 'approval.request',
      targetType: 'task',
      targetId: alt.targetId,
      riskLevel: 'R2',
      rationale: `${alt.title} — 当前窗口暂无可用空档，请人工调整排期`,
      payload: {
        capability: 'sentinel.reschedule_advice',
        title: `重排建议：${label}（需手动腾出时段）`,
        paramsSnapshot: { rule: alt.rule, displayCode: label, reason: 'NO_AVAILABLE_SLOT' },
        cardSchema: { type: 'advice', rule: alt.rule },
      },
      idempotencyKey: idemKey,
    });
    return { proposalId: out.proposal.id, deduplicated: out.deduplicated };
  }

  if (alt.targetType === 'task' && alt.rule === 'CHRONIC_RESCHEDULE') {
    const task = taskMap.get(alt.targetId);
    const label = task?.displayCode || alt.displayCode || alt.targetId;
    const out = createProposal({
      operation: 'task.create',
      targetType: 'task',
      targetId: alt.targetId,
      riskLevel: 'R2',
      rationale: `${alt.title} — 建议拆分 30 分钟最小验证子任务打破拖延`,
      payload: {
        categoryDir: task?.categoryDir || '06_个人成长',
        title: `[最小验证] ${task?.title || label}`,
        goalNote: `由主动哨兵针对频繁改期任务 ${label} 建议拆分的首个 30 分钟最小验证子任务`,
        priority: task?.priority ?? 2,
        estimatedMinutes: 30,
        energyCost: 1,
        tags: ['哨兵拆分', '最小验证'],
      },
      idempotencyKey: idemKey,
    });
    return { proposalId: out.proposal.id, deduplicated: out.deduplicated };
  }

  return null;
}

/**
 * 主动阻塞与排期风险哨兵：
 * 扫描六类确定性风险信号，去重后广播 SSE，克制生成最多 3 条待审批提案，并在非免打扰时段推送至手机。
 */
export async function runSentinelSweep(opts?: {
  notifyMobile?: boolean;
  force?: boolean;
  generateProposals?: boolean;
}) {
  const alerts = evaluateSentinelAlerts();
  const taskMap = new Map(
    db
      .select()
      .from(tasks)
      .all()
      .filter((t) => !t.deletedAt)
      .map((t) => [t.id, t])
  );

  // 按日去重并触发通知
  const newlyDispatched: SentinelAlert[] = [];
  for (const alt of alerts) {
    const cached = db
      .select()
      .from(idempotencyCache)
      .where(eq(idempotencyCache.scopeKey, alt.dedupeKey))
      .get();
    if (!cached || opts?.force) {
      db.insert(idempotencyCache)
        .values({ scopeKey: alt.dedupeKey, responseJson: alt, createdAt: nowIso() })
        .onConflictDoNothing()
        .run();
      newlyDispatched.push(alt);
      broadcastSse('sentinel.alert', { alert: alt });
    }
  }

  // 克制提案生成（每日上限 3 条，同日同告警键幂等去重，不刷屏也不产生孤立排期草案）
  const createdProposalIds: string[] = [];
  if (opts?.generateProposals !== false && newlyDispatched.length > 0) {
    const todayStr = dateKeyInTimeZone(new Date(), config.appTimezone);
    const todayPrefix = `sentinel_prop::sentinel::${todayStr}::`;
    const existingTodayCount = db
      .select({ id: proposals.id })
      .from(proposals)
      .where(like(proposals.idempotencyKey, `${todayPrefix}%`))
      .all().length;
    const remainingBudget = Math.max(0, MAX_PROPOSALS_PER_SWEEP - existingTodayCount);

    if (remainingBudget > 0) {
      const prioritized = [...newlyDispatched].sort(
        (a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]
      );
      const proposedTaskIds = new Set<string>();
      for (const alt of prioritized) {
        if (createdProposalIds.length >= remainingBudget) break;
        if (alt.targetType === 'task' && proposedTaskIds.has(alt.targetId)) continue;
        const result = createRestrainedProposalForAlert(alt, taskMap);
        if (!result) continue;
        if (alt.targetType === 'task') proposedTaskIds.add(alt.targetId);
        if (!result.deduplicated) {
          createdProposalIds.push(result.proposalId);
        }
      }
    }
  }

  if (
    newlyDispatched.length > 0 &&
    opts?.notifyMobile !== false &&
    (!isQuietHoursInAppTimeZone() || opts?.force)
  ) {
    const top = newlyDispatched[0];
    const hasApprovalAlert = newlyDispatched.some((a) => a.rule === 'APPROVAL_STALE');
    const shouldOpenApprovals = createdProposalIds.length > 0 || hasApprovalAlert;
    await sendMobilePushNotification({
      title: `WorkPlatform 主动预警 (${newlyDispatched.length}项)`,
      body: top.title,
      deepLink: shouldOpenApprovals ? 'workplatform://approvals' : 'workplatform://today',
      data: {
        alertRule: top.rule,
        targetId: top.targetId,
        proposalIds: createdProposalIds,
      },
    });
  }

  return {
    scannedAt: nowIso(),
    totalActiveAlerts: alerts.length,
    newlyDispatchedCount: newlyDispatched.length,
    createdProposalsCount: createdProposalIds.length,
    createdProposalIds,
    alerts,
  };
}

let sentinelTimer: NodeJS.Timeout | null = null;

export function startSentinelScheduler(intervalMs = 15 * 60 * 1000) {
  if (sentinelTimer) return;
  sentinelTimer = setInterval(() => {
    void runSentinelSweep({ notifyMobile: true }).catch((err) => {
      console.error('[Sentinel] Sweep failed:', (err as Error).message);
    });
  }, intervalMs);
}

export function stopSentinelScheduler() {
  if (sentinelTimer) {
    clearInterval(sentinelTimer);
    sentinelTimer = null;
  }
}
