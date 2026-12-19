import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { outboxEvents } from '../db/schema.js';
import { config, nowIso, workerRequestHeaders } from '../config.js';
import { projectTaskToVault } from '../domain/vault-projector.js';
import { broadcastSse } from '../domain/events.js';
import { executeApprovedDevMerge } from '../domain/dev-sandbox-service.js';
import { getApprovalById } from '../domain/approval-service.js';
import { handleParseJobFailed, handleParseJobReady } from '../domain/session-service.js';
import { proposeTaskClosureMemory } from '../domain/memory-service.js';

async function notifyPythonWorker(pathName: string, body: Record<string, unknown>) {
  const res = await fetch(`${config.workerUrl}${pathName}`, {
    method: 'POST',
    headers: workerRequestHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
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

let timer: NodeJS.Timeout | null = null;
let running = false;

export function startOutboxWorker() {
  if (timer) return;
  timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      const pending = db
        .select()
        .from(outboxEvents)
        .where(eq(outboxEvents.status, 'pending'))
        .limit(10)
        .all();

      for (const evt of pending) {
        try {
          await handleOutboxEvent(evt);
          db.update(outboxEvents)
            .set({ status: 'delivered', deliveredAt: nowIso() })
            .where(eq(outboxEvents.id, evt.id))
            .run();
        } catch (err) {
          const nextAttempts = evt.attempts + 1;
          console.error(
            `[Outbox] Event ${evt.eventType} (${evt.id}) failed (attempt ${nextAttempts}):`,
            (err as Error).message
          );
          db.update(outboxEvents)
            .set({
              attempts: nextAttempts,
              status: nextAttempts >= 5 ? 'dead_letter' : 'pending',
            })
            .where(eq(outboxEvents.id, evt.id))
            .run();
        }
      }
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
