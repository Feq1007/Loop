import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import {
  DeleteParseJobResponseSchema,
  ParseJobCreateResponseSchema,
  SessionChatResultSchema,
  SessionResponseSchema,
} from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv();
let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;
let schemaModule: typeof import('../src/db/schema.js') | undefined;
let sessionService: typeof import('../src/domain/session-service.js') | undefined;
let parseJobService: typeof import('../src/domain/parse-job-service.js') | undefined;
let classifier: typeof import('../src/domain/chat-intent-classifier.js') | undefined;

beforeAll(async () => {
  const { buildApp } = await import('../src/app.js');
  dbModule = await import('../src/db/index.js');
  schemaModule = await import('../src/db/schema.js');
  sessionService = await import('../src/domain/session-service.js');
  parseJobService = await import('../src/domain/parse-job-service.js');
  classifier = await import('../src/domain/chat-intent-classifier.js');
  app = await buildApp({ logger: false });
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  dbModule?.sqlite.close();
  env.restore();
});

describe('Phase 3 parse retry and deletion', () => {
  it('classifies retry chat messages as parse_retry and creates a new queued parse job', async () => {
    const intent = classifier!.classifyChatTurnIntent({
      content: '重试一下，我设置成public了',
      sources: [],
      existingParseJobsCount: 1,
      requestedAction: [],
    });
    expect(intent.tier).toBe('rule_regex');
    expect(intent.intent).toBe('parse_retry');
    expect(intent.needsBackgroundParse).toBe(true);
    expect(intent.needsImmediateExplore).toBe(false);

    expect(classifier!.isRetryParseRequest('解析好了吗')).toBe(false);

    const created = await app!.inject({
      method: 'POST',
      url: '/api/v1/sessions',
      payload: { title: 'GitHub 重试测试', agentProfile: 'idea_mentor_agent' },
    });
    expect(created.statusCode).toBe(200);
    const session = SessionResponseSchema.parse(created.json()).data;

    const failedJob = parseJobService!.createParseJobForSource({
      sessionId: session.id,
      workspaceKind: 'session_temp',
      workspacePath: `.session_space/${session.id}`,
      source: { type: 'url', url: 'https://github.com/Feq1007/Loop' },
      instruction: '看看这个仓库',
      requestedAction: ['download', 'analyze'],
    }).job;

    dbModule!.db
      .update(schemaModule!.jobs)
      .set({
        status: 'failed',
        progress: 100,
        errorMessage: 'REPO_NOT_FOUND_OR_PRIVATE',
      })
      .where(eq(schemaModule!.jobs.id, failedJob.id))
      .run();

    const turn = await sessionService!.handleUserChatTurn({
      sessionId: session.id,
      content: '重试一下，我设置成public了',
    });
    const parsed = SessionChatResultSchema.parse(turn);
    expect(parsed.mode).toBe('parse_task');
    expect(parsed.intent?.intent).toBe('parse_retry');
    expect(parsed.parseJobs?.length).toBe(1);
    expect(parsed.parseJobs![0].id).not.toBe(failedJob.id);
    expect(parsed.parseJobs![0].status).toBe('queued');
    expect(parsed.parseJobs![0].sourceLabel).toBe('https://github.com/Feq1007/Loop');
    expect(parsed.reused).toEqual([false]);
    expect(parsed.assistantMessage?.content).not.toContain('job_');
    expect(parsed.assistantMessage?.content).not.toContain('ses_');
    expect(parsed.assistantMessage?.content).not.toContain('.session_space');

    const detail = sessionService!.getSessionDetail(session.id)!;
    const retrySysMsg = detail.messages.find((m) => {
      const meta = (m.metaJson || {}) as Record<string, unknown>;
      return m.role === 'system' && meta.parseEvent === 'started';
    });
    expect(retrySysMsg).toBeTruthy();
    expect(retrySysMsg!.content).not.toContain('job_');
    expect(retrySysMsg!.content).not.toContain('ses_');
    expect(retrySysMsg!.content).not.toContain('.session_space');
  });

  it('retries a parse job via POST /api/v1/parse-jobs/:id/retry and returns 404 for unknown id', async () => {
    const missing = await app!.inject({
      method: 'POST',
      url: '/api/v1/parse-jobs/job_missing_retry/retry',
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toMatchObject({ error: 'PARSE_JOB_NOT_FOUND' });

    const created = await app!.inject({
      method: 'POST',
      url: '/api/v1/sessions',
      payload: { title: 'API 重试测试' },
    });
    const session = SessionResponseSchema.parse(created.json()).data;

    const job = parseJobService!.createParseJobForSource({
      sessionId: session.id,
      workspaceKind: 'session_temp',
      workspacePath: `.session_space/${session.id}`,
      source: { type: 'url', url: 'https://github.com/Feq1007/Loop' },
      instruction: '分析仓库',
      requestedAction: ['download', 'analyze'],
    }).job;

    dbModule!.db
      .update(schemaModule!.jobs)
      .set({ status: 'completed', progress: 100 })
      .where(eq(schemaModule!.jobs.id, job.id))
      .run();

    const retryRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/parse-jobs/${job.id}/retry`,
    });
    expect(retryRes.statusCode).toBe(200);
    const data = ParseJobCreateResponseSchema.parse(retryRes.json()).data;
    expect(data.reused).toBe(false);
    expect(data.job.id).not.toBe(job.id);
    expect(data.job.status).toBe('queued');
    expect(data.summary.sourceLabel).toBe('https://github.com/Feq1007/Loop');
  });

  it('deletes a parse job and its parse directory while preserving sibling workspace files', async () => {
    const missing = await app!.inject({
      method: 'DELETE',
      url: '/api/v1/parse-jobs/job_missing_delete',
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toMatchObject({ error: 'PARSE_JOB_NOT_FOUND' });

    const created = await app!.inject({
      method: 'POST',
      url: '/api/v1/sessions',
      payload: { title: '删除任务及文件测试' },
    });
    const session = SessionResponseSchema.parse(created.json()).data;
    const workspaceRel = `.session_space/${session.id}`;

    const targetJob = parseJobService!.createParseJobForSource({
      sessionId: session.id,
      workspaceKind: 'session_temp',
      workspacePath: workspaceRel,
      source: { type: 'url', url: 'https://github.com/Feq1007/Loop' },
      instruction: '删除测试',
      requestedAction: ['download', 'analyze'],
    }).job;

    const siblingJob = parseJobService!.createParseJobForSource({
      sessionId: session.id,
      workspaceKind: 'session_temp',
      workspacePath: workspaceRel,
      source: { type: 'url', url: 'https://example.com/keep' },
      instruction: '保留测试',
      requestedAction: ['download', 'analyze'],
    }).job;

    const targetDir = path.join(env.vaultRoot, workspaceRel, 'parse', targetJob.id);
    const targetSourceDir = path.join(targetDir, 'source');
    const siblingDir = path.join(env.vaultRoot, workspaceRel, 'parse', siblingJob.id);
    const attachmentsDir = path.join(env.vaultRoot, workspaceRel, 'attachments');

    fs.mkdirSync(targetSourceDir, { recursive: true });
    fs.mkdirSync(siblingDir, { recursive: true });
    fs.mkdirSync(attachmentsDir, { recursive: true });

    fs.writeFileSync(path.join(targetSourceDir, 'github_repo.json'), '{}', 'utf-8');
    fs.writeFileSync(path.join(targetDir, 'result.md'), '# test', 'utf-8');
    fs.writeFileSync(path.join(targetDir, 'result.json'), '{}', 'utf-8');
    const siblingFile = path.join(siblingDir, 'result.md');
    const attachmentFile = path.join(attachmentsDir, 'keep.txt');
    fs.writeFileSync(siblingFile, '# keep', 'utf-8');
    fs.writeFileSync(attachmentFile, 'keep me', 'utf-8');

    const delRes = await app!.inject({
      method: 'DELETE',
      url: `/api/v1/parse-jobs/${targetJob.id}`,
    });
    expect(delRes.statusCode).toBe(200);
    const data = DeleteParseJobResponseSchema.parse(delRes.json()).data;
    expect(data).toEqual({
      deleted: true,
      jobId: targetJob.id,
      deletedFilesCount: 3,
      sessionId: session.id,
    });

    expect(parseJobService!.getParseJob(targetJob.id)).toBeNull();
    expect(fs.existsSync(targetDir)).toBe(false);
    expect(fs.existsSync(siblingFile)).toBe(true);
    expect(fs.existsSync(attachmentFile)).toBe(true);
  });
});
