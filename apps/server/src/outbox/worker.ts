import { and, eq, isNull, lte, or } from 'drizzle-orm';
import { db } from '../db/index.js';
import { outboxEvents } from '../db/schema.js';
import { config, nowIso, workerRequestHeaders } from '../config.js';
import { projectTaskToVault } from '../domain/vault-projector.js';
import { broadcastSse } from '../domain/events.js';
import { executeApprovedDevMerge } from '../domain/dev-sandbox-service.js';
import { getApprovalById } from '../domain/approval-service.js';
import { handleParseJobFailed, handleParseJobReady } from '../domain/session-service.js';
import { proposeTaskClosureMemory } from '../domain/memory-service.js';

const MAX_OUTBOX_ATTEMPTS = 5;
const OUTBOX_BACKOFF_MS = [1_000, 5_000, 30_000, 120_000];
const OUTBOX_EVENT_TIMEOUT_MS = Number(process.env.OUTBOX_EVENT_TIMEOUT_MS) || 15_000;

export function outboxBackoffMs(attempts: number): number {
  const index = Math.min(Math.max(Math.floor(attempts), 1), OUTBOX_BACKOFF_MS.length) - 1;
  return OUTBOX_BACKOFF_MS[index];
}

async function notifyPythonWorker(pathName: string, body: Record<string, unknown>) {
  const res = await fetch(`${config.workerUrl}${pathName}`, {
    method: 'POST',
    headers: workerRequestHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(OUTBOX_EVENT_TIMEOUT_MS),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Python Worker ${pathName} failed (${res.status}): ${txt}`);
  }
  return res.json();
}

async function handleOutboxEvent(evt: typeof outboxEvents.$inferSelect) {
  const payload = evt.payloadJson || {};

  switch (evt.eventType) {
    case 'task.created':
    case 'task.updated':
    case 'artifact.registered':
    case 'evidence.added': {
      if (typeof payload.taskId === 'string') {
        projectTaskToVault(payload.taskId);
      }
      break;
    }

    case 'task.promoted': {
      if (typeof payload.ideaTaskId === 'string') projectTaskToVault(payload.ideaTaskId);
      if (typeof payload.newTaskId === 'string') projectTaskToVault(payload.newTaskId);
      break;
    }

    case 'job.submitted': {
      await notifyPythonWorker('/jobs/execute', {
        job_id: payload.jobId,
        task_id: payload.taskId,
        job_type: payload.jobType,
        params: payload.params || {},
      });
      break;
    }

    case 'content.parse_ready': {
      if (typeof payload.jobId === 'string') {
        await handleParseJobReady(payload.jobId);
      }
      break;
    }

    case 'content.parse_failed': {
      if (typeof payload.jobId === 'string') {
        await handleParseJobFailed(payload.jobId);
      }
      break;
    }

    case 'approval.approved':
    case 'approval.rejected': {
      const approvalId = typeof payload.approvalId === 'string' ? payload.approvalId : '';
      const apr = approvalId ? getApprovalById(approvalId) : undefined;

      // 若是 R3 开发合并主干审批通过，直接执行确定性主干合入闭环
      if (
        evt.eventType === 'approval.approved' &&
        apr &&
        apr.capability === 'git.merge_main'
      ) {
        executeApprovedDevMerge({ approvalId: apr.id });
        break;
      }

      if (
        typeof payload.workerThreadId === 'string' &&
        payload.workerThreadId.startsWith('rt_')
      ) {
        const threadId = payload.workerThreadId;
        broadcastSse('worker.resuming', {
          threadId,
          decision: payload.decision,
          message: '用户已确认决策卡片，正在从 Checkpointer 原地恢复 Python AI Worker...',
        });
        await notifyPythonWorker(`/runtime/runs/${encodeURIComponent(threadId)}/resume`, {
          approval_id: payload.approvalId,
          decision: payload.decision,
          user_decision: payload.userDecision || {},
        });
      }
      break;
    }

    case 'task.completed': {
      if (typeof payload.taskId === 'string') {
        projectTaskToVault(payload.taskId);
        if (
          payload.categoryDir !== '01_idea记录' &&
          typeof payload.categoryDir === 'string' &&
          typeof payload.closureSummary === 'string'
        ) {
          proposeTaskClosureMemory({
            taskId: payload.taskId,
            categoryDir: payload.categoryDir,
            closureSummary: payload.closureSummary,
          });
        }
      }
      break;
    }
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  if (!Number.isFinite(ms) || ms <= 0) return promise;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`OUTBOX_EVENT_TIMEOUT after ${ms}ms: ${label}`)),
      ms
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export async function processPendingOutboxEvents(options: {
  handler?: (evt: typeof outboxEvents.$inferSelect) => Promise<void>;
  now?: string;
  limit?: number;
  timeoutMs?: number;
} = {}): Promise<{ processed: number; delivered: number; failed: number }> {
  const handler = options.handler ?? handleOutboxEvent;
  const now = options.now ?? nowIso();
  const pending = db
    .select()
    .from(outboxEvents)
    .where(
      and(
        eq(outboxEvents.status, 'pending'),
        or(isNull(outboxEvents.nextRetryAt), lte(outboxEvents.nextRetryAt, now))
      )
    )
    .limit(options.limit ?? 10)
    .all();

  let processed = 0;
  let delivered = 0;
  let failed = 0;

  for (const evt of pending) {
    processed += 1;
    try {
      await withTimeout(handler(evt), options.timeoutMs ?? OUTBOX_EVENT_TIMEOUT_MS, `${evt.eventType} (${evt.id})`);
      db.update(outboxEvents)
        .set({ status: 'delivered', deliveredAt: nowIso(), nextRetryAt: null })
        .where(eq(outboxEvents.id, evt.id))
        .run();
      delivered += 1;
    } catch (err) {
      const nextAttempts = evt.attempts + 1;
      const exhausted = nextAttempts >= MAX_OUTBOX_ATTEMPTS;
      const nextRetryAt = exhausted
        ? null
        : new Date(Date.parse(now) + outboxBackoffMs(nextAttempts)).toISOString();
      console.error(
        `[Outbox] Event ${evt.eventType} (${evt.id}) failed (attempt ${nextAttempts}):`,
        (err as Error).message
      );
      db.update(outboxEvents)
        .set({
          attempts: nextAttempts,
          status: exhausted ? 'dead_letter' : 'pending',
          nextRetryAt,
        })
        .where(eq(outboxEvents.id, evt.id))
        .run();
      failed += 1;
    }
  }
  return { processed, delivered, failed };
}

let timer: NodeJS.Timeout | null = null;
let running = false;

export function startOutboxWorker() {
  if (timer) return;
  timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await processPendingOutboxEvents();
    } finally {
      running = false;
    }
  }, 600);
}

export function stopOutboxWorker() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
