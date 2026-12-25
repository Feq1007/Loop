import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  CancelRunResponseSchema,
  ExecutorListResponseSchema,
  HarnessPrefsResponseSchema,
  McpRpcResponseSchema,
  OrchestratorEventsResponseSchema,
  OrchestratorStartResponseSchema,
} from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv('workplatform-opt-slice-a-');
process.env.OPENAI_API_KEY = 'sk-openai-never-leak-to-cli';
process.env.DEEPSEEK_API_KEY = 'sk-deepseek-never-leak-to-cli';

let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;
let capTokenModule: typeof import('../src/ai-control/orchestrator/capability-token-service.js') | undefined;
let extCliModule: typeof import('../src/ai-runtime/adapters/external-cli-harness.adapter.js') | undefined;
let mockScriptDir = '';
let mockCliScript = '';
let serverUrl = '';

const internalHeaders = { 'x-internal-secret': 'test-internal-secret' };

beforeAll(async () => {
  mockScriptDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-mock-cli-'));
  mockCliScript = path.join(mockScriptDir, 'mock-cli.mjs');
  fs.writeFileSync(
    mockCliScript,
    `import fs from 'node:fs';
const args = process.argv.slice(2);
if (args.includes('--version')) {
  console.log('mock-cli 1.0.0');
  process.exit(0);
}
if (process.env.MOCK_HANG === '1') {
  console.log(JSON.stringify({ type: 'run.progress', summary: 'hanging for cancel test' }));
  setTimeout(() => process.exit(0), 60000);
} else {
  const leaked = {
    db: Boolean(process.env.WORKBENCH_DB_PATH),
    internal: Boolean(process.env.WORKPLATFORM_INTERNAL_SECRET),
    auth: Boolean(process.env.WORKPLATFORM_AUTH_TOKEN),
    openai: Boolean(process.env.OPENAI_API_KEY),
    deepseek: Boolean(process.env.DEEPSEEK_API_KEY),
    hasCap: Boolean(process.env.WORKPLATFORM_CAP_TOKEN),
    hasMcpUrl: Boolean(process.env.WORKPLATFORM_MCP_URL),
  };
  const outIdx = args.indexOf('-o');
  if (outIdx >= 0 && args[outIdx + 1]) {
    fs.writeFileSync(args[outIdx + 1], 'codex final answer from -o', 'utf8');
  }
  console.log(JSON.stringify({ type: 'tool_use', name: 'read_file' }));
  console.log(JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: JSON.stringify({ args, leaked }) } }));
  console.log(JSON.stringify({ type: 'result', result: 'ok:' + JSON.stringify(leaked) }));
  process.exit(0);
}
`,
    'utf8'
  );

  const { buildApp } = await import('../src/app.js');
  dbModule = await import('../src/db/index.js');
  capTokenModule = await import('../src/ai-control/orchestrator/capability-token-service.js');
  extCliModule = await import('../src/ai-runtime/adapters/external-cli-harness.adapter.js');

  extCliModule.setExternalCliCommandForTest('agy-cli-harness', {
    command: process.execPath,
    prefixArgs: [mockCliScript],
  });
  extCliModule.setExternalCliCommandForTest('codex-cli-harness', {
    command: process.execPath,
    prefixArgs: [mockCliScript],
  });

  app = await buildApp({ logger: false });
  serverUrl = await app.listen({ host: '127.0.0.1', port: 0 });
});

afterAll(async () => {
  extCliModule?.setExternalCliCommandForTest('agy-cli-harness', null);
  extCliModule?.setExternalCliCommandForTest('codex-cli-harness', null);
  await app?.close();
  dbModule?.sqlite.close();
  fs.rmSync(mockScriptDir, { recursive: true, force: true });
  env.restore();
});

async function waitForTerminal(runId: string): Promise<void> {
  for (let i = 0; i < 60; i++) {
    const res = await app!.inject({
      method: 'GET',
      url: `/api/v1/orchestrator/runs/${runId}`,
    });
    const status = (res.json() as { data?: { run?: { status?: string } } }).data?.run?.status;
    if (status && ['succeeded', 'failed', 'cancelled'].includes(status)) return;
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error(`Timed out waiting for run ${runId}`);
}

describe('Slice A: agy/codex CLI adapters, standard MCP handshake & stdio bridge', () => {
  it('handles standard MCP initialize, notifications/initialized, ping and resources/list', async () => {
    const initRes = await app!.inject({
      method: 'POST',
      url: '/mcp',
      headers: internalHeaders,
      payload: { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
    });
    expect(initRes.statusCode).toBe(200);
    const initRpc = McpRpcResponseSchema.parse(initRes.json());
    expect('result' in initRpc && (initRpc.result as Record<string, unknown>).protocolVersion).toBe(
      '2025-03-26'
    );

    const notifRes = await app!.inject({
      method: 'POST',
      url: '/mcp',
      headers: internalHeaders,
      payload: { jsonrpc: '2.0', method: 'notifications/initialized' },
    });
    expect(notifRes.statusCode).toBe(202);

    const pingRes = await app!.inject({
      method: 'POST',
      url: '/mcp',
      headers: internalHeaders,
      payload: { jsonrpc: '2.0', id: 2, method: 'ping' },
    });
    expect(pingRes.statusCode).toBe(200);

    const listRes = await app!.inject({
      method: 'POST',
      url: '/mcp',
      headers: internalHeaders,
      payload: { jsonrpc: '2.0', id: 3, method: 'resources/list' },
    });
    expect(listRes.statusCode).toBe(200);
    const listRpc = McpRpcResponseSchema.parse(listRes.json());
    const resources = (
      'result' in listRpc ? (listRpc.result as { resources: Array<{ uri: string }> }).resources : []
    );
    expect(resources.some((r) => r.uri === 'workbench://user/brief')).toBe(true);
    expect(resources.some((r) => r.uri === 'workbench://goals/active')).toBe(true);
  });

  it('bridges stdio JSON-RPC to /mcp with CapabilityToken firewall', async () => {
    const runStart = await app!.inject({
      method: 'POST',
      url: '/api/v1/orchestrator/runs',
      payload: { prompt: 'seed run for stdio bridge', preferredExecutorId: 'agy-cli-harness' },
    });
    const runId = OrchestratorStartResponseSchema.parse(runStart.json()).data.run.id;
    await waitForTerminal(runId);

    const token = capTokenModule!.issueCapabilityToken({
      runId,
      rootRunId: runId,
      executorId: 'agy-cli-harness',
      allowedTools: ['workbench.tasks.list', 'workbench.tasks.create_idea'],
      workspaceDir: 'runs/test',
      artifactWritePrefix: 'artifacts/test/',
      ttlSeconds: 120,
    });

    const bridgePath = extCliModule!.STDIO_BRIDGE_SCRIPT;
    const child = spawn(process.execPath, [bridgePath], {
      env: {
        PATH: process.env.PATH || '',
        WORKPLATFORM_MCP_URL: `${serverUrl}/mcp`,
        WORKPLATFORM_CAP_TOKEN: token.token,
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const responses: Array<Record<string, unknown>> = [];
    let buf = '';
    child.stdout.on('data', (chunk: Buffer) => {
      buf += chunk.toString('utf8');
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() || '';
      for (const line of lines) {
        if (line.trim()) responses.push(JSON.parse(line));
      }
    });

    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 10, method: 'initialize', params: {} }) + '\n');
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 11, method: 'tools/list' }) + '\n');
    child.stdin.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 12,
        method: 'tools/call',
        params: { name: 'workbench.tasks.list', arguments: {} },
      }) + '\n'
    );
    child.stdin.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 13,
        method: 'tools/call',
        params: {
          name: 'workbench.tasks.create_idea',
          arguments: { title: 'bridge intercepted idea' },
        },
      }) + '\n'
    );
    child.stdin.end();

    await new Promise<void>((resolve, reject) => {
      child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`bridge exited ${code}`))));
    });

    expect(responses.find((r) => r.id === 10)).toBeTruthy();
    expect(responses.find((r) => r.id === 11)).toBeTruthy();
    const readResp = responses.find((r) => r.id === 12) as { result: { content: Array<{ text: string }> } };
    expect(JSON.parse(readResp.result.content[0].text).mode).toBe('executed');

    const writeResp = responses.find((r) => r.id === 13) as { result: { content: Array<{ text: string }> } };
    const writePayload = JSON.parse(writeResp.result.content[0].text);
    expect(writePayload.mode).toBe('proposal_intercepted');
    expect(writePayload.status).toBe('pending_approval');
  });

  it('registers agy/codex executors, scrubs secrets, normalizes JSONL events, persists harness prefs, and cancels', async () => {
    const execRes = await app!.inject({ method: 'GET', url: '/api/v1/orchestrator/executors?refresh=true' });
    expect(execRes.statusCode).toBe(200);
    const executors = ExecutorListResponseSchema.parse(execRes.json()).data;
    expect(executors.some((e) => e.id === 'agy-cli-harness' && e.healthy)).toBe(true);
    expect(executors.some((e) => e.id === 'codex-cli-harness' && e.healthy)).toBe(true);

    // Harness prefs round-trip
    const putPrefs = await app!.inject({
      method: 'PUT',
      url: '/api/v1/orchestrator/harness-prefs',
      payload: { defaultExternalExecutorId: 'codex-cli-harness', autoDispatchToCli: true },
    });
    expect(putPrefs.statusCode).toBe(200);
    const saved = HarnessPrefsResponseSchema.parse(putPrefs.json()).data;
    expect(saved.defaultExternalExecutorId).toBe('codex-cli-harness');
    expect(saved.autoDispatchToCli).toBe(true);

    // Run codex-cli-harness (picked by defaultExternalExecutorId when preferredExecutor='external')
    const codexStart = await app!.inject({
      method: 'POST',
      url: '/api/v1/orchestrator/runs',
      payload: { prompt: 'hello codex', preferredExecutor: 'external' },
    });
    expect(codexStart.statusCode).toBe(200);
    const codexRun = OrchestratorStartResponseSchema.parse(codexStart.json()).data.run;
    expect(codexRun.executorId).toBe('codex-cli-harness');
    await waitForTerminal(codexRun.id);

    const codexEventsRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/orchestrator/runs/${codexRun.id}/events`,
    });
    const codexEvents = OrchestratorEventsResponseSchema.parse(codexEventsRes.json()).data;
    expect(codexEvents.some((e) => e.type === 'tool.requested')).toBe(true);
    const summaryEv = codexEvents.find((e) => e.type === 'harness.summary');
    expect(summaryEv).toBeTruthy();
    const msgEv = codexEvents.find((e) => e.type === 'run.progress' && e.payloadJson?.item);
    const decoded = JSON.parse(((msgEv!.payloadJson.item as { text: string }).text));
    expect(decoded.args).toContain('exec');
    expect(decoded.args).toContain('--json');
    expect(decoded.args.some((a: string) => a.includes('mcp_servers.workplatform.command='))).toBe(true);
    expect(decoded.leaked).toEqual({
      db: false,
      internal: false,
      auth: false,
      openai: false,
      deepseek: false,
      hasCap: true,
      hasMcpUrl: true,
    });

    // Run agy-cli-harness and verify cancel path
    const agyStart = await app!.inject({
      method: 'POST',
      url: '/api/v1/orchestrator/runs',
      payload: { prompt: 'hello agy', preferredExecutorId: 'agy-cli-harness' },
    });
    const agyRun = OrchestratorStartResponseSchema.parse(agyStart.json()).data.run;
    await waitForTerminal(agyRun.id);
    const agyEvents = OrchestratorEventsResponseSchema.parse(
      (await app!.inject({ method: 'GET', url: `/api/v1/orchestrator/runs/${agyRun.id}/events` })).json()
    ).data;
    const agyMsg = agyEvents.find((e) => e.type === 'run.progress' && e.payloadJson?.item);
    const agyDecoded = JSON.parse(((agyMsg!.payloadJson.item as { text: string }).text));
    expect(agyDecoded.args).toContain('--output-format');
    expect(agyDecoded.args).toContain('stream-json');

    // Cancel running check via agy-cli-harness
    const cancelRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/orchestrator/runs/${agyRun.id}/cancel`,
      payload: { reason: 'test cancel idempotent' },
    });
    expect(cancelRes.statusCode).toBe(200);
    expect(CancelRunResponseSchema.parse(cancelRes.json()).data.ok).toBe(true);
  });
});
