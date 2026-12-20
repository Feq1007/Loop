import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import {
  ConfirmIdeaResponseSchema,
  GoalDetailResponseSchema,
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
let workspaceService: typeof import('../src/domain/session-workspace-service.js') | undefined;

beforeAll(async () => {
  const { buildApp } = await import('../src/app.js');
  dbModule = await import('../src/db/index.js');
  schemaModule = await import('../src/db/schema.js');
  sessionService = await import('../src/domain/session-service.js');
  parseJobService = await import('../src/domain/parse-job-service.js');
  classifier = await import('../src/domain/chat-intent-classifier.js');
  workspaceService = await import('../src/domain/session-workspace-service.js');
  app = await buildApp({ logger: false });
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  dbModule?.sqlite.close();
  env.restore();
});

describe('Phase 3 GitHub repo download and goal materials materialization', () => {
  it('classifies repo download intent, negation, and follow-up parse_download_repo', async () => {
    expect(classifier!.isDownloadRepoRequest('帮我把这个仓库源码下载下来')).toBe(true);
    expect(classifier!.isDownloadRepoRequest('不用下载源码，只看简介')).toBe(false);

    const actionsWithout = parseJobService!.extractRequestedActions('看看这个仓库 https://github.com/Feq1007/Loop');
    expect(actionsWithout).not.toContain('download_repo');

    const actionsWith = parseJobService!.extractRequestedActions('顺便下载源码看看 https://github.com/Feq1007/Loop');
    expect(actionsWith).toContain('download_repo');

    const created = await app!.inject({
      method: 'POST',
      url: '/api/v1/sessions',
      payload: { title: '源码下载意图测试', agentProfile: 'idea_mentor_agent' },
    });
    const session = SessionResponseSchema.parse(created.json()).data;

    const firstJob = parseJobService!.createParseJobForSource({
      sessionId: session.id,
      workspaceKind: 'session_temp',
      workspacePath: `.session_space/${session.id}`,
      source: { type: 'url', url: 'https://github.com/Feq1007/Loop' },
      instruction: '看看这个仓库',
      requestedAction: ['download', 'analyze'],
      downloadRepo: false,
    }).job;
    expect(parseJobService!.parseJobSummary(firstJob).isGithubRepo).toBe(true);
    expect(parseJobService!.parseJobSummary(firstJob).downloadRepo).toBe(false);

    dbModule!.db
      .update(schemaModule!.jobs)
      .set({ status: 'completed', progress: 100 })
      .where(eq(schemaModule!.jobs.id, firstJob.id))
      .run();

    const turn = await sessionService!.handleUserChatTurn({
      sessionId: session.id,
      content: '把源码压缩包下载下来',
    });
    const parsed = SessionChatResultSchema.parse(turn);
    expect(parsed.mode).toBe('parse_task');
    expect(parsed.intent?.intent).toBe('parse_download_repo');
    expect(parsed.parseJobs?.[0]?.downloadRepo).toBe(true);
    expect(parsed.parseJobs?.[0]?.id).not.toBe(firstJob.id);
  });

  it('supports triggering repo archive download via POST /api/v1/parse-jobs/:id/retry', async () => {
    const created = await app!.inject({
      method: 'POST',
      url: '/api/v1/sessions',
      payload: { title: '任务列表下载源码按钮测试', agentProfile: 'idea_mentor_agent' },
    });
    const session = SessionResponseSchema.parse(created.json()).data;

    const job = parseJobService!.createParseJobForSource({
      sessionId: session.id,
      workspaceKind: 'session_temp',
      workspacePath: `.session_space/${session.id}`,
      source: { type: 'url', url: 'https://github.com/Feq1007/Loop' },
      instruction: '看看仓库',
      requestedAction: ['download', 'analyze'],
      downloadRepo: false,
    }).job;

    const retryRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/parse-jobs/${job.id}/retry`,
      payload: { downloadRepo: true },
    });
    expect(retryRes.statusCode).toBe(200);
    const data = ParseJobCreateResponseSchema.parse(retryRes.json()).data;
    expect(data.summary.downloadRepo).toBe(true);
    expect(data.summary.isGithubRepo).toBe(true);
    expect(data.job.id).not.toBe(job.id);
  });

  it('materializes downloaded repo zip from session temp space into Goal materials on confirm-idea', async () => {
    const created = await app!.inject({
      method: 'POST',
      url: '/api/v1/sessions',
      payload: { title: '源码归入目标资料测试', agentProfile: 'idea_mentor_agent' },
    });
    const session = SessionResponseSchema.parse(created.json()).data;

    const wsPath = workspaceService!.ensureSessionSpace(session.id);
    const job = parseJobService!.createParseJobForSource({
      sessionId: session.id,
      workspaceKind: 'session_temp',
      workspacePath: wsPath,
      source: { type: 'url', url: 'https://github.com/Feq1007/Loop' },
      instruction: '下载源码并分析',
      requestedAction: ['download', 'download_repo', 'analyze'],
      downloadRepo: true,
    }).job;

    const jobDirAbs = workspaceService!.resolveVaultRel(`${wsPath}/parse/${job.id}`);
    const sourceDirAbs = path.join(jobDirAbs, 'source');
    fs.mkdirSync(sourceDirAbs, { recursive: true });
    fs.writeFileSync(path.join(sourceDirAbs, 'Feq1007-Loop-main.zip'), Buffer.from('PK\x03\x04fakezip'));
    fs.writeFileSync(path.join(jobDirAbs, 'result.md'), '# Feq1007/Loop\n\nParsed.', 'utf-8');

    dbModule!.db
      .update(schemaModule!.jobs)
      .set({
        status: 'completed',
        progress: 100,
        resultJson: {
          workspaceKind: 'session_temp',
          workspacePath: wsPath,
          parsedDocumentPath: `${wsPath}/parse/${job.id}/result.md`,
          repoArchivePath: `${wsPath}/parse/${job.id}/source/Feq1007-Loop-main.zip`,
          repoArchiveBytes: 11,
          repoArchiveFileCount: 1,
        },
      })
      .where(eq(schemaModule!.jobs.id, job.id))
      .run();

    const confirmRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/sessions/${session.id}/confirm-idea`,
      payload: {
        title: '研究 Loop 源码架构',
        goalNote: '把源码包归入新建目标的资料',
        createGoal: true,
      },
    });
    expect(confirmRes.statusCode).toBe(200);
    const confirmed = ConfirmIdeaResponseSchema.parse(confirmRes.json()).data;
    expect(confirmed.goalId).toBeTruthy();

    const goalRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/goals/${confirmed.goalId}`,
    });
    expect(goalRes.statusCode).toBe(200);
    const detail = GoalDetailResponseSchema.parse(goalRes.json()).data;
    const archiveMaterial = detail.materials.find((m) => m.artifactType === 'repo_archive');
    expect(archiveMaterial).toBeDefined();
    expect(archiveMaterial?.title).toContain('Feq1007-Loop-main.zip');
    expect(archiveMaterial?.vaultPath).toContain(confirmed.task.vaultPath);
    expect(fs.existsSync(workspaceService!.resolveVaultRel(archiveMaterial!.vaultPath))).toBe(true);
  });
});
