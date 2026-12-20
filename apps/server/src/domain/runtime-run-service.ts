import { ulid } from 'ulid';
import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { agentRuns, agentRunSteps, aiSessions } from '../db/schema.js';
import { config, nowIso, workerRequestHeaders } from '../config.js';
import { broadcastSse } from './events.js';
import { getRuntimeAgent, getRuntimeTeam } from './runtime-registry-service.js';
import { appendRunEvent } from '../ai-control/orchestrator/run-state-machine.js';
import { revokeTokensByRunId } from '../ai-control/orchestrator/capability-token-service.js';
import { executorRegistry } from '../ai-runtime/adapters/executor-registry.js';

export interface StartAgentRunInput {
  taskId?: string;
  sessionId?: string;
  agentId?: string;
  teamId?: string;
  prompt: string;
  parentRunId?: string;
  maxSteps?: number;
  metadata?: Record<string, unknown>;
  /** 会话临时空间或任务工作空间的 Vault 相对路径；无 taskId 时供 Worker 工具解析文件 */
  workspacePath?: string;
  /** 若由 Python 子 Agent 委派创建，只需落库不二次派发 HTTP */
  registerOnly?: boolean;
}

export async function startAgentRun(input: StartAgentRunInput) {
  const ts = nowIso();
  const team = input.teamId ? getRuntimeTeam(input.teamId) : null;
  if (input.teamId && !team) {
    throw new Error(`TEAM_NOT_FOUND: ${input.teamId}`);
  }

  const resolvedAgentId = team ? team.leadAgent : input.agentId || 'general_executor_agent';
  const agent = getRuntimeAgent(resolvedAgentId);
  const mode = team ? team.mode : 'single';
  const maxSteps = Number(
    input.maxSteps || team?.budget.maxSteps || agent?.budget.maxSteps || 12
  );

  const id = `run_${ulid()}`;
  const threadId = `rt_${id}`;

  db.insert(agentRuns)
    .values({
      id,
      threadId,
      parentRunId: input.parentRunId || null,
      sessionId: input.sessionId || null,
      taskId: input.taskId || null,
      agentId: resolvedAgentId,
      teamId: team?.id || null,
      mode,
      prompt: input.prompt,
      status: input.registerOnly ? 'running' : 'queued',
      controlSignal: 'none',
      steeringNote: null,
      stepCount: 0,
      maxSteps,
      summary: null,
      errorMessage: null,
      metaJson: {
        ...(input.metadata || {}),
        ...(input.workspacePath ? { workspacePath: input.workspacePath } : {}),
      },
      startedAt: ts,
      finishedAt: null,
      updatedAt: ts,
    })
    .run();

  if (input.sessionId && !input.parentRunId) {
    db.update(aiSessions)
      .set({
        channel: 'deep_worker',
        agentProfile: team ? `team:${team.id}` : resolvedAgentId,
        workerThreadId: threadId,
        status: 'running',
        updatedAt: ts,
      })
      .where(eq(aiSessions.id, input.sessionId))
      .run();
  }

  const created = db.select().from(agentRuns).where(eq(agentRuns.id, id)).get()!;
  broadcastSse('run.started', { run: created });

  if (!input.registerOnly) {
    void dispatchRunToWorker(created).catch((err) => {
      try {
        updateAgentRunStatus({
          runId: created.id,
          status: 'failed',
          errorMessage: `Python AI Worker 派发失败: ${(err as Error).message}`,
        });
      } catch {
        // 数据库/进程已关闭时忽略派发失败的异步回写，避免未处理拒绝。
      }
    });
  }

  return created;
}

async function dispatchRunToWorker(run: typeof agentRuns.$inferSelect) {
  let res: Response;
  try {
    res = await fetch(`${config.workerUrl}/runtime/runs`, {
      method: 'POST',
      headers: workerRequestHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        run_id: run.id,
        thread_id: run.threadId,
        parent_run_id: run.parentRunId,
        session_id: run.sessionId,
        task_id: run.taskId,
        agent_id: run.agentId,
        team_id: run.teamId,
        mode: run.mode,
        prompt: run.prompt,
        max_steps: run.maxSteps,
        metadata: run.metaJson || {},
        workspace_path: (run.metaJson as Record<string, unknown> | null)?.workspacePath || null,
      }),
    });
  } catch (err) {
    throw new Error(
      `无法连接 Python AI Worker (${config.workerUrl})，请确认已使用 apps/ai-worker/.venv 启动 Worker 服务（原始错误: ${(err as Error).message}）`
    );
  }
  if (!res.ok) {
    const text = await res.text();
    if (res.status === 401) {
      throw new Error(
        `HTTP 401: Core 与 Python AI Worker 的 WORKPLATFORM_INTERNAL_SECRET 不一致，请重启两端使其加载同一份 .env（${text.slice(0, 200)}）`
      );
    }
    throw new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  return res.json();
}

export function listAgentRuns(filter?: {
  taskId?: string;
  sessionId?: string;
  status?: string;
  limit?: number;
}) {
  const conds = [];
  if (filter?.taskId) conds.push(eq(agentRuns.taskId, filter.taskId));
  if (filter?.sessionId) conds.push(eq(agentRuns.sessionId, filter.sessionId));
  if (filter?.status) conds.push(eq(agentRuns.status, filter.status));

  const query = db.select().from(agentRuns);
  const rows =
    conds.length > 0
      ? query
          .where(and(...conds))
          .orderBy(desc(agentRuns.startedAt))
          .limit(filter?.limit || 40)
          .all()
      : query
          .orderBy(desc(agentRuns.startedAt))
          .limit(filter?.limit || 40)
          .all();

  return rows;
}

export function getActiveRunForSession(sessionId: string) {
  const rows = db
    .select()
    .from(agentRuns)
    .where(eq(agentRuns.sessionId, sessionId))
    .orderBy(desc(agentRuns.startedAt))
    .limit(5)
    .all();
  return rows.find((r) => !r.parentRunId && (r.status === 'running' || r.status === 'queued')) || null;
}

export function getAgentRunDetail(runIdOrThreadId: string) {
  const run =
    db.select().from(agentRuns).where(eq(agentRuns.id, runIdOrThreadId)).get() ||
    db.select().from(agentRuns).where(eq(agentRuns.threadId, runIdOrThreadId)).get();
  if (!run) return null;

  const steps = db
    .select()
    .from(agentRunSteps)
    .where(eq(agentRunSteps.runId, run.id))
    .orderBy(asc(agentRunSteps.stepNo), asc(agentRunSteps.createdAt))
    .all();

  const childRuns = db
    .select()
    .from(agentRuns)
    .where(eq(agentRuns.parentRunId, run.id))
    .orderBy(asc(agentRuns.startedAt))
    .all();

  return { run, steps, childRuns };
}

export function recordAgentRunStep(input: {
  runId: string;
  stepNo?: number;
  stepType: string;
  toolName?: string;
  summary: string;
  inputJson?: Record<string, unknown>;
  outputJson?: Record<string, unknown>;
  durationMs?: number;
}) {
  const run = db.select().from(agentRuns).where(eq(agentRuns.id, input.runId)).get();
  if (!run) throw new Error(`RUN_NOT_FOUND: ${input.runId}`);

  const ts = nowIso();
  const nextStepNo = input.stepNo ?? run.stepCount + 1;
  const id = `stp_${ulid()}`;

  db.insert(agentRunSteps)
    .values({
      id,
      runId: run.id,
      stepNo: nextStepNo,
      stepType: input.stepType,
      toolName: input.toolName || null,
      summary: input.summary,
      inputJson: input.inputJson || null,
      outputJson: input.outputJson || null,
      durationMs: input.durationMs ?? null,
      createdAt: ts,
    })
    .run();

  db.update(agentRuns)
    .set({
      stepCount: Math.max(run.stepCount, nextStepNo),
      updatedAt: ts,
    })
    .where(eq(agentRuns.id, run.id))
    .run();

  const step = db.select().from(agentRunSteps).where(eq(agentRunSteps.id, id)).get()!;
  appendRunEvent({
    runId: run.id,
    rootRunId: run.rootRunId || run.id,
    type: input.stepType === 'tool_call' ? 'tool.requested' : input.stepType === 'tool_result' ? 'tool.completed' : 'run.progress',
    payload: {
      stepNo: step.stepNo,
      stepType: step.stepType,
      toolName: step.toolName,
      summary: step.summary,
    },
  });
  broadcastSse('run.step', {
    runId: run.id,
    taskId: run.taskId,
    sessionId: run.sessionId,
    step,
  });
  return step;
}

export function updateAgentRunStatus(input: {
  runId: string;
  status: 'queued' | 'running' | 'waiting_approval' | 'paused' | 'completed' | 'failed' | 'canceled';
  summary?: string;
  errorMessage?: string;
  clearControlSignal?: boolean;
  metaPatch?: Record<string, unknown>;
}) {
  const run =
    db.select().from(agentRuns).where(eq(agentRuns.id, input.runId)).get() ||
    db.select().from(agentRuns).where(eq(agentRuns.threadId, input.runId)).get();
  if (!run) throw new Error(`RUN_NOT_FOUND: ${input.runId}`);

  const ts = nowIso();
  const terminal = input.status === 'completed' || input.status === 'failed' || input.status === 'canceled';

  db.update(agentRuns)
    .set({
      status: input.status,
      summary: input.summary !== undefined ? input.summary : run.summary,
      errorMessage: input.errorMessage !== undefined ? input.errorMessage : run.errorMessage,
      controlSignal: input.clearControlSignal ? 'none' : run.controlSignal,
      steeringNote: input.clearControlSignal ? null : run.steeringNote,
      metaJson: input.metaPatch ? { ...(run.metaJson || {}), ...input.metaPatch } : run.metaJson,
      finishedAt: terminal ? ts : run.finishedAt,
      updatedAt: ts,
    })
    .where(eq(agentRuns.id, run.id))
    .run();

  if (run.sessionId && !run.parentRunId) {
    const sesStatus =
      input.status === 'completed'
        ? 'active'
        : input.status === 'paused' || input.status === 'waiting_approval'
          ? 'paused'
          : input.status === 'canceled' || input.status === 'failed'
            ? 'active'
            : 'running';
    db.update(aiSessions)
      .set({ status: sesStatus, updatedAt: ts })
      .where(eq(aiSessions.id, run.sessionId))
      .run();
  }

  const updated = db.select().from(agentRuns).where(eq(agentRuns.id, run.id)).get()!;
  appendRunEvent({
    runId: updated.id,
    rootRunId: updated.rootRunId || updated.id,
    type:
      input.status === 'completed'
        ? 'run.completed'
        : input.status === 'failed'
          ? 'run.failed'
          : input.status === 'canceled'
            ? 'run.cancelled'
            : input.status === 'waiting_approval'
              ? 'approval.required'
              : 'run.progress',
    payload: {
      status: updated.status,
      summary: updated.summary,
      errorMessage: updated.errorMessage,
    },
  });
  if (terminal) {
    revokeTokensByRunId(updated.id);
    if (updated.executorId) {
      executorRegistry.decrementActive(updated.executorId);
      executorRegistry.recordOutcome(updated.executorId, input.status === 'completed');
    }
  }
  broadcastSse('run.updated', { run: updated });
  return updated;
}

export function getRunControlState(runId: string) {
  const run =
    db.select().from(agentRuns).where(eq(agentRuns.id, runId)).get() ||
    db.select().from(agentRuns).where(eq(agentRuns.threadId, runId)).get();
  if (!run) return null;
  return {
    runId: run.id,
    status: run.status,
    controlSignal: run.controlSignal,
    steeringNote: run.steeringNote,
  };
}

export async function interruptAgentRun(input: {
  runId: string;
  signal: 'pause' | 'cancel' | 'steer';
  steeringNote?: string;
}) {
  const run =
    db.select().from(agentRuns).where(eq(agentRuns.id, input.runId)).get() ||
    db.select().from(agentRuns).where(eq(agentRuns.threadId, input.runId)).get();
  if (!run) throw new Error(`RUN_NOT_FOUND: ${input.runId}`);

  const ts = nowIso();
  db.update(agentRuns)
    .set({
      controlSignal: input.signal,
      steeringNote: input.steeringNote || run.steeringNote,
      updatedAt: ts,
    })
    .where(eq(agentRuns.id, run.id))
    .run();

  const updated = db.select().from(agentRuns).where(eq(agentRuns.id, run.id)).get()!;
  broadcastSse('run.interrupt_requested', {
    runId: updated.id,
    signal: input.signal,
    steeringNote: input.steeringNote || null,
    taskId: updated.taskId,
    sessionId: updated.sessionId,
  });

  // 同步通知 Python Worker 立即响应（如 cancel 时终止在途子进程）
  try {
    await fetch(`${config.workerUrl}/runtime/runs/${encodeURIComponent(updated.id)}/interrupt`, {
      method: 'POST',
      headers: workerRequestHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        signal: input.signal,
        steering_note: input.steeringNote || '',
      }),
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // Worker 若暂不可达或已完成，controlSignal 已落库，下次节点检查仍会生效
  }

  // 若运行本处于 paused / waiting_approval 状态且收到 cancel，直接落盘为 canceled
  if (input.signal === 'cancel' && (run.status === 'paused' || run.status === 'waiting_approval' || run.status === 'queued')) {
    return updateAgentRunStatus({
      runId: run.id,
      status: 'canceled',
      summary: '用户已手动终止该运行。',
      clearControlSignal: true,
    });
  }

  return updated;
}

export async function resumeAgentRun(input: {
  runId: string;
  steeringNote?: string;
  decision?: 'approved' | 'rejected';
  userDecision?: Record<string, unknown>;
}) {
  const run =
    db.select().from(agentRuns).where(eq(agentRuns.id, input.runId)).get() ||
    db.select().from(agentRuns).where(eq(agentRuns.threadId, input.runId)).get();
  if (!run) throw new Error(`RUN_NOT_FOUND: ${input.runId}`);

  const ts = nowIso();
  db.update(agentRuns)
    .set({
      status: 'running',
      controlSignal: 'none',
      steeringNote: null,
      updatedAt: ts,
    })
    .where(eq(agentRuns.id, run.id))
    .run();

  const updated = db.select().from(agentRuns).where(eq(agentRuns.id, run.id)).get()!;
  broadcastSse('run.resuming', { run: updated, steeringNote: input.steeringNote || null });

  const res = await fetch(
    `${config.workerUrl}/runtime/runs/${encodeURIComponent(updated.threadId)}/resume`,
    {
      method: 'POST',
      headers: workerRequestHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        run_id: updated.id,
        steering_note: input.steeringNote || '',
        decision: input.decision || 'approved',
        user_decision: input.userDecision || {},
      }),
    }
  );
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Worker resume failed (${res.status}): ${txt.slice(0, 300)}`);
  }

  return updated;
}
