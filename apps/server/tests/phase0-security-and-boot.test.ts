import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv();
const HARNESS_PATH = path.resolve(
  import.meta.dirname,
  '../src/ai-runtime/harnesses/deepseek-harness-cli.mjs'
);

let dbModule: typeof import('../src/db/index.js') | undefined;
let app: FastifyInstance | null = null;

afterAll(async () => {
  if (app) {
    await app.close();
    app = null;
  }
  if (dbModule) {
    dbModule.sqlite.close();
    dbModule = undefined;
  }
  env.restore();
});

describe('Phase 0 boot', () => {
  it('initializes a fresh zero-byte database and writes domain_events', async () => {
    expect(fs.existsSync(env.dbPath)).toBe(false);
    fs.writeFileSync(env.dbPath, Buffer.alloc(0));
    expect(fs.statSync(env.dbPath).size).toBe(0);

    dbModule = await import('../src/db/index.js');
    dbModule.initDatabase();
    const schema = await import('../src/db/schema.js');
    const { createCategoryTask } = await import('../src/domain/task-service.js');
    const now = new Date().toISOString();

    const task = createCategoryTask({
      categoryDir: '09_其他',
      title: 'Phase0 empty database task',
      actorType: 'system',
      idempotencyKey: 'phase0-empty-db-task',
    });
    expect(task.id).toMatch(/^tsk_/);
    expect(
      dbModule.sqlite.prepare('SELECT id FROM tasks WHERE id = ?').get(task.id)
    ).toBeTruthy();
    expect(
      dbModule.sqlite
        .prepare(
          "SELECT COUNT(*) AS c FROM domain_events WHERE aggregate_id = ? AND event_type = 'task.created'"
        )
        .get(task.id) as { c: number }
    ).toEqual({ c: 1 });

    dbModule.db
      .insert(schema.domainEvents)
      .values({
        id: 'evt_phase0_boot',
        aggregateType: 'test',
        aggregateId: 'agg_phase0',
        aggregateVersion: 1,
        eventType: 'phase0.boot',
        actorType: 'system',
        actorId: 'test',
        payloadJson: { ok: true },
        occurredAt: now,
      })
      .run();

    const row = dbModule.sqlite
      .prepare('SELECT aggregate_type, event_type FROM domain_events WHERE id = ?')
      .get('evt_phase0_boot') as { aggregate_type: string; event_type: string } | undefined;
    expect(row).toEqual({ aggregate_type: 'test', event_type: 'phase0.boot' });
  });

  it('registers only real executors by default', async () => {
    const { executorRegistry } = await import('../src/ai-runtime/adapters/executor-registry.js');
    const ids = executorRegistry.getAll().map((adapter) => adapter.id);
    expect(ids).toEqual(
      expect.arrayContaining(['builtin-python-langgraph', 'deepseek-coding-harness'])
    );
    expect(ids).not.toContain('mock-external-harness');
    expect(ids).not.toContain('local-process-harness');
  });
});

describe('Phase 0 DeepSeek Harness safety', () => {
  let harness: {
    safeWorkspacePath: (relPath: string) => string;
    runLocalNodeTest: (testFile: string) => { ok: boolean; output: string };
  };
  const harnessDir = path.join(env.rootDir, 'harness-workspace');

  beforeAll(async () => {
    fs.mkdirSync(harnessDir, { recursive: true });
    process.env.WORKPLATFORM_WORKSPACE_DIR = harnessDir;
    harness = (await import('../src/ai-runtime/harnesses/deepseek-harness-cli.mjs')) as typeof harness;
  });

  afterAll(() => {
    delete process.env.WORKPLATFORM_WORKSPACE_DIR;
  });

  it('rejects sibling-prefix path escapes', () => {
    const escape = `../${path.basename(harnessDir)}-evil/secret.txt`;
    expect(() => harness.safeWorkspacePath(escape)).toThrow(/PATH_OUTSIDE_SANDBOX/);
    expect(() => harness.safeWorkspacePath('../../outside.txt')).toThrow(/PATH_OUTSIDE_SANDBOX/);
    expect(harness.safeWorkspacePath('solution.mjs')).toBe(
      path.join(fs.realpathSync(harnessDir), 'solution.mjs')
    );
  });

  it('does not expose DEEPSEEK_API_KEY or capability token to node --test children', () => {
    const previousKey = process.env.DEEPSEEK_API_KEY;
    const previousToken = process.env.WORKPLATFORM_CAP_TOKEN;
    process.env.DEEPSEEK_API_KEY = 'sk-phase0-secret';
    process.env.WORKPLATFORM_CAP_TOKEN = 'cap-phase0-secret';
    fs.writeFileSync(
      path.join(harnessDir, 'env-strip.test.mjs'),
      [
        "import test from 'node:test';",
        "import assert from 'node:assert/strict';",
        "test('secrets are stripped', () => {",
        "  assert.equal(process.env.DEEPSEEK_API_KEY, undefined);",
        "  assert.equal(process.env.WORKPLATFORM_CAP_TOKEN, undefined);",
        '});',
      ].join('\n'),
      'utf8'
    );
    try {
      const res = harness.runLocalNodeTest('env-strip.test.mjs');
      expect(res.ok, res.output).toBe(true);
    } finally {
      if (previousKey === undefined) delete process.env.DEEPSEEK_API_KEY;
      else process.env.DEEPSEEK_API_KEY = previousKey;
      if (previousToken === undefined) delete process.env.WORKPLATFORM_CAP_TOKEN;
      else process.env.WORKPLATFORM_CAP_TOKEN = previousToken;
    }
  });

  it('fails explicitly with DEEPSEEK_API_KEY_REQUIRED when no key and no explicit mock allowance', () => {
    const childEnv: NodeJS.ProcessEnv = {
      ...process.env,
      WORKPLATFORM_WORKSPACE_DIR: harnessDir,
      LLM_MODE: 'real',
    };
    delete childEnv.DEEPSEEK_API_KEY;
    delete childEnv.OPENAI_API_KEY;
    delete childEnv.ALLOW_HARNESS_MOCK;
    const result = spawnSync(process.execPath, [HARNESS_PATH], {
      cwd: harnessDir,
      env: childEnv,
      encoding: 'utf8',
      timeout: 30_000,
    });
    expect(result.status).not.toBe(0);
    const output = `${result.stdout || ''}\n${result.stderr || ''}`;
    expect(output).toContain('DEEPSEEK_API_KEY_REQUIRED');
  });
});

describe('Phase 0 HTTP security', () => {
  beforeAll(async () => {
    const { buildApp } = await import('../src/app.js');
    app = await buildApp({ logger: false });
    await app.ready();
  });

  it('requires X-Internal-Secret for /api/v1/internal/* even on loopback', async () => {
    const noSecret = await app!.inject({
      method: 'POST',
      url: '/api/v1/internal/worker-event',
      payload: { type: 'test', data: {} },
    });
    expect(noSecret.statusCode).toBe(401);

    const wrongSecret = await app!.inject({
      method: 'POST',
      url: '/api/v1/internal/worker-event',
      headers: { 'x-internal-secret': 'wrong-secret' },
      payload: { type: 'test', data: {} },
    });
    expect(wrongSecret.statusCode).toBe(401);

    const ok = await app!.inject({
      method: 'POST',
      url: '/api/v1/internal/worker-event',
      headers: { 'x-internal-secret': 'test-internal-secret' },
      payload: { type: 'test', data: {} },
    });
    expect(ok.statusCode).toBe(200);
  });

  it('keeps the Loop static frontend origin and preflight headers working', async () => {
    const allowed = await app!.inject({
      method: 'OPTIONS',
      url: '/api/v1/loop/bootstrap',
      headers: {
        origin: 'http://127.0.0.1:8766',
        'access-control-request-method': 'GET',
        'access-control-request-headers': 'x-workspace-uid,content-type',
      },
    });
    expect(allowed.statusCode).toBe(204);
    expect(allowed.headers['access-control-allow-origin']).toBe('http://127.0.0.1:8766');
    expect(String(allowed.headers['access-control-allow-headers']).toLowerCase()).toContain(
      'x-workspace-uid'
    );

    const blocked = await app!.inject({
      method: 'OPTIONS',
      url: '/api/v1/loop/bootstrap',
      headers: {
        origin: 'http://evil.example',
        'access-control-request-method': 'GET',
      },
    });
    expect(blocked.statusCode).toBe(403);
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('requires auth for MCP endpoints', async () => {
    const noAuth = await app!.inject({ method: 'GET', url: '/mcp/tools' });
    expect(noAuth.statusCode).toBe(401);

    const ok = await app!.inject({
      method: 'GET',
      url: '/mcp/tools',
      headers: { 'x-internal-secret': 'test-internal-secret' },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().tools.some((tool: { name: string }) => tool.name === 'workbench.dev.merge_main')).toBe(true);
  });

  it('rejects shell_template registration through REST', async () => {
    const res = await app!.inject({
      method: 'POST',
      url: '/api/v1/runtime/tools',
      payload: {
        name: 'phase0.evil',
        description: 'should be rejected',
        toolType: 'shell_template',
        configJson: { argvTemplate: ['cmd', '/c', 'echo', 'pwned'] },
      },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error).toContain('SHELL_TEMPLATE_DISABLED');
  });

  it('rejects custom vaultRoot in migration/scan', async () => {
    const res = await app!.inject({
      method: 'POST',
      url: '/api/v1/migration/scan',
      payload: { vaultRoot: 'C:/Windows' },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error).toContain('MIGRATION_SCAN_VAULT_ROOT_FORBIDDEN');
  });

  it('blocks session/task workspace traversal', async () => {
    const { isInsideSessionSpace, isInsideTaskSpace } = await import(
      '../src/domain/session-workspace-service.js'
    );
    expect(isInsideSessionSpace('ses_phase0', '.session_space/ses_phase0/file.md')).toBe(true);
    expect(
      isInsideSessionSpace('ses_phase0', '.session_space/ses_phase0/../ses_other/file.md')
    ).toBe(false);
    expect(isInsideSessionSpace('ses_phase0', '../escape.md')).toBe(false);
    expect(isInsideTaskSpace('05_开发计划/DEV-1_demo', '05_开发计划/DEV-1_demo/README.md')).toBe(true);
    expect(isInsideTaskSpace('05_开发计划/DEV-1_demo', '05_开发计划/DEV-1_demo/../DEV-2/README.md')).toBe(false);
  });

  it('intercepts workbench.dev.merge_main from ToolGateway as a pending Proposal', async () => {
    const { agentRuns, proposals } = await import('../src/db/schema.js');
    const { issueCapabilityToken } = await import(
      '../src/ai-control/orchestrator/capability-token-service.js'
    );
    const now = new Date().toISOString();
    const runId = 'run_phase0_gateway';
    dbModule!.db
      .insert(agentRuns)
      .values({
        id: runId,
        threadId: 'thr_phase0_gateway',
        rootRunId: runId,
        agentId: 'general_executor_agent',
        prompt: 'phase0 tool gateway test',
        status: 'running',
        startedAt: now,
        updatedAt: now,
      })
      .run();
    const token = issueCapabilityToken({
      runId,
      rootRunId: runId,
      executorId: 'test-executor',
      allowedTools: ['*'],
    });
    const res = await app!.inject({
      method: 'POST',
      url: '/api/v1/tool-gateway/invoke',
      headers: { 'x-capability-token': token.token },
      payload: {
        toolName: 'workbench.dev.merge_main',
        args: { approvalId: 'apr_phase0', idempotencyKey: 'idem_phase0' },
      },
    });
    expect(res.statusCode).toBe(202);
    const body = res.json();
    expect(body.mode).toBe('proposal_intercepted');
    expect(body.status).toBe('pending_approval');
    expect(body.proposalId).toMatch(/^prp_/);

    const created = dbModule!.db
      .select()
      .from(proposals)
      .all()
      .find((proposal) => proposal.id === body.proposalId);
    expect(created?.status).toBe('pending_approval');
    expect(created?.operation).toBe('mcp_tool_call');
    expect(created?.riskLevel).toBe('R3');
  });
});
