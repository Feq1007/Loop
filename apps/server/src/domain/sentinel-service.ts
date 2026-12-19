import { ulid } from 'ulid';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { tasks, taskDependencies, idempotencyCache } from '../db/schema.js';
import { dateKeyInTimeZone } from '@workplatform/shared';
import { config, nowIso } from '../config.js';
import { broadcastSse } from './events.js';
import { sendMobilePushNotification } from './push-service.js';
import { listApprovals } from './approval-service.js';

export interface SentinelAlert {
  id: string;
  rule: 'DEADLINE_AT_RISK' | 'CHRONIC_RESCHEDULE' | 'DEPENDENCY_BLOCKED' | 'APPROVAL_STALE';
  severity: 'info' | 'warning' | 'critical';
  targetType: 'task' | 'approval';
  targetId: string;
  displayCode?: string;
  title: string;
  summary: string;
  suggestedAction: string;
  dedupeKey: string;
  detectedAt: string;
}

function isQuietHoursUtc8(): boolean {
  const utcHour = new Date().getUTCHours();
  const cstHour = (utcHour + 8) % 24;
  return cstHour >= 0 && cstHour < 8;
}

export function evaluateSentinelAlerts(): SentinelAlert[] {
  const now = Date.now();
  const todayStr = dateKeyInTimeZone(new Date(now), config.appTimezone);
  const allTasks = db.select().from(tasks).all().filter((t) => !t.deletedAt);
  const taskMap = new Map(allTasks.map((t) => [t.id, t]));
  const allDeps = db.select().from(taskDependencies).all();
  const pendingApprovals = listApprovals('pending');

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

/**
 * 主动阻塞与排期风险哨兵：
 * 扫描四类确定性风险信号，去重后通过 SSE 推送至控制台，并在非免打扰时段推送至手机。
 */
export async function runSentinelSweep(opts?: { notifyMobile?: boolean; force?: boolean }) {
  const alerts = evaluateSentinelAlerts();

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

  if (
    newlyDispatched.length > 0 &&
    opts?.notifyMobile !== false &&
    (!isQuietHoursUtc8() || opts?.force)
  ) {
    const top = newlyDispatched[0];
    void sendMobilePushNotification({
      title: `WorkPlatform 主动预警 (${newlyDispatched.length}项)`,
      body: top.title,
      deepLink: 'workplatform://today',
      data: { alertRule: top.rule, targetId: top.targetId },
    });
  }

  return {
    scannedAt: nowIso(),
    totalActiveAlerts: alerts.length,
    newlyDispatchedCount: newlyDispatched.length,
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
