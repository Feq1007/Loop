import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { eq } from 'drizzle-orm';
import { ulid } from 'ulid';
import { config, isInsideDir, nowIso } from '../../config.js';
import { db } from '../../db/index.js';
import { tasks } from '../../db/schema.js';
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
export const STDIO_BRIDGE_SCRIPT = path.resolve(
  __dirname,
  '../../../src/mcp/stdio-bridge.mjs'
);

export type ExternalCliKind = 'agy' | 'codex';

export interface ExternalCliCommandOverride {
  command: string;
  prefixArgs?: string[];
}

const commandOverrides = new Map<string, ExternalCliCommandOverride | null>();
const customPathGetters = new Map<ExternalCliKind, () => string | null | undefined>();

export function setExternalCliCommandForTest(
  executorId: 'agy-cli-harness' | 'codex-cli-harness',
  override: ExternalCliCommandOverride | null
) {
  if (!override) commandOverrides.delete(executorId);
  else commandOverrides.set(executorId, override);
}

export function registerExternalCliPathGetter(
  kind: ExternalCliKind,
  getter: () => string | null | undefined
) {
  customPathGetters.set(kind, getter);
}

function findInPath(names: string[]): string | null {
  const pathEnv = process.env.PATH || process.env.Path || '';
  const dirs = pathEnv.split(path.delimiter).filter(Boolean);
  for (const dir of dirs) {
    for (const name of names) {
      const full = path.join(dir, name);
      if (fs.existsSync(full)) return full;
    }
  }
  return null;
}

function findLatestCodexWindowsBin(): string | null {
  const localAppData = process.env.LOCALAPPDATA || '';
  if (localAppData) {
    const binRoot = path.join(localAppData, 'OpenAI', 'Codex', 'bin');
    if (fs.existsSync(binRoot)) {
      try {
        const candidates = fs
          .readdirSync(binRoot, { withFileTypes: true })
          .filter((d) => d.isDirectory())
          .map((d) => path.join(binRoot, d.name, 'codex.exe'))
          .filter((p) => fs.existsSync(p))
          .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
        if (candidates[0]) return candidates[0];
      } catch {
        // ignore unreadable directories
      }
    }
  }
  const userProfile = process.env.USERPROFILE || '';
  if (userProfile) {
    const fallback = path.join(userProfile, '.codex', 'plugins', '.plugin-appserver', 'codex.exe');
    if (fs.existsSync(fallback)) return fallback;
  }
  return null;
}

export function resolveExternalCliBinary(kind: ExternalCliKind): ExternalCliCommandOverride | null {
  const executorId = kind === 'agy' ? 'agy-cli-harness' : 'codex-cli-harness';
  const override = commandOverrides.get(executorId);
  if (override) return override;

  const custom = customPathGetters.get(kind)?.()?.trim();
  if (custom && fs.existsSync(custom)) {
    return { command: custom };
  }

  const envBin = (kind === 'agy' ? process.env.AGY_CLI_BIN : process.env.CODEX_CLI_BIN)?.trim();
  if (envBin && fs.existsSync(envBin)) {
    return { command: envBin };
  }

  const inPath =
    process.platform === 'win32'
      ? findInPath(kind === 'agy' ? ['agy.exe', 'agy.cmd', 'agy'] : ['codex.exe', 'codex.cmd', 'codex'])
      : findInPath([kind]);
  if (inPath) return { command: inPath };

  if (process.platform === 'win32') {
    if (kind === 'agy') {
      const localAgy = path.join(process.env.LOCALAPPDATA || '', 'agy', 'bin', 'agy.exe');
      if (fs.existsSync(localAgy)) return { command: localAgy };
    } else {
      const codexWin = findLatestCodexWindowsBin();
      if (codexWin) return { command: codexWin };
    }
  }

  return null;
}

const PRESERVED_OS_ENV_KEYS = [
  'PATH',
  'Path',
  'PATHEXT',
  'SYSTEMROOT',
  'SystemRoot',
  'SYSTEMDRIVE',
  'WINDIR',
  'COMSPEC',
  'HOME',
  'USERPROFILE',
  'LOCALAPPDATA',
  'APPDATA',
  'TEMP',
  'TMP',
  'TMPDIR',
  'CODEX_HOME',
  'LANG',
  'LC_ALL',
  'LC_CTYPE',
];

const SCRUBBED_SECRET_KEYS = [
  'WORKBENCH_DB_PATH',
  'CHECKPOINT_DB_PATH',
  'WORKPLATFORM_AUTH_TOKEN',
  'WORKPLATFORM_INTERNAL_SECRET',
  'WORKPLATFORM_CAP_TOKEN_SECRET',
  'DEEPSEEK_API_KEY',
  'OPENAI_API_KEY',
];

export function buildExternalCliEnv(params: {
  runId: string;
  mcpUrl: string;
  capabilityToken: string;
  workspaceDir: string;
}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const key of PRESERVED_OS_ENV_KEYS) {
    if (process.env[key] !== undefined) {
      env[key] = process.env[key];
    }
  }
  for (const secretKey of SCRUBBED_SECRET_KEYS) {
    delete env[secretKey];
  }
  env.WORKPLATFORM_RUN_ID = params.runId;
  env.WORKPLATFORM_MCP_URL = params.mcpUrl;
  env.WORKPLATFORM_CAP_TOKEN = params.capabilityToken;
  env.WORKPLATFORM_WORKSPACE_DIR = params.workspaceDir;
  return env;
}

function toPosixForToml(p: string): string {
  return p.replace(/\\/g, '/');
}

function resolveRunWorkspace(input: ExecutionInput): string {
  const metaDir =
    typeof input.metadata?.workspaceDir === 'string' && input.metadata.workspaceDir.trim()
      ? input.metadata.workspaceDir.trim()
      : null;

  if (metaDir) {
    if (path.isAbsolute(metaDir) && fs.existsSync(metaDir) && fs.statSync(metaDir).isDirectory()) {
      return path.resolve(metaDir);
    }
    const vaultCandidate = path.resolve(config.vaultRoot, metaDir);
    if (
      isInsideDir(config.vaultRoot, vaultCandidate) &&
      fs.existsSync(vaultCandidate) &&
      fs.statSync(vaultCandidate).isDirectory()
    ) {
      return vaultCandidate;
    }
  }

  if (input.taskId) {
    const task = db.select().from(tasks).where(eq(tasks.id, input.taskId)).get();
    if (task?.vaultPath) {
      const candidate = path.resolve(config.vaultRoot, task.vaultPath);
      if (isInsideDir(config.vaultRoot, candidate)) {
        fs.mkdirSync(candidate, { recursive: true });
        return candidate;
      }
    }
  }

  const runDir = path.join(config.vaultRoot, '.os_runs', input.runId);
  fs.mkdirSync(runDir, { recursive: true });
  return runDir;
}

function writeRunContextFiles(
  workspaceDir: string,
  input: ExecutionInput,
  mcpUrl: string
): { contextPath: string; briefPath: string | null } {
  const contextDir = path.join(workspaceDir, '.workplatform');
  fs.mkdirSync(contextDir, { recursive: true });
  const contextPath = path.join(contextDir, 'WORKPLATFORM_RUN_CONTEXT.md');
  const lines = [
    `# WorkPlatform Run Context (${input.runId})`,
    '',
    `- Task ID: \`${input.taskId || 'none'}\``,
    `- Session ID: \`${input.sessionId || 'none'}\``,
    `- Agent ID: \`${input.snapshot.agentId}\``,
    `- MCP Endpoint: \`${mcpUrl}\``,
    `- Allowed Tools: ${input.snapshot.allowedTools.slice(0, 20).join(', ') || 'default read-only'}`,
    '',
    '## Instructions',
    'Prefer calling WorkPlatform MCP tools when reading/updating Workbench tasks, goals, or memories.',
    'All write actions under a CapabilityToken automatically become Proposals awaiting human approval.',
  ];
  fs.writeFileSync(contextPath, lines.join('\n'), 'utf8');

  let briefPath: string | null = null;
  if (typeof input.metadata?.userBriefMarkdown === 'string' && input.metadata.userBriefMarkdown.trim()) {
    briefPath = path.join(contextDir, 'WORKPLATFORM_USER_BRIEF.md');
    fs.writeFileSync(briefPath, input.metadata.userBriefMarkdown, 'utf8');
  }

  return { contextPath, briefPath };
}

function normalizeJsonLine(
  kind: ExternalCliKind,
  parsed: Record<string, unknown>
): { type: string; summary: string; finalText?: string; payload: Record<string, unknown> } {
  const rawType = String(parsed.type || parsed.event || 'run.progress');

  if (rawType === 'harness.summary' || rawType === 'result') {
    const text = String(parsed.summary || parsed.result || parsed.text || '').trim();
    return {
      type: 'harness.summary',
      summary: text || `${kind} completed`,
      finalText: text || undefined,
      payload: parsed,
    };
  }

  if (rawType === 'item.completed' && parsed.item && typeof parsed.item === 'object') {
    const item = parsed.item as Record<string, unknown>;
    if (item.type === 'agent_message' && typeof item.text === 'string') {
      return {
        type: 'run.progress',
        summary: item.text.slice(0, 240),
        finalText: item.text,
        payload: parsed,
      };
    }
    if (item.type === 'command_execution' || item.type === 'mcp_tool_call') {
      return {
        type: 'tool.completed',
        summary: `${item.type}: ${String(item.command || item.tool || item.name || 'done').slice(0, 140)}`,
        payload: parsed,
      };
    }
  }

  if (rawType === 'tool_use' || rawType === 'tool.requested') {
    return {
      type: 'tool.requested',
      summary: `调用工具 ${String(parsed.name || parsed.tool || 'unknown')}`,
      payload: parsed,
    };
  }

  if (rawType === 'tool_result' || rawType === 'tool.completed') {
    return {
      type: 'tool.completed',
      summary: String(parsed.summary || `工具完成 ${String(parsed.name || parsed.tool || '')}`).trim(),
      payload: parsed,
    };
  }

  if (rawType === 'assistant' && parsed.message && typeof parsed.message === 'object') {
    const msg = parsed.message as Record<string, unknown>;
    const text =
      typeof msg.content === 'string'
        ? msg.content
        : Array.isArray(msg.content)
          ? msg.content
              .map((p) => (p && typeof p === 'object' ? String((p as Record<string, unknown>).text || '') : ''))
              .join('')
          : '';
    if (text.trim()) {
      return {
        type: 'run.progress',
        summary: text.trim().slice(0, 240),
        finalText: text.trim(),
        payload: parsed,
      };
    }
  }

  if (typeof parsed.text === 'string' && parsed.text.trim()) {
    return {
      type: 'run.progress',
      summary: parsed.text.trim().slice(0, 240),
      payload: parsed,
    };
  }

  return {
    type: rawType,
    summary: String(parsed.summary || parsed.message || rawType).slice(0, 240),
    payload: parsed,
  };
}

interface CliSession {
  handle: ExecutionHandle;
  input: ExecutionInput;
  workspaceDir: string;
  lastMessageFile?: string;
  child: ChildProcess | null;
  state: ExecutionStatus['state'];
  events: ExecutionEvent[];
  stderrLines: string[];
  finalText: string;
  startedMs: number;
  finishedMs?: number;
  timedOut?: boolean;
  timeoutHandle?: NodeJS.Timeout;
  result?: ExecutionResult;
}

export class ExternalCliHarnessAdapter implements ExecutionAdapter {
  readonly id: 'agy-cli-harness' | 'codex-cli-harness';
  readonly name: string;
  readonly kind = 'external' as const;
  private readonly cliKind: ExternalCliKind;
  private sessions = new Map<string, CliSession>();
  private eventHook: ((runId: string, ev: ExecutionEvent) => void) | null = null;
  private completeHook: ((runId: string, res: ExecutionResult) => void) | null = null;

  constructor(cliKind: ExternalCliKind) {
    this.cliKind = cliKind;
    this.id = cliKind === 'agy' ? 'agy-cli-harness' : 'codex-cli-harness';
    this.name =
      cliKind === 'agy' ? 'Antigravity CLI (agy)' : 'OpenAI Codex CLI (codex)';
  }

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
      supportsSubagents: true,
      supportsMcp: true,
      supportsArtifacts: true,
      supportsHumanApprovalPause: true,
      supportsCancel: true,
      supportsEventCursor: true,
      isolation: 'process',
      maxConcurrency: 2,
      estimatedStartupLatencyMs: 320,
      unitOverheadCost: 0.02,
      automationEligible: true,
    };
  }

  async healthCheck(): Promise<{
    healthy: boolean;
    latencyMs: number;
    detail?: string;
    binaryPath?: string | null;
  }> {
    const t0 = Date.now();
    const resolved = resolveExternalCliBinary(this.cliKind);
    if (!resolved) {
      return {
        healthy: false,
        latencyMs: Date.now() - t0,
        binaryPath: null,
        detail: `${this.cliKind.toUpperCase()}_CLI_NOT_FOUND`,
      };
    }
    try {
      const args = [...(resolved.prefixArgs || []), '--version'];
      const probe = spawnSync(resolved.command, args, {
        timeout: 3000,
        encoding: 'utf8',
        windowsHide: true,
      });
      const ver = (probe.stdout || probe.stderr || '').trim().split(/\r?\n/)[0]?.slice(0, 80);
      return {
        healthy: probe.status === 0 || Boolean(commandOverrides.get(this.id)),
        latencyMs: Date.now() - t0,
        binaryPath: resolved.command,
        detail: ver || `detected at ${resolved.command}`,
      };
    } catch (err) {
      return {
        healthy: false,
        latencyMs: Date.now() - t0,
        binaryPath: resolved.command,
        detail: (err as Error).message,
      };
    }
  }

  private buildArgs(params: {
    resolved: ExternalCliCommandOverride;
    workspaceDir: string;
    enrichedPrompt: string;
    mcpUrl: string;
    capToken: string;
    lastMessageFile?: string;
  }): string[] {
    const prefix = params.resolved.prefixArgs || [];
    if (this.cliKind === 'agy') {
      return [
        ...prefix,
        '--print',
        '--output-format',
        'stream-json',
        '--mode',
        'accept-edits',
        '--add-dir',
        params.workspaceDir,
        '--',
        params.enrichedPrompt,
      ];
    }

    const args = [
      ...prefix,
      'exec',
      '--json',
      '--color',
      'never',
      '--skip-git-repo-check',
      '--sandbox',
      'workspace-write',
      '-C',
      params.workspaceDir,
    ];
    if (params.lastMessageFile) {
      args.push('-o', params.lastMessageFile);
    }
    args.push(
      '-c',
      `mcp_servers.workplatform.command=${JSON.stringify(toPosixForToml(process.execPath))}`,
      '-c',
      `mcp_servers.workplatform.args=[${JSON.stringify(toPosixForToml(STDIO_BRIDGE_SCRIPT))}]`,
      '-c',
      `mcp_servers.workplatform.env.WORKPLATFORM_MCP_URL=${JSON.stringify(params.mcpUrl)}`,
      '-c',
      `mcp_servers.workplatform.env.WORKPLATFORM_CAP_TOKEN=${JSON.stringify(params.capToken)}`,
      '--',
      params.enrichedPrompt
    );
    return args;
  }

  async start(input: ExecutionInput): Promise<ExecutionHandle> {
    const existing = this.sessions.get(input.runId);
    if (existing) return existing.handle;

    const resolved = resolveExternalCliBinary(this.cliKind);
    if (!resolved) {
      throw new Error(`${this.cliKind.toUpperCase()}_CLI_NOT_FOUND`);
    }

    const workspaceDir = resolveRunWorkspace(input);
    const mcpUrl = `http://${config.host}:${config.port}/mcp`;
    const capToken = input.capabilityToken?.token || '';
    const { contextPath, briefPath } = writeRunContextFiles(workspaceDir, input, mcpUrl);
    const lastMessageFile =
      this.cliKind === 'codex'
        ? path.join(workspaceDir, '.workplatform', `${input.runId}_last_message.md`)
        : undefined;

    const promptParts = [
      input.prompt,
      '',
      `[WorkPlatform Context]`,
      `- Run context file: ${contextPath}`,
      ...(briefPath ? [`- User live brief file: ${briefPath}`] : []),
      `- Workbench MCP endpoint: ${mcpUrl}`,
    ];
    const enrichedPrompt = promptParts.join('\n');

    const args = this.buildArgs({
      resolved,
      workspaceDir,
      enrichedPrompt,
      mcpUrl,
      capToken,
      lastMessageFile,
    });

    const childEnv = buildExternalCliEnv({
      runId: input.runId,
      mcpUrl,
      capabilityToken: capToken,
      workspaceDir,
    });

    const externalRefId = `${this.cliKind}_${ulid()}`;
    const handle: ExecutionHandle = {
      executorId: this.id,
      externalRefId,
      runId: input.runId,
      startedAt: nowIso(),
      meta: {
        workspaceDir,
        binaryPath: resolved.command,
        cliKind: this.cliKind,
        contextPath,
      },
    };

    const child = spawn(resolved.command, args, {
      cwd: workspaceDir,
      env: childEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    const session: CliSession = {
      handle,
      input,
      workspaceDir,
      lastMessageFile,
      child,
      state: 'running',
      events: [],
      stderrLines: [],
      finalText: '',
      startedMs: Date.now(),
    };
    this.sessions.set(input.runId, session);

    const timeoutMs =
      Math.max(10, Number(input.snapshot.executionPolicy?.timeoutSeconds || 600)) * 1000;
    const timeoutHandle = setTimeout(() => this.handleTimeout(session, timeoutMs), timeoutMs);
    timeoutHandle.unref?.();
    session.timeoutHandle = timeoutHandle;

    let stdoutBuf = '';
    child.stdout?.on('data', (chunk: Buffer) => {
      stdoutBuf += chunk.toString('utf8');
      const lines = stdoutBuf.split(/\r?\n/);
      stdoutBuf = lines.pop() || '';
      for (const line of lines) {
        this.ingestLine(session, line);
      }
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      const txt = chunk.toString('utf8').trim();
      if (txt) session.stderrLines.push(txt.slice(0, 500));
    });

    child.on('error', (err) => {
      session.stderrLines.push(err.message);
    });

    child.on('close', (code) => {
      if (stdoutBuf.trim()) {
        this.ingestLine(session, stdoutBuf);
        stdoutBuf = '';
      }
      if (session.state === 'cancelled' || session.timedOut) return;
      if (session.timeoutHandle) clearTimeout(session.timeoutHandle);

      const durationMs = Math.max(1, Date.now() - session.startedMs);
      const ok = code === 0;
      session.state = ok ? 'completed' : 'failed';
      session.finishedMs = Date.now();

      if (lastMessageFile && fs.existsSync(lastMessageFile)) {
        const msgTxt = fs.readFileSync(lastMessageFile, 'utf8').trim();
        if (msgTxt) session.finalText = msgTxt;
      }

      session.result = {
        status: ok ? 'succeeded' : 'failed',
        summary:
          session.finalText ||
          (ok
            ? `[${this.name}] Completed in ${durationMs}ms`
            : `[${this.name}] Exited with code ${code}: ${session.stderrLines.join(' ').slice(0, 200)}`),
        structuredOutput: {
          executorId: this.id,
          cliKind: this.cliKind,
          exitCode: code,
          workspaceDir,
          binaryPath: resolved.command,
        },
        artifacts: [],
        evidence: [
          {
            type: `${this.cliKind}_cli_trace`,
            ref: externalRefId,
            summary: `${this.name} exited ${code} in ${durationMs}ms (${session.events.length} events)`,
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
                code: `${this.cliKind.toUpperCase()}_CLI_FAILED`,
                message: session.stderrLines.join(' ') || `Exit code ${code}`,
                retryable: false,
              },
            }),
      };

      this.completeHook?.(input.runId, session.result);
    });

    return handle;
  }

  private ingestLine(session: CliSession, rawLine: string) {
    const trimmed = rawLine.trim();
    if (!trimmed) return;
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      const normalized = normalizeJsonLine(this.cliKind, parsed);
      if (normalized.finalText) {
        session.finalText = normalized.finalText;
      }
      this.pushEvent(session, normalized.type, normalized.summary, normalized.payload);
    } catch {
      this.pushEvent(session, 'run.progress', trimmed.slice(0, 300));
    }
  }

  private handleTimeout(session: CliSession, timeoutMs: number) {
    if (session.state !== 'running' || session.timedOut) return;
    session.timedOut = true;
    session.state = 'failed';
    session.finishedMs = Date.now();
    this.killChild(session.child);
    session.result = {
      status: 'failed',
      summary: `[${this.name}] Timed out after ${timeoutMs}ms`,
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
      error: {
        code: `${this.cliKind.toUpperCase()}_CLI_TIMEOUT`,
        message: `Execution exceeded ${timeoutMs}ms`,
        retryable: false,
      },
    };
    this.pushEvent(session, 'run.timeout', session.result.summary, { timeoutMs });
    this.completeHook?.(session.input.runId, session.result);
  }

  private killChild(child: ChildProcess | null) {
    if (!child || child.killed) return;
    try {
      child.kill('SIGTERM');
    } catch {
      // ignore
    }
    const timer = setTimeout(() => {
      try {
        if (!child.killed) child.kill('SIGKILL');
      } catch {
        // ignore
      }
    }, 2000);
    timer.unref?.();
  }

  async resume(_handle: ExecutionHandle, _input?: ResumeInput): Promise<void> {
    throw new Error(`${this.cliKind.toUpperCase()}_CLI_NOT_RESUMABLE`);
  }

  async steer(_handle: ExecutionHandle, _message: string): Promise<void> {
    throw new Error(`${this.cliKind.toUpperCase()}_CLI_NOT_STEERABLE`);
  }

  async cancel(handle: ExecutionHandle): Promise<void> {
    const session = this.sessions.get(handle.runId);
    if (!session) return;
    if (session.timeoutHandle) clearTimeout(session.timeoutHandle);
    session.state = 'cancelled';
    session.finishedMs = Date.now();
    this.killChild(session.child);
    this.pushEvent(session, 'run.cancelled', `${this.name} killed by Orchestrator`);
    session.result = {
      status: 'cancelled',
      summary: `[${this.name}] Cancelled by user`,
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
    if (!session) return { state: 'lost', error: `${this.name} handle not found` };
    return {
      state: session.state,
      summary: session.result?.summary || session.finalText || undefined,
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
      throw new Error(`${this.cliKind.toUpperCase()}_RESULT_NOT_READY: ${handle.externalRefId}`);
    }
    return session.result;
  }

  private pushEvent(
    session: CliSession,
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
