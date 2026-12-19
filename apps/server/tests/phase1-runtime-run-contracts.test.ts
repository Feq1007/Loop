import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  AgentRunDetailResponseSchema,
  AgentRunListResponseSchema,
  AgentRunResponseSchema,
  AgentRunStepResponseSchema,
  RuntimeOverviewResponseSchema,
  RuntimeRunControlResponseSchema,
  ValidationErrorSchema,
} from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv();
let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;
const internalHeaders = { 'x-internal-secret': 'test-internal-secret' };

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

describe('Phase 1 runtime run contracts', () => {
  it('validates run create/list/detail/overview and internal step/status/control', async () => {
    const created = await app!.inject({
      method: 'POST',
      url: '/api/v1/runtime/runs',
      payload: { prompt: 'contract runtime run', registerOnly: true },
    });
    expect(created.statusCode).toBe(200);
    const run = AgentRunResponseSchema.parse(created.json()).data;
    expect(run.status).toBe('running');

    const list = await app!.inject({ method: 'GET', url: '/api/v1/runtime/runs' });
    expect(list.statusCode).toBe(200);
    expect(AgentRunListResponseSchema.parse(list.json()).data.some((row) => row.id === run.id)).toBe(true);

    const detail = await app!.inject({ method: 'GET', url: `/api/v1/runtime/runs/${run.id}` });
    expect(detail.statusCode).toBe(200);
    expect(AgentRunDetailResponseSchema.parse(detail.json()).data.run.id).toBe(run.id);

    const overview = await app!.inject({ method: 'GET', url: '/api/v1/runtime/overview' });
    expect(overview.statusCode).toBe(200);
    expect(
      RuntimeOverviewResponseSchema.parse(overview.json()).data.recentRuns.some((row) => row.id === run.id)
    ).toBe(true);

    const step = await app!.inject({
      method: 'POST',
      url: `/api/v1/internal/runtime/runs/${run.id}/steps`,
      headers: internalHeaders,
      payload: { stepType: 'thought', summary: 'contract step' },
    });
    expect(step.statusCode).toBe(200);
    expect(AgentRunStepResponseSchema.parse(step.json()).data.stepNo).toBe(1);

    const status = await app!.inject({
      method: 'POST',
      url: `/api/v1/internal/runtime/runs/${run.id}/status`,
      headers: internalHeaders,
      payload: { status: 'completed', summary: 'contract complete' },
    });
    expect(status.statusCode).toBe(200);
    const completed = AgentRunResponseSchema.parse(status.json()).data;
    expect(completed.status).toBe('completed');
    expect(completed.finishedAt).toBeTruthy();

    const control = await app!.inject({
      method: 'GET',
      url: `/api/v1/internal/runtime/runs/${run.id}/control`,
      headers: internalHeaders,
    });
    expect(control.statusCode).toBe(200);
    expect(RuntimeRunControlResponseSchema.parse(control.json()).data.runId).toBe(run.id);

    const detailAfter = await app!.inject({ method: 'GET', url: `/api/v1/runtime/runs/${run.id}` });
    expect(AgentRunDetailResponseSchema.parse(detailAfter.json()).data.steps).toHaveLength(1);
  });

  it('rejects malformed run inputs with validation errors', async () => {
    const missingPrompt = await app!.inject({
      method: 'POST',
      url: '/api/v1/runtime/runs',
      payload: { prompt: '   ' },
    });
    expect(missingPrompt.statusCode).toBe(400);
    expect(ValidationErrorSchema.parse(missingPrompt.json()).error).toBe('VALIDATION_ERROR');

    const invalidSignal = await app!.inject({
      method: 'POST',
      url: '/api/v1/runtime/runs/run_missing/interrupt',
      payload: { signal: 'explode' },
    });
    expect(invalidSignal.statusCode).toBe(400);
    expect(ValidationErrorSchema.parse(invalidSignal.json()).error).toBe('VALIDATION_ERROR');
  });
});
