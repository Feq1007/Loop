import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  DeleteMemoryResponseSchema,
  MemoryListResponseSchema,
  MemoryResponseSchema,
  ProposeCandidateMemoryResponseSchema,
  ReviewGenerateResponseSchema,
  ReviewMetricsResponseSchema,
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

describe('Phase 1 memory and review contracts', () => {
  it('validates memory candidate, confirm, list, correction and delete responses', async () => {
    const invalid = await app!.inject({
      method: 'POST',
      url: '/api/v1/memories/candidates',
      payload: { scope: 'global' },
    });
    expect(invalid.statusCode).toBe(400);
    expect(ValidationErrorSchema.parse(invalid.json()).error).toBe('VALIDATION_ERROR');

    const proposed = await app!.inject({
      method: 'POST',
      url: '/api/v1/memories/candidates',
      payload: {
        scope: 'global',
        type: 'procedural',
        content: 'contract memory candidate',
        sourceType: 'contract_test',
        confidence: 0.8,
      },
    });
    expect(proposed.statusCode).toBe(200);
    const candidate = ProposeCandidateMemoryResponseSchema.parse(proposed.json()).data;
    expect(candidate.deduplicated).toBe(false);

    const confirmed = await app!.inject({
      method: 'POST',
      url: `/api/v1/memories/${candidate.memory.id}/confirm`,
      payload: { action: 'confirm' },
    });
    expect(confirmed.statusCode).toBe(200);
    expect(MemoryResponseSchema.parse(confirmed.json()).data.confirmationStatus).toBe('user_confirmed');

    const list = await app!.inject({ method: 'GET', url: '/api/v1/memories?confirmedOnly=false' });
    expect(list.statusCode).toBe(200);
    expect(MemoryListResponseSchema.parse(list.json()).data.some((m) => m.id === candidate.memory.id)).toBe(true);

    const ftsSearch = await app!.inject({
      method: 'GET',
      url: '/api/v1/memories?confirmedOnly=true&query=contract',
    });
    expect(ftsSearch.statusCode).toBe(200);
    expect(
      MemoryListResponseSchema.parse(ftsSearch.json()).data.some((m) => m.id === candidate.memory.id)
    ).toBe(true);

    const corrected = await app!.inject({
      method: 'POST',
      url: `/api/v1/memories/${candidate.memory.id}/correct`,
      payload: { newContent: 'contract memory corrected' },
    });
    expect(corrected.statusCode).toBe(200);
    const correctedBody = MemoryResponseSchema.parse(corrected.json()).data;
    expect(correctedBody.supersedesMemoryId).toBe(candidate.memory.id);

    const removed = await app!.inject({
      method: 'DELETE',
      url: `/api/v1/memories/${correctedBody.id}`,
    });
    expect(removed.statusCode).toBe(200);
    expect(DeleteMemoryResponseSchema.parse(removed.json()).data).toEqual({
      deleted: true,
      memoryId: correctedBody.id,
    });
  });

  it('removes rejected memories from FTS and search results', async () => {
    const proposed = await app!.inject({
      method: 'POST',
      url: '/api/v1/memories/candidates',
      payload: {
        scope: 'global',
        type: 'procedural',
        content: 'rejected leak candidate unique term zygote',
        sourceType: 'contract_test',
        confidence: 0.7,
      },
    });
    expect(proposed.statusCode).toBe(200);
    const candidate = ProposeCandidateMemoryResponseSchema.parse(proposed.json()).data;

    const rejected = await app!.inject({
      method: 'POST',
      url: `/api/v1/memories/${candidate.memory.id}/confirm`,
      payload: { action: 'reject' },
    });
    expect(rejected.statusCode).toBe(200);
    expect(MemoryResponseSchema.parse(rejected.json()).data.confirmationStatus).toBe('rejected');

    const ftsRow = dbModule!.sqlite
      .prepare('SELECT COUNT(*) AS c FROM memories_fts WHERE memory_id = ?')
      .get(candidate.memory.id) as { c: number };
    expect(ftsRow.c).toBe(0);

    const search = await app!.inject({
      method: 'GET',
      url: '/api/v1/memories?confirmedOnly=false&query=zygote',
    });
    expect(search.statusCode).toBe(200);
    expect(
      MemoryListResponseSchema.parse(search.json()).data.some(
        (memory) => memory.id === candidate.memory.id
      )
    ).toBe(false);
  });

  it('validates deterministic review metrics and generation responses', async () => {
    const created = await app!.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      payload: { categoryDir: '05_开发计划', title: 'contract review task' },
    });
    const task = TaskResponseSchema.parse(created.json()).data;
    const closed = await app!.inject({
      method: 'POST',
      url: `/api/v1/tasks/${task.id}/closure`,
      payload: { closureSummary: 'contract review complete', autoAcceptPendingCriteria: true },
    });
    expect(closed.statusCode).toBe(200);

    const generated = await app!.inject({
      method: 'POST',
      url: '/api/v1/review/generate',
      payload: {},
    });
    expect(generated.statusCode).toBe(200);
    const first = ReviewGenerateResponseSchema.parse(generated.json()).data;
    expect(first.metrics.summary.completedCount).toBeGreaterThanOrEqual(1);
    expect(first.narrative).toContain('完成率');
    expect(first.proposedMemory.memory.sourceType).toBe('action_review');

    const second = await app!.inject({
      method: 'POST',
      url: '/api/v1/review/generate',
      payload: {},
    });
    expect(second.statusCode).toBe(200);
    expect(ReviewGenerateResponseSchema.parse(second.json()).data.proposedMemory.deduplicated).toBe(true);

    const metrics = await app!.inject({ method: 'GET', url: '/api/v1/review/metrics' });
    expect(metrics.statusCode).toBe(200);
    expect(ReviewMetricsResponseSchema.parse(metrics.json()).data.generatedAt).toBeTruthy();
  });
});
