import { and, eq, lt } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { agentRuns, executorHandles, proposals } from '../../db/schema.js';
import { nowIso } from '../../config.js';
import { executorRegistry } from '../../ai-runtime/adapters/executor-registry.js';
import { reconcileOrchestratedRun } from './orchestrator-service.js';
import { TERMINAL_RUN_STATUSES } from './run-state-machine.js';

interface OrphanCancelJob {
  runId: string;
  executorId: string;
  externalRefId: string;
  startedAt: string;
  attempts: number;
  maxAttempts: number;
}

const orphanCleanupQueue: OrphanCancelJob[] = [];
let sweepTimer: NodeJS.Timeout | null = null;

export function enqueueOrphanCancel(job: Omit<OrphanCancelJob, 'attempts' | 'maxAttempts'>) {
  orphanCleanupQueue.push({ ...job, attempts: 0, maxAttempts: 5 });
}

export async function runReconcileSweep(options?: { heartbeatTimeoutMs?: number }) {
  const heartbeatTimeoutMs = options?.heartbeatTimeoutMs ?? 30_000;
  const cutoffIso = new Date(Date.now() - heartbeatTimeoutMs).toISOString();
  const now = nowIso();

  // 1. 扫描心跳超时的活跃外部/内置 Handle，触发 Reconcile
  const staleHandles = db
    .select()
    .from(executorHandles)
    .where(
      and(eq(executorHandles.status, 'active'), lt(executorHandles.lastHeartbeatAt, cutoffIso))
    )
    .all();

  const reconciledRuns: Array<{ runId: string; outcome: string }> = [];
  for (const h of staleHandles) {
    const run = db.select().from(agentRuns).where(eq(agentRuns.id, h.runId)).get();
    if (!run || TERMINAL_RUN_STATUSES.has(run.status)) {
      db.update(executorHandles)
        .set({ status: 'completed', updatedAt: now })
        .where(eq(executorHandles.id, h.id))
        .run();
      continue;
    }
    try {
      const res = await reconcileOrchestratedRun(h.runId, true);
      reconciledRuns.push({ runId: h.runId, outcome: res.outcome });
    } catch (err) {
      reconciledRuns.push({ runId: h.runId, outcome: `error:${(err as Error).message}` });
    }
  }

  // 2. 扫描过期未审批的 Proposals -> expired
  const expiredProps = db
    .select()
    .from(proposals)
    .where(and(eq(proposals.status, 'pending_approval'), lt(proposals.expiresAt, now)))
    .all();

  let expiredProposalsCount = 0;
  for (const p of expiredProps) {
    if (!p.expiresAt) continue;
    const upd = db
      .update(proposals)
      .set({ status: 'expired', decisionNote: 'Auto-expired by Reconciler Worker', updatedAt: now })
      .where(and(eq(proposals.id, p.id), eq(proposals.status, 'pending_approval')))
      .run();
    expiredProposalsCount += upd.changes;
  }

  // 3. 重试 orphan_cleanup_queue 中的外部进程清理
  let orphansCleaned = 0;
  for (let i = orphanCleanupQueue.length - 1; i >= 0; i--) {
    const job = orphanCleanupQueue[i];
    job.attempts += 1;
    const adapter = executorRegistry.get(job.executorId);
    if (!adapter || job.attempts > job.maxAttempts) {
      orphanCleanupQueue.splice(i, 1);
      continue;
    }
    try {
      await adapter.cancel({
        executorId: job.executorId,
        externalRefId: job.externalRefId,
        runId: job.runId,
        startedAt: job.startedAt,
      });
      orphanCleanupQueue.splice(i, 1);
      orphansCleaned += 1;
    } catch {
      // 留在队列等待下次巡检重试
    }
  }

  return {
    sweptAt: now,
    checkedStaleHandles: staleHandles.length,
    reconciledRuns,
    expiredProposalsCount,
    orphansCleaned,
    pendingOrphans: orphanCleanupQueue.length,
  };
}

export function startReconcilerWorker(intervalMs = 20_000) {
  if (sweepTimer) return;
  sweepTimer = setInterval(() => {
    void runReconcileSweep().catch(() => {
      // 静默兜底，避免后台巡检异常影响主进程
    });
  }, intervalMs);
  sweepTimer.unref?.();
}

export function stopReconcilerWorker() {
  if (sweepTimer) {
    clearInterval(sweepTimer);
    sweepTimer = null;
  }
}
