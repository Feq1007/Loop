import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  ConfirmIdeaResponseSchema,
  JobListResponseSchema,
  JobResponseSchema,
  ParseJobCreateResponseSchema,
  ParseJobDetailResponseSchema,
  ParseJobListResponseSchema,
  SessionAttachmentResponseSchema,
  SessionDetailResponseSchema,
  SessionHistoryListResponseSchema,
  SessionListResponseSchema,
  SessionPromoteResponseSchema,
  SessionResponseSchema,
  SessionSpaceResponseSchema,
  ValidationErrorSchema,
} from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv();
let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;

beforeAll(async () => {
  const { buildApp } = await import('../src/app.js');
  dbModule = await import('../src/db/index.js');
  app = await buildApp({ logger: false });
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  dbModule?.sqlite.close();
  env.restore();
});

describe('Phase 1 session and parse job contracts', () => {
  it('runs session, attachment, parse job, confirm-idea and promote with shared schemas', async () => {
    const created = await app!.inject({
      method: 'POST',
      url: '/api/v1/sessions',
      payload: { agentProfile: 'contract_test_agent' },
    });
    expect(created.statusCode).toBe(200);
    const session = SessionResponseSchema.parse(created.json()).data;

    const attachment = await app!.inject({
      method: 'POST',
      url: `/api/v1/sessions/${session.id}/attachments`,
      payload: {
        fileName: 'contract-note.txt',
        mimeType: 'text/plain',
        base64Data: Buffer.from('contract note content').toString('base64'),
      },
    });
    expect(attachment.statusCode).toBe(200);
    const attachmentBody = SessionAttachmentResponseSchema.parse(attachment.json()).data;

    const space = await app!.inject({ method: 'GET', url: `/api/v1/sessions/${session.id}/space` });
    expect(space.statusCode).toBe(200);
    expect(SessionSpaceResponseSchema.parse(space.json()).data.files.length).toBeGreaterThan(0);

    const parseJob = await app!.inject({
      method: 'POST',
      url: '/api/v1/parse-jobs',
      payload: {
        sessionId: session.id,
        source: {
          type: 'attachment',
          vaultPath: attachmentBody.vaultPath,
          fileName: 'contract-note.txt',
          mimeType: 'text/plain',
        },
        instruction: 'analyze contract attachment',
      },
    });
    expect(parseJob.statusCode).toBe(200);
    const parseBody = ParseJobCreateResponseSchema.parse(parseJob.json()).data;
    expect(parseBody.job.status).toBe('queued');
    expect(parseBody.workspace.workspaceKind).toBe('session_temp');

    const parseList = await app!.inject({
      method: 'GET',
      url: `/api/v1/parse-jobs?sessionId=${session.id}`,
    });
    expect(parseList.statusCode).toBe(200);
    expect(ParseJobListResponseSchema.parse(parseList.json()).data.some((j) => j.id === parseBody.job.id)).toBe(true);

    const parseDetail = await app!.inject({
      method: 'GET',
      url: `/api/v1/parse-jobs/${parseBody.job.id}`,
    });
    expect(parseDetail.statusCode).toBe(200);
    expect(ParseJobDetailResponseSchema.parse(parseDetail.json()).data.summary.id).toBe(parseBody.job.id);

    const jobs = await app!.inject({ method: 'GET', url: `/api/v1/jobs?sessionId=${session.id}` });
    expect(jobs.statusCode).toBe(200);
    expect(JobListResponseSchema.parse(jobs.json()).data.some((j) => j.id === parseBody.job.id)).toBe(true);

    const job = await app!.inject({ method: 'GET', url: `/api/v1/jobs/${parseBody.job.id}` });
    expect(job.statusCode).toBe(200);
    expect(JobResponseSchema.parse(job.json()).data.id).toBe(parseBody.job.id);

    const sessions = await app!.inject({ method: 'GET', url: '/api/v1/sessions' });
    expect(sessions.statusCode).toBe(200);
    expect(SessionListResponseSchema.parse(sessions.json()).data.some((s) => s.id === session.id)).toBe(true);

    const history = await app!.inject({ method: 'GET', url: '/api/v1/sessions/history' });
    expect(history.statusCode).toBe(200);
    expect(SessionHistoryListResponseSchema.parse(history.json()).data.some((s) => s.id === session.id)).toBe(true);

    const detail = await app!.inject({ method: 'GET', url: `/api/v1/sessions/${session.id}` });
    expect(detail.statusCode).toBe(200);
    expect(SessionDetailResponseSchema.parse(detail.json()).data.parseJobs.length).toBe(1);

    dbModule!.sqlite
      .prepare("UPDATE jobs SET status = 'completed', updated_at = ? WHERE id = ?")
      .run(new Date().toISOString(), parseBody.job.id);

    const confirmed = await app!.inject({
      method: 'POST',
      url: `/api/v1/sessions/${session.id}/confirm-idea`,
      payload: { title: 'session contract idea', goalNote: 'confirmed from session' },
    });
    expect(confirmed.statusCode).toBe(200);
    const confirmedBody = ConfirmIdeaResponseSchema.parse(confirmed.json()).data;
    expect(confirmedBody.task.title).toBe('session contract idea');
    expect(confirmedBody.alreadyMaterialized).toBe(false);

    const promoted = await app!.inject({
      method: 'POST',
      url: `/api/v1/sessions/${session.id}/promote`,
      payload: { targetCategoryDir: '05_开发计划' },
    });
    expect(promoted.statusCode).toBe(200);
    const promotedBody = SessionPromoteResponseSchema.parse(promoted.json()).data;
    expect(promotedBody.promotedTask.categoryDir).toBe('05_开发计划');
  });

  it('rejects invalid session attachment and parse job inputs', async () => {
    const session = await app!.inject({
      method: 'POST',
      url: '/api/v1/sessions',
      payload: {},
    });
    const sessionId = SessionResponseSchema.parse(session.json()).data.id;

    const missingBase64 = await app!.inject({
      method: 'POST',
      url: `/api/v1/sessions/${sessionId}/attachments`,
      payload: { fileName: 'missing.txt' },
    });
    expect(missingBase64.statusCode).toBe(400);
    expect(ValidationErrorSchema.parse(missingBase64.json()).error).toBe('VALIDATION_ERROR');

    const missingSource = await app!.inject({
      method: 'POST',
      url: '/api/v1/parse-jobs',
      payload: { sessionId },
    });
    expect(missingSource.statusCode).toBe(400);
    expect(ValidationErrorSchema.parse(missingSource.json()).error).toBe('VALIDATION_ERROR');
  });
});
