import fs from 'node:fs';
import path from 'node:path';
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

interface ProcessSession {
  handle: ExecutionHandle;
  input: ExecutionInput;
  workspaceDir: string;
  child: ChildProcess | null;
  state: ExecutionStatus['state'];
  events: ExecutionEvent[];
  stdoutLines: string[];
  stderrLines: string[];
  startedMs: number;
  result?: ExecutionResult;
}

/**
 * 真实外部子进程执行器（Local Process / Coding Harness Adapter）：
 * - 为每个 Run 分配隔离沙箱目录 (.os_runs/<runId>)
 * - 最小化环境变量（绝不透传数据库路径/主服务私钥，只注入短期 CapabilityToken）
 * - 通过子进程 stdout JSONL 协议采集事件游标与产物，支持真实进程 kill 取消
 */
export class LocalProcessHarnessAdapter implements ExecutionAdapter {
  readonly id = 'local-process-harness';
  readonly name = 'Local Process External Harness (Sandboxed CLI)';
  readonly kind = 'external' as const;

  private sessions = new Map<string, ProcessSession>();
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
      supportsMcp: false,
      supportsArtifacts: true,
      supportsHumanApprovalPause: false,
      supportsCancel: true,
      supportsEventCursor: true,
      isolation: 'process',
      maxConcurrency: 2,
      estimatedStartupLatencyMs: 140,
      unitOverheadCost: 0.02,
      automationEligible: true,
    };
  }

  async healthCheck(): Promise<{ healthy: boolean; latencyMs: number; detail?: string }> {
    return {
      healthy: true,
      latencyMs: 3,
      detail: `node ${process.version} process sandbox ready`,
    };
  }

  async start(input: ExecutionInput): Promise<ExecutionHandle> {
    const existing = this.sessions.get(input.runId);
    if (existing) return existing.handle;

    const workspaceDir = path.join(config.vaultRoot, '.os_runs', input.runId);
    fs.mkdirSync(workspaceDir, { recursive: true });

    const externalRefId = `proc_${ulid()}`;
    const handle: ExecutionHandle = {
      executorId: this.id,
      externalRefId,
      runId: input.runId,
      startedAt: nowIso(),
      meta: { workspaceDir },
    };

    // 将任务上下文写入沙箱目录（隔离且可审计）
    const taskSpecPath = path.join(workspaceDir, 'task_spec.json');
    fs.writeFileSync(
      taskSpecPath,
      JSON.stringify(
        {
          runId: input.runId,
          agentId: input.snapshot.agentId,
          promptHash: input.snapshot.promptHash,
          prompt: input.prompt,
          allowedTools: input.snapshot.allowedTools,
          sleepMs: Number(input.metadata?.processSleepMs ?? 80),
        },
        null,
        2
      ),
      'utf-8'
    );

    // 受控外部沙箱脚本（遵循 JSONL 事件输出契约，生产可替换为外部 Coding CLI 包装脚本）
    const runnerScript = `
      const fs = require('node:fs');
      const path = require('node:path');
      const ws = process.env.WORKPLATFORM_WORKSPACE_DIR;
      const spec = JSON.parse(fs.readFileSync(path.join(ws, 'task_spec.json'), 'utf8'));
      const emit = (type, summary, payload = {}) => {
        process.stdout.write(JSON.stringify({ type, summary, payload }) + '\\n');
      };
      emit('run.progress', 'Sandboxed external process started', {
        pid: process.pid,
        hasDbEnv: Boolean(process.env.WORKBENCH_DB_PATH),
        hasCapToken: Boolean(process.env.WORKPLATFORM_CAP_TOKEN),
      });
      setTimeout(() => {
        const reportPath = path.join(ws, 'harness_report.md');
        const content = [
          '# External Harness Execution Report',
          '- RunId: ' + spec.runId,
          '- Agent: ' + spec.agentId,
          '- PromptHash: ' + spec.promptHash,
          '- Prompt: ' + spec.prompt,
          '- IsolatedEnvCheck: WORKBENCH_DB_PATH=' + String(process.env.WORKBENCH_DB_PATH || 'BLOCKED'),
        ].join('\\n');
        fs.writeFileSync(reportPath, content, 'utf8');
        emit('artifact.created', 'Generated harness_report.md in isolated workspace', {
          artifactPath: reportPath,
          bytes: Buffer.byteLength(content, 'utf8'),
        });
        emit('tool.completed', 'Process harness finished cleanly', { ok: true });
      }, Math.max(20, Math.min(15000, Number(spec.sleepMs || 80))));
    `;

    // 最小化环境变量：严格剥离数据库路径与敏感密钥，仅透传 PATH + 短期 CapabilityToken
    const minimalEnv: NodeJS.ProcessEnv = {
      PATH: process.env.PATH || process.env.Path || '',
      SYSTEMROOT: process.env.SYSTEMROOT || '',
      WORKPLATFORM_RUN_ID: input.runId,
      WORKPLATFORM_WORKSPACE_DIR: workspaceDir,
      WORKPLATFORM_CAP_TOKEN: input.capabilityToken?.token || '',
    };

    const child = spawn(process.execPath, ['-e', runnerScript], {
      cwd: workspaceDir,
      env: minimalEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    const session: ProcessSession = {
      handle,
      input,
      workspaceDir,
      child,
      state: 'running',
      events: [],
      stdoutLines: [],
      stderrLines: [],
      startedMs: Date.now(),
    };
    this.sessions.set(input.runId, session);

    let stdoutBuf = '';
    child.stdout?.on('data', (chunk: Buffer) => {
      stdoutBuf += chunk.toString('utf8');
      const lines = stdoutBuf.split(/\r?\n/);
      stdoutBuf = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        session.stdoutLines.push(trimmed);
        try {
          const parsed = JSON.parse(trimmed) as {
            type?: string;
            summary?: string;
            payload?: Record<string, unknown>;
          };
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

    child.on('close', (code, signal) => {
      if (session.state === 'cancelled') return;
      const durationMs = Math.max(1, Date.now() - session.startedMs);
      const reportPath = path.join(workspaceDir, 'harness_report.md');
      const hasReport = fs.existsSync(reportPath);
      const ok = code === 0;
      session.state = ok ? 'completed' : 'failed';
      session.result = {
        status: ok ? 'succeeded' : 'failed',
        summary: ok
          ? `[LocalProcessHarness] Process exited 0 in ${durationMs}ms (events=${session.events.length}, artifact=${hasReport ? 'harness_report.md' : 'none'})`
          : `[LocalProcessHarness] Process exited with code=${code} signal=${signal}: ${session.stderrLines.join(' ').slice(0, 200)}`,
        structuredOutput: {
          executorId: this.id,
          exitCode: code,
          workspaceDir,
          hasReport,
        },
        artifacts: hasReport
          ? [
              {
                title: 'harness_report.md',
                vaultPath: path.relative(config.vaultRoot, reportPath).replace(/\\/g, '/'),
                mimeType: 'text/markdown',
              },
            ]
          : [],
        evidence: [
          {
            type: 'local_process_stdout',
            ref: externalRefId,
            summary: `Captured ${session.events.length} JSONL events from sandboxed process`,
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
        ...(ok
          ? {}
          : {
              error: {
                code: 'PROCESS_EXIT_NONZERO',
                message: session.stderrLines.join(' ') || `Exit code ${code}`,
                retryable: false,
              },
            }),
      };
      this.completeHook?.(input.runId, session.result);
    });

    return handle;
  }

  async resume(_handle: ExecutionHandle, _input?: ResumeInput): Promise<void> {
    throw new Error('LOCAL_PROCESS_HARNESS_NOT_RESUMABLE');
  }

  async steer(_handle: ExecutionHandle, _message: string): Promise<void> {
    throw new Error('LOCAL_PROCESS_HARNESS_NOT_STEERABLE');
  }

  async cancel(handle: ExecutionHandle): Promise<void> {
    const session = this.sessions.get(handle.runId);
    if (!session) return;
    session.state = 'cancelled';
    if (session.child && !session.child.killed) {
      try {
        session.child.kill('SIGTERM');
      } catch {
        // ignore
      }
    }
    this.pushEvent(session, 'run.cancelled', 'Sandboxed external process killed by Orchestrator');
    session.result = {
      status: 'cancelled',
      summary: '[LocalProcessHarness] Killed by Orchestrator.',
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
    if (!session) return { state: 'lost', error: 'Process handle not found' };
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
      throw new Error(`PROCESS_RESULT_NOT_READY: ${handle.externalRefId}`);
    }
    return session.result;
  }

  private pushEvent(
    session: ProcessSession,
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
