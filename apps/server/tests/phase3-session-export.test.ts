import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { SessionExportResponseSchema, SessionResponseSchema } from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv();
let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;
let schemaModule: typeof import('../src/db/schema.js') | undefined;
let sessionService: typeof import('../src/domain/session-service.js') | undefined;
let parseJobService: typeof import('../src/domain/parse-job-service.js') | undefined;

beforeAll(async () => {
  const { buildApp } = await import('../src/app.js');
  dbModule = await import('../src/db/index.js');
  schemaModule = await import('../src/db/schema.js');
  sessionService = await import('../src/domain/session-service.js');
  parseJobService = await import('../src/domain/parse-job-service.js');
  app = await buildApp({ logger: false });
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  dbModule?.sqlite.close();
  env.restore();
});

describe('Phase 3 session diagnostic export', () => {
  it('returns 404 for nonexistent session export', async () => {
    const res = await app!.inject({
      method: 'GET',
      url: '/api/v1/sessions/ses_does_not_exist/export',
    });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: 'SESSION_NOT_FOUND' });
  });

  it('exports full redacted session diagnostic bundle with messages, parse jobs, runs and steps', async () => {
    const created = await app!.inject({
      method: 'POST',
      url: '/api/v1/sessions',
      payload: { title: '问题排查: GitHub/导出测试?', agentProfile: 'idea_mentor_agent' },
    });
    expect(created.statusCode).toBe(200);
    const session = SessionResponseSchema.parse(created.json()).data;

    const fakeBearer = 'Bearer tok_dummy_1234567890abcdef';
    const fakeSk = 'sk-dummyTestKey1234567890';
    sessionService!.appendSessionMessage({
      sessionId: session.id,
      role: 'user',
      content: `调试报错 header=${fakeBearer} key=${fakeSk}`,
      meta: {
        apiKey: 'dummy_meta_api_key',
        token: 'dummy_meta_token',
        channel: 'deep_worker',
      },
    });
    sessionService!.appendSessionMessage({
      sessionId: session.id,
      role: 'system',
      content: '后台解析已完成，正在补充核实。',
      meta: {
        channel: 'parse_task',
        parseEvent: 'ready',
        parsedTitle: 'Feq1007/super-productivity',
        parsedExcerpt: '开源待办与时间追踪工具',
      },
    });

    parseJobService!.createParseJobForSource({
      sessionId: session.id,
      workspaceKind: 'session_temp',
      workspacePath: `.session_space/${session.id}`,
      source: { type: 'url', url: 'https://github.com/Feq1007/super-productivity' },
      instruction: '看看这个项目',
      requestedAction: ['download', 'analyze'],
    });

    const ts = new Date().toISOString();
    const runId = 'run_export_test_01';
    dbModule!.db
      .insert(schemaModule!.agentRuns)
      .values({
        id: runId,
        threadId: `rt_${runId}`,
        sessionId: session.id,
        agentId: 'idea_mentor_agent',
        mode: 'single',
        prompt: `检查 Authorization: ${fakeBearer}`,
        status: 'failed',
        controlSignal: 'none',
        stepCount: 1,
        maxSteps: 4,
        errorMessage: `派发失败 token=${fakeSk}`,
        startedAt: ts,
        finishedAt: ts,
        updatedAt: ts,
      })
      .run();

    dbModule!.db
      .insert(schemaModule!.agentRunSteps)
      .values({
        id: 'stp_export_test_01',
        runId,
        stepNo: 1,
        stepType: 'error',
        toolName: 'dispatch',
        summary: `连接失败 ${fakeSk}`,
        durationMs: 42,
        createdAt: ts,
      })
      .run();

    const res = await app!.inject({
      method: 'GET',
      url: `/api/v1/sessions/${session.id}/export`,
    });
    expect(res.statusCode).toBe(200);
    const data = SessionExportResponseSchema.parse(res.json()).data;

    expect(data.session.id).toBe(session.id);
    expect(data.messages.length).toBe(2);
    expect(data.parseJobs.length).toBe(1);
    expect(data.runs.length).toBe(1);
    expect(data.runs[0].steps.length).toBe(1);
    expect(data.runs[0].steps[0].toolName).toBe('dispatch');
    expect(data.suggestedFileName).toMatch(/^session-/);
    expect(data.suggestedFileName).not.toMatch(/[\\/:*?"<>|]/);

    // Ensure secrets are redacted across both structured payload and markdown
    expect(data.messages[0].content).not.toContain('tok_dummy_1234567890abcdef');
    expect(data.messages[0].content).not.toContain(fakeSk);
    expect(data.messages[0].content).toContain('[REDACTED]');
    expect(data.messages[0].metaJson?.apiKey).toBe('[REDACTED]');
    expect(data.messages[0].metaJson?.token).toBe('[REDACTED]');
    expect(data.runs[0].prompt).not.toContain('tok_dummy_1234567890abcdef');
    expect(data.runs[0].errorMessage).not.toContain(fakeSk);
    expect(data.runs[0].steps[0].summary).not.toContain(fakeSk);

    expect(data.markdown).toContain('## 1. 会话元信息');
    expect(data.markdown).toContain('## 2. 对话消息记录（2 条）');
    expect(data.markdown).toContain('## 3. 解析任务记录（1 项）');
    expect(data.markdown).toContain('## 4. Agent 运行与步骤轨迹（1 次）');
    expect(data.markdown).toContain('## 5. 会话空间文件列表');
    expect(data.markdown).not.toContain('tok_dummy_1234567890abcdef');
    expect(data.markdown).not.toContain(fakeSk);
    expect(data.markdown).toContain('[REDACTED]');
  });
});
