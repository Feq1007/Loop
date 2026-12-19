import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  AcceptanceEvidenceResponseSchema,
  ArtifactResponseSchema,
  PromoteIdeaTaskResponseSchema,
  TaskResponseSchema,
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

describe('Phase 1 shared task contracts', () => {
  it('rejects invalid task input with a standardized validation error', async () => {
    const res = await app!.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      payload: { categoryDir: '05_开发计划' },
    });
    expect(res.statusCode).toBe(400);
    const body = ValidationErrorSchema.parse(res.json());
    expect(body.error).toBe('VALIDATION_ERROR');
    expect(body.details.some((issue) => issue.path === 'title')).toBe(true);
  });

  it('validates create and update task responses against shared schemas', async () => {
    const create = await app!.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      payload: {
        categoryDir: '05_开发计划',
        title: 'contract task',
        closureType: 'file',
        priority: 2,
      },
    });
    expect(create.statusCode).toBe(200);
    const created = TaskResponseSchema.parse(create.json());
    expect(created.data.closureType).toBe('file');

    const update = await app!.inject({
      method: 'PATCH',
      url: `/api/v1/tasks/${created.data.id}`,
      payload: { closureType: 'link', progress: 'halfway' },
    });
    expect(update.statusCode).toBe(200);
    const updated = TaskResponseSchema.parse(update.json());
    expect(updated.data.closureType).toBe('link');
    expect(updated.data.progress).toBe('halfway');

    const invalid = await app!.inject({
      method: 'PATCH',
      url: `/api/v1/tasks/${created.data.id}`,
      payload: { status: 'invalid-status' },
    });
    expect(invalid.statusCode).toBe(400);
    expect(ValidationErrorSchema.parse(invalid.json()).error).toBe('VALIDATION_ERROR');
  });

  it('validates idea promotion and closure responses', async () => {
    const idea = await app!.inject({
      method: 'POST',
      url: '/api/v1/tasks/idea',
      payload: { title: 'contract idea', closureType: 'note' },
    });
    expect(idea.statusCode).toBe(200);
    const ideaBody = TaskResponseSchema.parse(idea.json());

    const promoted = await app!.inject({
      method: 'POST',
      url: `/api/v1/tasks/${ideaBody.data.id}/promote`,
      payload: { targetCategoryDir: '05_开发计划' },
    });
    expect(promoted.statusCode).toBe(200);
    const promotedBody = PromoteIdeaTaskResponseSchema.parse(promoted.json());
    expect(promotedBody.data.promotedTask.closureType).toBe('note');

    const closure = await app!.inject({
      method: 'POST',
      url: `/api/v1/tasks/${promotedBody.data.promotedTask.id}/closure`,
      payload: { closureSummary: 'contract closure complete', autoAcceptPendingCriteria: true },
    });
    expect(closure.statusCode).toBe(200);
    const closed = TaskResponseSchema.parse(closure.json());
    expect(closed.data.status).toBe('done');
    expect(closed.data.closureStatus).toBe('verified');
  });

  it('validates evidence and markdown artifact responses', async () => {
    const task = await app!.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      payload: { categoryDir: '09_其他', title: 'contract evidence task' },
    });
    const taskBody = TaskResponseSchema.parse(task.json());

    const evidence = await app!.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskBody.data.id}/evidence`,
      payload: { evidenceType: 'user_note', summary: 'evidence from contract test' },
    });
    expect(evidence.statusCode).toBe(200);
    const evidenceBody = AcceptanceEvidenceResponseSchema.parse(evidence.json());
    expect(evidenceBody.data.source).toBe('user');

    const artifact = await app!.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskBody.data.id}/artifacts/markdown`,
      payload: {
        relFileName: 'contract-note.md',
        title: 'Contract Note',
        content: '# Contract test artifact',
      },
    });
    expect(artifact.statusCode).toBe(200);
    const artifactBody = ArtifactResponseSchema.parse(artifact.json());
    expect(artifactBody.data.taskId).toBe(taskBody.data.id);
  });
});
