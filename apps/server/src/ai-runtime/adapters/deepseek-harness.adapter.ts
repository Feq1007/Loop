import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, type ChildProcess } from 'node:child_process';
import { ulid } from 'ulid';
import { config, nowIso } from '../../config.js';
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

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// 编译后 __dirname 为 dist/ai-runtime/adapters，源码脚本位于 src/ai-runtime/harnesses/deepseek-harness-cli.mjs
const DEFAULT_HARNESS_SCRIPT = path.resolve(
  __dirname,
  '../../../src/ai-runtime/harnesses/deepseek-harness-cli.mjs'
);

interface DeepSeekSession {
  handle: ExecutionHandle;
  input: ExecutionInput;
  workspaceDir: string;
  child: ChildProcess | null;
  state: ExecutionStatus['state'];
  events: ExecutionEvent[];
  stderrLines: string[];
  summaryPayload?: Record<string, any>;
  summaryText?: string;
  startedMs: number;
  finishedMs?: number;
  timedOut?: boolean;
  timeoutHandle?: NodeJS.Timeout;
  result?: ExecutionResult;
}

/**
 * 真实外部 Coding CLI 执行器适配器 — DeepSeek Coding Harness Adapter
 * - 支持通过环境变量 DEEPSEEK_HARNESS_CMD 接入任意第三方/官方 DeepSeek CLI
 * - 未配置外部二进制时，默认以独立隔离进程启动内置 deepseek-harness-cli.mjs（真实调用 DeepSeek Function Calling + node --test）
 * - 严格安全边界：剥离所有 DB/私钥环境变量，仅注入短期 CapabilityToken 与 Tool Gateway URL
 */
export class DeepSeekCodingHarnessAdapter implements ExecutionAdapter {
  readonly id = 'deepseek-coding-harness';
  readonly name = 'DeepSeek Coding Harness (External CLI)';
  readonly kind = 'external' as const;

  private sessions = new Map<string, DeepSeekSession>();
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
      resumable: false,
      steerable: false,
      supportsSubagents: false,
      supportsMcp: true,
      supportsArtifacts: true,
      supportsHumanApprovalPause: true,
      supportsCancel: true,
      supportsEventCursor: true,
      isolation: 'process',
      maxConcurrency: 2,
      estimatedStartupLatencyMs: 160,
      unitOverheadCost: 0.03,
      automationEligible: true,
    };
  }

  async healthCheck(): Promise<{ healthy: boolean; latencyMs: number; detail?: string }> {
    const customCmd = process.env.DEEPSEEK_HARNESS_CMD;
    if (customCmd) {
      return { healthy: true, latencyMs: 2, detail: `custom CLI: ${customCmd}` };
    }
    const exists = fs.existsSync(DEFAULT_HARNESS_SCRIPT);
    const hasKey = Boolean(process.env.DEEPSEEK_API_KEY || process.env.OPENAI_API_KEY);
    const allowMock = process.env.ALLOW_HARNESS_MOCK === '1';
    const healthy = exists && (hasKey || allowMock);
    return {
      healthy,
      latencyMs: 3,
      detail: !exists
        ? 'Harness script missing'
        : hasKey
          ? `DeepSeek Harness CLI ready (${process.env.OPENAI_MODEL || 'deepseek-chat'})`
          : allowMock
            ? 'DeepSeek Harness CLI ready (explicit test mock mode)'
            : 'DEEPSEEK_API_KEY_REQUIRED',
    };
  }

  private pruneSessions(): void {
    const ttlMs = Number(process.env.DEEPSEEK_HARNESS_SESSION_TTL_MS) || 10 * 60_000;
    const maxSessions = Number(process.env.DEEPSEEK_HARNESS_MAX_SESSIONS) || 100;
    const now = Date.now();
    for (const [runId, session] of this.sessions) {
      if (session.state === 'running' || session.state === 'paused' || session.state === 'waiting_approval') {
        continue;
      }
      if (!session.finishedMs) session.finishedMs = now;
      if (now - session.finishedMs > ttlMs) {
        this.sessions.delete(runId);
      }
    }
    if (this.sessions.size <= maxSessions) return;
    const finished = [...this.sessions.entries()]
      .filter(([, session]) => session.state !== 'running' && session.state !== 'paused')
      .sort((a, b) => a[1].startedMs - b[1].startedMs);
    for (const [runId] of finished) {
      if (this.sessions.size <= maxSessions) break;
      this.sessions.delete(runId);
    }
  }

  private handleTimeout(session: DeepSeekSession, timeoutMs: number): void {
    if (session.state !== 'running' || session.timedOut) return;
    session.timedOut = true;
    session.state = 'failed';
    session.finishedMs = Date.now();
    const child = session.child;
    if (child && !child.killed) {
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
      const killTimer = setTimeout(() => {
        try {
          if (!child.killed) child.kill('SIGKILL');
        } catch {
          // ignore
        }
      }, 2000);
      killTimer.unref?.();
    }
    const durationMs = Math.max(1, Date.now() - session.startedMs);
    session.result = {
      status: 'failed',
      summary: `[DeepSeekCodingHarness] Timed out after ${timeoutMs}ms`,
      structuredOutput: {
        executorId: this.id,
        workspaceDir: session.workspaceDir,
        timedOut: true,
      },
      artifacts: [],
      evidence: [
        {
          type: 'deepseek_harness_trace',
          ref: session.handle.externalRefId,
          summary: `DeepSeek Coding Harness timed out after ${timeoutMs}ms`,
        },
      ],
      proposedChanges: [],
      usage: {
        promptTokens: 0,
        completionTokens: 0,
        estimatedCost: 0,
        stepsUsed: session.events.length,
        durationMs,
      },
      error: {
        code: 'DEEPSEEK_HARNESS_TIMEOUT',
        message: `Execution exceeded maxRuntimeMs=${timeoutMs}`,
        retryable: false,
      },
    };
    this.pushEvent(session, 'run.timeout', `DeepSeek Coding Harness timed out after ${timeoutMs}ms`, {
      timeoutMs,
    });
    this.completeHook?.(session.input.runId, session.result);
  }

  async start(input: ExecutionInput): Promise<ExecutionHandle> {
    this.pruneSessions();
    const existing = this.sessions.get(input.runId);
    if (existing) return existing.handle;

    const workspaceDir = path.join(config.vaultRoot, '.os_runs', input.runId);
    fs.mkdirSync(workspaceDir, { recursive: true });

    const externalRefId = `ds_${ulid()}`;
    const handle: ExecutionHandle = {
      executorId: this.id,
      externalRefId,
      runId: input.runId,
      startedAt: nowIso(),
      meta: { workspaceDir, model: process.env.OPENAI_MODEL || 'deepseek-chat' },
    };

    const taskSpecPath = path.join(workspaceDir, 'task_spec.json');
    fs.writeFileSync(
      taskSpecPath,
      JSON.stringify(
        {
          runId: input.runId,
          agentId: input.snapshot.agentId,
          promptHash: input.snapshot.promptHash,
          prompt: input.prompt,
          maxSteps: input.maxSteps,
          allowedTools: input.snapshot.allowedTools,
          metadata: input.metadata || {},
        },
        null,
        2
      ),
      'utf-8'
    );

    const coreBaseUrl = `http://${config.host}:${config.port}`;
    // 最小化环境变量：绝对不传 WORKBENCH_DB_PATH / CHECKPOINT_DB_PATH / WORKPLATFORM_AUTH_TOKEN
    const minimalEnv: NodeJS.ProcessEnv = {
      PATH: process.env.PATH || process.env.Path || '',
      SYSTEMROOT: process.env.SYSTEMROOT || '',
      WORKPLATFORM_RUN_ID: input.runId,
      WORKPLATFORM_WORKSPACE_DIR: workspaceDir,
      WORKPLATFORM_CAP_TOKEN: input.capabilityToken?.token || '',
      WORKPLATFORM_TOOL_GATEWAY_URL: `${coreBaseUrl}/api/v1/tool-gateway/invoke`,
      DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY || process.env.OPENAI_API_KEY || '',
      DEEPSEEK_BASE_URL:
        process.env.DEEPSEEK_BASE_URL ||
        process.env.OPENAI_BASE_URL ||
        'https://api.deepseek.com/v1',
      DEEPSEEK_MODEL: process.env.DEEPSEEK_MODEL || process.env.OPENAI_MODEL || 'deepseek-chat',
      LLM_MODE: process.env.LLM_MODE || 'real',
      ...(process.env.ALLOW_HARNESS_MOCK ? { ALLOW_HARNESS_MOCK: process.env.ALLOW_HARNESS_MOCK } : {}),
    };

    const customCmd = process.env.DEEPSEEK_HARNESS_CMD;
    const child = customCmd
      ? spawn(customCmd, [taskSpecPath], {
          cwd: workspaceDir,
          env: minimalEnv,
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
        })
      : spawn(process.execPath, [DEFAULT_HARNESS_SCRIPT], {
          cwd: workspaceDir,
          env: minimalEnv,
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
        });

    const session: DeepSeekSession = {
      handle,
      input,
      workspaceDir,
      child,
      state: 'running',
      events: [],
      stderrLines: [],
      startedMs: Date.now(),
    };
    this.sessions.set(input.runId, session);

    const envMaxRuntime = Number(process.env.DEEPSEEK_HARNESS_MAX_RUNTIME_MS);
    const policyMaxRuntime = Math.max(1, Number(input.snapshot.executionPolicy?.timeoutSeconds || 300)) * 1000;
    const timeoutMs =
      Number.isFinite(envMaxRuntime) && envMaxRuntime > 0 ? envMaxRuntime : policyMaxRuntime;
    const timeoutHandle = setTimeout(() => this.handleTimeout(session, timeoutMs), timeoutMs);
    timeoutHandle.unref?.();
    session.timeoutHandle = timeoutHandle;

    let stdoutBuf = '';
    child.stdout?.on('data', (chunk: Buffer) => {
      stdoutBuf += chunk.toString('utf8');
      const lines = stdoutBuf.split(/\r?\n/);
      stdoutBuf = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed) as {
            type?: string;
            summary?: string;
            payload?: Record<string, unknown>;
          };
          if (parsed.type === 'harness.summary') {
            session.summaryText = parsed.summary || '';
            session.summaryPayload = parsed.payload || {};
          }
          this.pushEvent(
            session,
            parsed.type || 'run.progress',
            parsed.summary || trimmed,
            parsed.payload
          );
        } catch {
          this.pushEvent(session, 'run.progress', trimmed);
        }
      }
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      const txt = chunk.toString('utf8').trim();
      if (txt) session.stderrLines.push(txt);
    });

    child.on('close', (code) => {
      if (session.state === 'cancelled' || session.timedOut) return;
      if (session.timeoutHandle) clearTimeout(session.timeoutHandle);
      const durationMs = Math.max(1, Date.now() - session.startedMs);
      const ok = code === 0;
      session.state = ok ? 'completed' : 'failed';
      session.finishedMs = Date.now();

      const fileList = Array.isArray(session.summaryPayload?.artifacts)
        ? (session.summaryPayload!.artifacts as string[])
        : [];
      const artifacts = fileList.map((rel) => ({
        title: rel,
        vaultPath: path.relative(config.vaultRoot, path.join(workspaceDir, rel)).replace(/\\/g, '/'),
        mimeType: rel.endsWith('.md') ? 'text/markdown' : 'text/javascript',
      }));

      const usageRaw = (session.summaryPayload?.usage || {}) as Record<string, number>;
      session.result = {
        status: ok ? 'succeeded' : 'failed',
        summary:
          session.summaryText ||
          (ok
            ? `[DeepSeekCodingHarness] Completed in ${durationMs}ms (${artifacts.length} artifacts)`
            : `[DeepSeekCodingHarness] Exited with code ${code}: ${session.stderrLines.join(' ').slice(0, 200)}`),
        structuredOutput: {
          executorId: this.id,
          exitCode: code,
          workspaceDir,
          artifacts: fileList,
          proposedChanges: session.summaryPayload?.proposedChanges || [],
        },
        artifacts,
        evidence: [
          {
            type: 'deepseek_harness_trace',
            ref: externalRefId,
            summary: `DeepSeek Coding Harness exited ${code} in ${durationMs}ms with ${session.events.length} events`,
          },
        ],
        proposedChanges: Array.isArray(session.summaryPayload?.proposedChanges)
          ? session.summaryPayload!.proposedChanges
          : [],
        usage: {
          promptTokens: Number(usageRaw.promptTokens || 0),
          completionTokens: Number(usageRaw.completionTokens || 0),
          estimatedCost: Number(usageRaw.estimatedCost || 0),
          stepsUsed: session.events.length,
          durationMs,
        },
        ...(ok
          ? {}
          : {
              error: {
                code: 'DEEPSEEK_HARNESS_FAILED',
                message: session.stderrLines.join(' ') || `Exit code ${code}`,
                retryable: false,
              },
            }),
      };

      this.completeHook?.(input.runId, session.result);
      this.pruneSessions();
    });

    return handle;
  }

  async resume(_handle: ExecutionHandle, _input?: ResumeInput): Promise<void> {
    throw new Error('DEEPSEEK_HARNESS_NOT_RESUMABLE');
  }

  async steer(_handle: ExecutionHandle, _message: string): Promise<void> {
    throw new Error('DEEPSEEK_HARNESS_NOT_STEERABLE');
  }

  async cancel(handle: ExecutionHandle): Promise<void> {
    const session = this.sessions.get(handle.runId);
    if (!session) return;
    if (session.timeoutHandle) clearTimeout(session.timeoutHandle);
    session.state = 'cancelled';
    session.finishedMs = Date.now();
    if (session.child && !session.child.killed) {
      try {
        session.child.kill('SIGTERM');
      } catch {
        // ignore
      }
    }
    this.pushEvent(session, 'run.cancelled', 'DeepSeek Coding Harness process killed by Orchestrator');
    session.result = {
      status: 'cancelled',
      summary: '[DeepSeekCodingHarness] Killed by Orchestrator.',
      artifacts: [],
      evidence: [],
      proposedChanges: [],
      usage: {
        promptTokens: 0,
        completionTokens: 0,
        estimatedCost: 0,
        stepsUsed: session.events.length,
        durationMs: Math.max(1, Date.now() - session.startedMs),
      },
    };
  }

  async getStatus(handle: ExecutionHandle): Promise<ExecutionStatus> {
    const session = this.sessions.get(handle.runId);
    if (!session) return { state: 'lost', error: 'DeepSeek handle not found' };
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
    const after = cursor ? Number(cursor) || 0 : 0;
    return session.events.filter((ev) => Number(ev.cursor) > after);
  }

  async collectResult(handle: ExecutionHandle): Promise<ExecutionResult> {
    const session = this.sessions.get(handle.runId);
    if (!session || !session.result) {
      throw new Error(`DEEPSEEK_RESULT_NOT_READY: ${handle.externalRefId}`);
    }
    return session.result;
  }

  private pushEvent(
    session: DeepSeekSession,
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
    this.eventHook?.(session.input.runId, ev);
  }
}
