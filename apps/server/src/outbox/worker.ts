import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { approvals, outboxEvents } from '../db/schema.js';
import { config, nowIso, workerRequestHeaders } from '../config.js';
import { projectTaskToVault } from '../domain/vault-projector.js';
import { broadcastSse } from '../domain/events.js';
import { executeApprovedDevMerge } from '../domain/dev-sandbox-service.js';
import { handleParseJobFailed, handleParseJobReady } from '../domain/session-service.js';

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

      // 场景 2 自动点火：03_视频制作 -> video_prep_agent
      if (payload.categoryDir === '03_视频制作' && typeof payload.newTaskId === 'string') {
        broadcastSse('worker.dispatching', {
          taskId: payload.newTaskId,
          agentProfile: 'video_prep_agent',
          message: '检测到新视频任务，正在唤醒 Python AI Worker 执行拉片与选题筹备...',
        });
        await notifyPythonWorker('/runs', {
          task_id: payload.newTaskId,
          agent_profile: 'video_prep_agent',
          plugin_id: 'video-studio',
        });
      }

      // 场景 3 自动点火：05_开发计划 -> dev_sandbox_agent
      if (payload.categoryDir === '05_开发计划' && typeof payload.newTaskId === 'string') {
        broadcastSse('worker.dispatching', {
          taskId: payload.newTaskId,
          agentProfile: 'dev_sandbox_agent',
          message: '检测到新开发计划任务，正在唤醒自动开发沙箱 Agent 初始化隔离 Worktree 与规格审批...',
        });
        await notifyPythonWorker('/runs/dev-agent', {
          task_id: payload.newTaskId,
          plugin_id: 'dev-studio',
        });
      }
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

    case 'video.breakdown_ready': {
      if (typeof payload.taskId === 'string') {
        broadcastSse('worker.dispatching', {
          taskId: payload.taskId,
          jobId: payload.jobId,
          message: '参考片拉片与 ASR 已完成，正在唤醒视频筹备专家生成选题提案...',
        });
        await notifyPythonWorker('/runs', {
          task_id: payload.taskId,
          agent_profile: 'video_prep_agent',
          plugin_id: 'video-studio',
          breakdown_job_id: payload.jobId,
        });
      }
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
      const apr = approvalId
        ? db.select().from(approvals).where(eq(approvals.id, approvalId)).get()
        : undefined;

      // 若是 R3 开发合并主干审批通过，直接执行确定性主干合入闭环
      if (
        evt.eventType === 'approval.approved' &&
        apr &&
        apr.capability === 'git.merge_main'
      ) {
        executeApprovedDevMerge({ approvalId: apr.id });
        break;
      }

      if (typeof payload.workerThreadId === 'string' && payload.workerThreadId) {
        const threadId = payload.workerThreadId;
        const isDevThread = threadId.startsWith('dev_');
        const isRuntimeThread = threadId.startsWith('rt_');
        const resumeEndpoint = isRuntimeThread
          ? `/runtime/runs/${encodeURIComponent(threadId)}/resume`
          : isDevThread
            ? `/runs/dev-agent/${encodeURIComponent(threadId)}/resume`
            : `/runs/${encodeURIComponent(threadId)}/resume`;

        broadcastSse('worker.resuming', {
          threadId,
          decision: payload.decision,
          message: '用户已确认决策卡片，正在从 Checkpointer 原地恢复 Python AI Worker...',
        });
        await notifyPythonWorker(resumeEndpoint, {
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
        if (payload.categoryDir !== '01_idea记录') {
          await notifyPythonWorker('/runs/distill-memory', {
            task_id: payload.taskId,
            category_dir: payload.categoryDir,
            closure_summary: payload.closureSummary,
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
