import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { SessionChatResultSchema } from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv();
let dbModule: typeof import('../src/db/index.js');
let schemaModule: typeof import('../src/db/schema.js');
let sessionService: typeof import('../src/domain/session-service.js');
let classifier: typeof import('../src/domain/chat-intent-classifier.js');
let runtimeRunService: typeof import('../src/domain/runtime-run-service.js');

const originalFetch = globalThis.fetch;

beforeAll(async () => {
  globalThis.fetch = vi.fn(async (input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('/runtime/runs')) {
      return new Response(JSON.stringify({ ok: true, accepted: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  dbModule = await import('../src/db/index.js');
  dbModule.initDatabase();
  schemaModule = await import('../src/db/schema.js');
  sessionService = await import('../src/domain/session-service.js');
  classifier = await import('../src/domain/chat-intent-classifier.js');
  runtimeRunService = await import('../src/domain/runtime-run-service.js');
});

afterAll(() => {
  globalThis.fetch = originalFetch;
  dbModule?.sqlite.close();
  env.restore();
});

describe('Phase 3 tiered URL intent and dual-track explore loop', () => {
  it('classifies mixed URL + question, pure URL, status query and follow-up intents', () => {
    const githubUrl = 'https://github.com/Feq1007/super-productivity';
    const mixed = classifier.classifyChatTurnIntent({
      content: `你给我看看这个项目都在干啥：${githubUrl}`,
      sources: [{ type: 'url', url: githubUrl }],
      existingParseJobsCount: 0,
      requestedAction: ['download', 'analyze'],
    });
    expect(mixed.tier).toBe('rule_regex');
    expect(mixed.intent).toBe('explore_with_source');
    expect(mixed.needsBackgroundParse).toBe(true);
    expect(mixed.needsImmediateExplore).toBe(true);
    expect(mixed.userQuestion).toBe('你给我看看这个项目都在干啥');
    expect(mixed.urlHints[0]).toMatchObject({
      kind: 'github_repo',
      platform: 'GitHub',
      owner: 'Feq1007',
      repo: 'super-productivity',
    });

    const pureUrl = classifier.classifyChatTurnIntent({
      content: githubUrl,
      sources: [{ type: 'url', url: githubUrl }],
      existingParseJobsCount: 0,
      requestedAction: ['download', 'analyze'],
    });
    expect(pureUrl.intent).toBe('parse_only');
    expect(pureUrl.needsBackgroundParse).toBe(true);
    expect(pureUrl.needsImmediateExplore).toBe(false);

    const englishParse = classifier.classifyChatTurnIntent({
      content: 'please parse https://example.com/contract.pdf',
      sources: [{ type: 'url', url: 'https://example.com/contract.pdf' }],
      existingParseJobsCount: 0,
      requestedAction: ['download', 'analyze'],
    });
    expect(englishParse.intent).toBe('parse_only');

    const status = classifier.classifyChatTurnIntent({
      content: '解析好了吗',
      sources: [],
      existingParseJobsCount: 1,
      requestedAction: [],
    });
    expect(status.intent).toBe('parse_status_query');

    const followup = classifier.classifyChatTurnIntent({
      content: '它的本地存储是怎么做的？',
      sources: [],
      existingParseJobsCount: 1,
      requestedAction: [],
    });
    expect(followup.intent).toBe('content_followup');
    expect(followup.needsImmediateExplore).toBe(true);
  });

  it('runs dual-track parse + immediate explore for mixed message and keeps parse_only compatible', async () => {
    const session = sessionService.createSession({ agentProfile: 'idea_mentor_agent' });
    const mixedResult = await sessionService.handleUserChatTurn({
      sessionId: session.id,
      content: '你给我看看这个项目都在干啥：https://github.com/Feq1007/super-productivity',
    });
    const parsedMixed = SessionChatResultSchema.parse(mixedResult);
    expect(parsedMixed.mode).toBe('deep_worker');
    expect(parsedMixed.intent?.intent).toBe('explore_with_source');
    expect(parsedMixed.assistantMessage).toBeNull();
    expect(parsedMixed.runId).toBeTruthy();
    expect(parsedMixed.parseJobs?.length).toBe(1);

    const detail = sessionService.getSessionDetail(session.id)!;
    const startedSys = detail.messages.find((m) => {
      const meta = (m.metaJson || {}) as Record<string, unknown>;
      return m.role === 'system' && meta.parseEvent === 'started';
    });
    expect(startedSys).toBeTruthy();
    expect(startedSys!.content).not.toContain('job_');
    expect(startedSys!.content).not.toContain('ses_');
    expect(startedSys!.content).not.toContain('.session_space');
    const startedMeta = (startedSys!.metaJson || {}) as Record<string, unknown>;
    expect(startedMeta.sourceLabel).toBe('https://github.com/Feq1007/super-productivity');

    const run = runtimeRunService.getAgentRunDetail(parsedMixed.runId!)!.run;
    expect(run.agentId).toBe('idea_mentor_agent');
    const runMeta = (run.metaJson || {}) as Record<string, unknown>;
    expect(runMeta.kind).toBe('initial_explore');
    const allowed = runMeta.allowed_tools as string[];
    expect(Array.isArray(allowed)).toBe(true);
    expect(allowed).not.toContain('net.fetch_url');
    expect(allowed).not.toContain('net.download_url');
    expect(run.prompt).toContain('Feq1007/super-productivity');

    // Pure URL session keeps mode === 'parse_task'
    const pureSession = sessionService.createSession({ agentProfile: 'content_analyst_agent' });
    const pureResult = await sessionService.handleUserChatTurn({
      sessionId: pureSession.id,
      content: 'https://github.com/Feq1007/super-productivity',
    });
    const parsedPure = SessionChatResultSchema.parse(pureResult);
    expect(parsedPure.mode).toBe('parse_task');
    expect(parsedPure.intent?.intent).toBe('parse_only');
    expect(parsedPure.assistantMessage?.role).toBe('assistant');
  });

  it('appends parsed summary system message and triggers contextual supplement run on ready', async () => {
    const session = sessionService.createSession({ agentProfile: 'idea_mentor_agent' });
    const turn = await sessionService.handleUserChatTurn({
      sessionId: session.id,
      content: '你给我看看这个项目都在干啥：https://github.com/Feq1007/super-productivity',
    });
    const jobId = turn.parseJobs![0].id;
    const workspacePath = turn.sessionSpacePath!;

    // Simulate initial explore finishing right before parse ready
    runtimeRunService.updateAgentRunStatus({
      runId: turn.runId!,
      status: 'completed',
      summary: '首轮推测已完成',
    });
    sessionService.appendSessionMessage({
      sessionId: session.id,
      role: 'assistant',
      content: '基于链接推测这可能是一个效率/任务管理项目，待解析核实。',
      meta: { channel: 'deep_worker' },
    });

    const jobRelDir = path.posix.join(workspacePath, 'parse', jobId);
    const jobAbsDir = path.join(env.vaultRoot, jobRelDir);
    fs.mkdirSync(jobAbsDir, { recursive: true });
    const resultDocRel = path.posix.join(jobRelDir, 'result.md');
    const resultJsonRel = path.posix.join(jobRelDir, 'result.json');
    fs.writeFileSync(
      path.join(env.vaultRoot, resultDocRel),
      [
        '# Feq1007/super-productivity',
        '',
        '## 解析内容',
        '### 项目简介',
        'Super Productivity 是一款开源待办与时间追踪工具，支持 Jira/GitHub 集成。',
        '',
        '### 顶层目录',
        '- src/',
        '- packages/',
      ].join('\n'),
      'utf-8'
    );
    fs.writeFileSync(
      path.join(env.vaultRoot, resultJsonRel),
      JSON.stringify(
        {
          title: 'Feq1007/super-productivity',
          source: { type: 'url', url: 'https://github.com/Feq1007/super-productivity' },
        },
        null,
        2
      ),
      'utf-8'
    );

    const existingJob = dbModule.db
      .select()
      .from(schemaModule.jobs)
      .where(eq(schemaModule.jobs.id, jobId))
      .get()!;
    dbModule.db
      .update(schemaModule.jobs)
      .set({
        status: 'completed',
        progress: 100,
        resultJson: {
          ...(existingJob.resultJson || {}),
          workspacePath,
          parsedDocumentPath: resultDocRel,
          parsedJsonPath: resultJsonRel,
        },
      })
      .where(eq(schemaModule.jobs.id, jobId))
      .run();

    const readyRes = await sessionService.handleParseJobReady(jobId);
    expect(readyRes.ok).toBe(true);
    expect(readyRes.notified).toBe(true);
    expect(readyRes.followupStarted).toBe(true);

    const detail = sessionService.getSessionDetail(session.id)!;
    const readyMsg = detail.messages.find((m) => {
      const meta = (m.metaJson || {}) as Record<string, unknown>;
      return m.role === 'system' && meta.parseEvent === 'ready' && meta.parseJobId === jobId;
    });
    expect(readyMsg).toBeTruthy();
    expect(readyMsg!.content).not.toContain('job_');
    expect(readyMsg!.content).not.toContain('ses_');
    expect(readyMsg!.content).not.toContain('.session_space');
    const readyMeta = (readyMsg!.metaJson || {}) as Record<string, unknown>;
    expect(readyMeta.parseJobId).toBe(jobId);
    expect(readyMeta.parsedTitle).toBe('Feq1007/super-productivity');
    expect(String(readyMeta.parsedExcerpt)).toContain('开源待办与时间追踪工具');
    expect(readyMeta.resultDocumentPath).toBe(resultDocRel);
    expect(readyMeta.sourceLabel).toBe('https://github.com/Feq1007/super-productivity');

    const runs = runtimeRunService.listAgentRuns({ sessionId: session.id, limit: 20 });
    const followup = runs.find((r) => {
      const meta = (r.metaJson || {}) as Record<string, unknown>;
      return meta.kind === 'parse_followup' && meta.parseJobId === jobId;
    });
    expect(followup).toBeTruthy();
    expect(followup!.agentId).toBe('content_analyst_agent');
    expect(followup!.prompt).toContain('结合刚才的探讨，补充核实如下');
    expect(followup!.prompt).toContain('开源待办与时间追踪工具');
  });
});
