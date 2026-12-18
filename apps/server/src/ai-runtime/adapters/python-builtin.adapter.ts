import { config, nowIso, workerRequestHeaders } from '../../config.js';
import { db } from '../../db/index.js';
import { agentRuns, agentRunSteps } from '../../db/schema.js';
import { asc, eq } from 'drizzle-orm';
import type {
  ExecutionAdapter,
  ExecutionEvent,
  ExecutionHandle,
  ExecutionInput,
  ExecutionResult,
  ExecutionStatus,
  ExecutorCapabilities,
  ResumeInput,
} from './execution-adapter.js';

/**
 * 将现有的 Python AI Worker (LangGraph + AsyncSqliteSaver) 封装为标准 ExecutionAdapter。
 * 保持与既有 /runtime/runs 协议 100% 兼容，实现零浪费演进。
 */
export class PythonBuiltinAdapter implements ExecutionAdapter {
  readonly id = 'builtin-python-langgraph';
  readonly name = 'Built-in Python LangGraph Runtime';
  readonly kind = 'builtin' as const;

  async capabilities(): Promise<ExecutorCapabilities> {
    return {
      streaming: true,
      resumable: true,
      steerable: true,
      supportsSubagents: true,
      supportsMcp: true,
      supportsArtifacts: true,
      supportsHumanApprovalPause: true,
      supportsCancel: true,
      supportsEventCursor: true,
      isolation: 'process',
      maxConcurrency: 6,
      estimatedStartupLatencyMs: 60,
      unitOverheadCost: 0.01,
      automationEligible: true,
    };
  }

  async healthCheck(): Promise<{ healthy: boolean; latencyMs: number; detail?: string }> {
    const start = Date.now();
    try {
      const res = await fetch(`${config.workerUrl}/health`, {
        headers: workerRequestHeaders(),
        signal: AbortSignal.timeout(2500),
      });
      const latencyMs = Date.now() - start;
      if (!res.ok) {
        return { healthy: false, latencyMs, detail: `HTTP ${res.status}` };
      }
      return { healthy: true, latencyMs, detail: 'ok' };
    } catch (err) {
      return {
        healthy: false,
        latencyMs: Date.now() - start,
        detail: (err as Error).message,
      };
    }
  }

  async start(input: ExecutionInput): Promise<ExecutionHandle> {
    const res = await fetch(`${config.workerUrl}/runtime/runs`, {
      method: 'POST',
      headers: workerRequestHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        run_id: input.runId,
        thread_id: input.threadId,
        parent_run_id: input.parentRunId || null,
        session_id: input.sessionId || null,
        task_id: input.taskId || null,
        agent_id: input.snapshot.agentId,
        team_id: input.teamId || null,
        mode: input.mode,
        prompt: input.prompt,
        max_steps: input.maxSteps,
        metadata: {
          ...(input.metadata || {}),
          snapshot_id: input.snapshot.snapshotId,
          capability_token_jti: input.capabilityToken?.jti || null,
          allowed_tools: input.snapshot.allowedTools,
        },
      }),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`PythonBuiltinAdapter start failed: HTTP ${res.status}: ${text.slice(0, 300)}`);
    }
    return {
      executorId: this.id,
      externalRefId: input.threadId,
      runId: input.runId,
      startedAt: nowIso(),
    };
  }

  async resume(handle: ExecutionHandle, input?: ResumeInput): Promise<void> {
    const res = await fetch(
      `${config.workerUrl}/runtime/runs/${encodeURIComponent(handle.externalRefId)}/resume`,
      {
        method: 'POST',
        headers: workerRequestHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          run_id: handle.runId,
          decision: input?.decision || 'approved',
          steering_note: input?.comment || input?.steeringNote || 'Orchestrator resumed',
          user_decision: input?.payload || {},
        }),
      }
    );
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`PythonBuiltinAdapter resume failed: HTTP ${res.status}: ${text.slice(0, 200)}`);
    }
  }

  async steer(handle: ExecutionHandle, message: string): Promise<void> {
    const res = await fetch(
      `${config.workerUrl}/runtime/runs/${encodeURIComponent(handle.runId)}/interrupt`,
      {
        method: 'POST',
        headers: workerRequestHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ signal: 'steer', steering_note: message }),
      }
    );
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`PythonBuiltinAdapter steer failed: HTTP ${res.status}: ${text.slice(0, 200)}`);
    }
  }

  async cancel(handle: ExecutionHandle): Promise<void> {
    try {
      await fetch(
        `${config.workerUrl}/runtime/runs/${encodeURIComponent(handle.runId)}/interrupt`,
        {
          method: 'POST',
          headers: workerRequestHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ signal: 'cancel', steering_note: 'Cancelled by Orchestrator' }),
          signal: AbortSignal.timeout(3000),
        }
      );
    } catch {
      // 外部 Worker 不可达时由 Orchestrator 事务态收口
    }
  }

  async getStatus(handle: ExecutionHandle): Promise<ExecutionStatus> {
    const run = db.select().from(agentRuns).where(eq(agentRuns.id, handle.runId)).get();
    if (!run) return { state: 'lost', error: 'Run not found' };
    const map: Record<string, ExecutionStatus['state']> = {
      queued: 'running',
      preparing: 'running',
      running: 'running',
      paused: 'paused',
      waiting_approval: 'waiting_approval',
      waiting_for_approval: 'waiting_approval',
      completed: 'completed',
      succeeded: 'completed',
      failed: 'failed',
      canceled: 'cancelled',
      cancelled: 'cancelled',
      timed_out: 'failed',
    };
    return {
      state: map[run.status] || 'running',
      summary: run.summary || undefined,
      error: run.errorMessage || undefined,
      stepCount: run.stepCount,
      lastCursor: String(run.stepCount),
    };
  }

  async getEvents(handle: ExecutionHandle, cursor?: string): Promise<ExecutionEvent[]> {
    const afterStep = cursor ? Number(cursor) || 0 : 0;
    const steps = db
      .select()
      .from(agentRunSteps)
      .where(eq(agentRunSteps.runId, handle.runId))
      .orderBy(asc(agentRunSteps.stepNo))
      .all();
    return steps
      .filter((s) => s.stepNo > afterStep)
      .map((s) => ({
        cursor: String(s.stepNo),
        type: `step.${s.stepType}`,
        summary: s.summary,
        payload: {
          stepNo: s.stepNo,
          toolName: s.toolName,
          input: s.inputJson,
          output: s.outputJson,
        },
        timestamp: s.createdAt,
      }));
  }

  async collectResult(handle: ExecutionHandle): Promise<ExecutionResult> {
    const run = db.select().from(agentRuns).where(eq(agentRuns.id, handle.runId)).get();
    const ok = run && (run.status === 'completed' || run.status === 'succeeded');
    return {
      status: ok ? 'succeeded' : run?.status === 'canceled' || run?.status === 'cancelled' ? 'cancelled' : 'failed',
      summary: run?.summary || '',
      structuredOutput: (run?.metaJson as Record<string, unknown> | null) || null,
      artifacts: [],
      evidence: [],
      proposedChanges: [],
      usage: {
        promptTokens: run?.budgetUsedJson?.promptTokens || 0,
        completionTokens: run?.budgetUsedJson?.completionTokens || 0,
        estimatedCost: run?.budgetUsedJson?.estimatedCost || 0,
        stepsUsed: run?.stepCount || 0,
        durationMs: 0,
      },
      ...(ok
        ? {}
        : {
            error: {
              code: 'BUILTIN_RUN_FAILED',
              message: run?.errorMessage || 'Execution failed',
              retryable: false,
            },
          }),
    };
  }
}
