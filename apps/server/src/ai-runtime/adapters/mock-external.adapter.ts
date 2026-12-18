import { ulid } from 'ulid';
import { nowIso } from '../../config.js';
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

interface MockExternalSession {
  handle: ExecutionHandle;
  input: ExecutionInput;
  state: ExecutionStatus['state'];
  events: ExecutionEvent[];
  steers: string[];
  startedMs: number;
  timer?: NodeJS.Timeout;
  result?: ExecutionResult;
  simulateLost?: boolean;
  onEvent?: (ev: ExecutionEvent) => void;
  onComplete?: (res: ExecutionResult) => void;
}

/**
 * 标准 Mock External Harness Adapter：
 * 用于 Phase 0 / 自动化测试验证 Hybrid Execution、能力声明路由、事件游标重放、
 * 断连对账 (Reconciliation) 与级联取消，不依赖真实外部付费进程。
 */
export class MockExternalAdapter implements ExecutionAdapter {
  readonly id = 'mock-external-harness';
  readonly name = 'Mock External Harness (Container Sandbox)';
  readonly kind = 'external' as const;

  private sessions = new Map<string, MockExternalSession>();
  private eventHook: ((runId: string, ev: ExecutionEvent) => void) | null = null;
  private completeHook: ((runId: string, res: ExecutionResult) => void) | null = null;

  setCallbacks(hooks: {
    onEvent?: (runId: string, ev: ExecutionEvent) => void;
    onComplete?: (runId: string, res: ExecutionResult) => void;
  }) {
    this.eventHook = hooks.onEvent || null;
    this.completeHook = hooks.onComplete || null;
  }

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
      isolation: 'container',
      maxConcurrency: 4,
      estimatedStartupLatencyMs: 180,
      unitOverheadCost: 0.04,
      automationEligible: true,
    };
  }

  async healthCheck(): Promise<{ healthy: boolean; latencyMs: number; detail?: string }> {
    return { healthy: true, latencyMs: 5, detail: 'mock-ready' };
  }

  async start(input: ExecutionInput): Promise<ExecutionHandle> {
    // 幂等性保障：同一 runId 重复 start 返回既有 handle
    const existing = this.sessions.get(input.runId);
    if (existing) {
      return existing.handle;
    }

    const externalRefId = `ext_${ulid()}`;
    const handle: ExecutionHandle = {
      executorId: this.id,
      externalRefId,
      runId: input.runId,
      startedAt: nowIso(),
      meta: {
        isolation: 'container',
        capabilityTokenJti: input.capabilityToken?.jti || null,
      },
    };

    const delayMs = Number(input.metadata?.mockDelayMs ?? 120);
    const holdOpen = Boolean(input.metadata?.mockHoldOpen);
    const simulateLost = Boolean(input.metadata?.mockSimulateLost);

    const session: MockExternalSession = {
      handle,
      input,
      state: 'running',
      events: [],
      steers: [],
      startedMs: Date.now(),
      simulateLost,
    };
    this.sessions.set(input.runId, session);

    this.pushEvent(session, 'run.progress', `External Harness container initialized for agent ${input.snapshot.agentId}`, {
      allowedTools: input.snapshot.allowedTools,
      promptHash: input.snapshot.promptHash,
    });

    if (!holdOpen) {
      session.timer = setTimeout(() => {
        if (session.state !== 'running') return;
        this.pushEvent(session, 'tool.completed', `Executed sandboxed analysis for prompt (${input.prompt.slice(0, 60)})`, {
          tool: input.snapshot.allowedTools[0] || 'sandbox.analyze',
        });

        if (session.simulateLost) {
          // 模拟断连：远端其实已完成，但不主动回调完成钩子，等待 Orchestrator Reconciler 拉取对账
          session.state = 'completed';
          session.result = this.buildResult(session, 'succeeded');
          return;
        }

        session.state = 'completed';
        session.result = this.buildResult(session, 'succeeded');
        this.completeHook?.(input.runId, session.result);
      }, Math.max(20, delayMs));
    }

    return handle;
  }

  async resume(handle: ExecutionHandle, input?: ResumeInput): Promise<void> {
    const session = this.sessions.get(handle.runId);
    if (!session) throw new Error(`MOCK_HANDLE_NOT_FOUND: ${handle.externalRefId}`);
    if (session.state === 'cancelled') return;
    session.state = 'running';
    this.pushEvent(session, 'run.recovered', `Resumed external execution: ${input?.comment || 'ok'}`, {
      decision: input?.decision || 'approved',
    });
    session.state = 'completed';
    session.result = this.buildResult(session, 'succeeded');
    this.completeHook?.(handle.runId, session.result);
  }

  async steer(handle: ExecutionHandle, message: string): Promise<void> {
    const session = this.sessions.get(handle.runId);
    if (!session) throw new Error(`MOCK_HANDLE_NOT_FOUND: ${handle.externalRefId}`);
    session.steers.push(message);
    this.pushEvent(session, 'run.progress', `External Harness accepted steer: ${message}`, {
      steerMessage: message,
    });
  }

  async cancel(handle: ExecutionHandle): Promise<void> {
    const session = this.sessions.get(handle.runId);
    if (!session) return;
    if (session.timer) clearTimeout(session.timer);
    session.state = 'cancelled';
    this.pushEvent(session, 'run.cancelled', 'External Harness container terminated by Orchestrator');
    session.result = this.buildResult(session, 'cancelled');
  }

  async getStatus(handle: ExecutionHandle): Promise<ExecutionStatus> {
    const session = this.sessions.get(handle.runId);
    if (!session) {
      return { state: 'lost', error: 'External handle not found' };
    }
    return {
      state: session.state,
      summary: session.result?.summary,
      stepCount: session.events.length,
      lastCursor: session.events.length ? session.events[session.events.length - 1].cursor : '0',
    };
  }

  async getEvents(handle: ExecutionHandle, cursor?: string): Promise<ExecutionEvent[]> {
    const session = this.sessions.get(handle.runId);
    if (!session) return [];
    const afterIdx = cursor ? Number(cursor) || 0 : 0;
    return session.events.filter((ev) => Number(ev.cursor) > afterIdx);
  }

  async collectResult(handle: ExecutionHandle): Promise<ExecutionResult> {
    const session = this.sessions.get(handle.runId);
    if (!session) {
      throw new Error(`MOCK_HANDLE_NOT_FOUND: ${handle.externalRefId}`);
    }
    if (!session.result) {
      session.result = this.buildResult(session, session.state === 'cancelled' ? 'cancelled' : 'succeeded');
    }
    return session.result;
  }

  private pushEvent(
    session: MockExternalSession,
    type: string,
    summary: string,
    payload?: Record<string, unknown>
  ) {
    const cursor = String(session.events.length + 1);
    const ev: ExecutionEvent = {
      cursor,
      type,
      summary,
      payload,
      timestamp: nowIso(),
    };
    session.events.push(ev);
    if (!session.simulateLost) {
      this.eventHook?.(session.input.runId, ev);
    }
  }

  private buildResult(
    session: MockExternalSession,
    status: 'succeeded' | 'failed' | 'cancelled'
  ): ExecutionResult {
    const durationMs = Math.max(1, Date.now() - session.startedMs);
    const promptTokens = Math.min(1200, Math.max(120, session.input.prompt.length * 4));
    const completionTokens = status === 'succeeded' ? 280 : 40;
    const estimatedCost = Number(((promptTokens * 0.000001 + completionTokens * 0.000002)).toFixed(6));

    return {
      status,
      summary:
        status === 'succeeded'
          ? `[MockExternalHarness] Completed "${session.input.prompt.slice(0, 80)}" via agent ${session.input.snapshot.agentId} (steers=${session.steers.length}).`
          : status === 'cancelled'
            ? '[MockExternalHarness] Execution cancelled.'
            : '[MockExternalHarness] Execution failed.',
      structuredOutput: {
        executorId: this.id,
        agentId: session.input.snapshot.agentId,
        promptHash: session.input.snapshot.promptHash,
        allowedTools: session.input.snapshot.allowedTools,
        steers: session.steers,
      },
      artifacts:
        status === 'succeeded'
          ? [
              {
                title: `external-report-${session.input.runId}.md`,
                mimeType: 'text/markdown',
              },
            ]
          : [],
      evidence:
        status === 'succeeded'
          ? [
              {
                type: 'external_execution_trace',
                ref: session.handle.externalRefId,
                summary: `Containerized run finished in ${durationMs}ms with ${session.events.length} events`,
              },
            ]
          : [],
      proposedChanges: [],
      usage: {
        promptTokens,
        completionTokens,
        estimatedCost,
        stepsUsed: session.events.length,
        durationMs,
      },
    };
  }
}
