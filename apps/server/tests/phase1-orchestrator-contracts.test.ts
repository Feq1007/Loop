import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  CancelRunResponseSchema,
  ExecutorListResponseSchema,
  OrchestratorEventsResponseSchema,
  OrchestratorRunTreeResponseSchema,
  ReconcileSweepResponseSchema,
  TokenVerifyResponseSchema,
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

describe('Phase 1 orchestrator contracts', () => {
  it('validates executors, run tree/events, token verification, sweep and cancel', async () => {
    const executors = await app!.inject({ method: 'GET', url: '/api/v1/orchestrator/executors' });
    expect(executors.statusCode).toBe(200);
    expect(ExecutorListResponseSchema.parse(executors.json()).data.length).toBeGreaterThanOrEqual(1);

    const runRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/runtime/runs',
      payload: { prompt: 'orchestrator contract run', registerOnly: true },
    });
    const runId = runRes.json().data.id;

    const tree = await app!.inject({ method: 'GET', url: `/api/v1/orchestrator/runs/${runId}` });
    expect(tree.statusCode).toBe(200);
    expect(OrchestratorRunTreeResponseSchema.parse(tree.json()).data.run.id).toBe(runId);

    const events = await app!.inject({
      method: 'GET',
      url: `/api/v1/orchestrator/runs/${runId}/events`,
    });
    expect(events.statusCode).toBe(200);
    expect(OrchestratorEventsResponseSchema.parse(events.json()).nextCursor).toBeGreaterThanOrEqual(0);

    const verified = await app!.inject({
      method: 'POST',
      url: '/api/v1/orchestrator/tokens/verify',
      payload: { token: 'malformed-token', requiredTool: 'workbench.tasks.list' },
    });
    expect(verified.statusCode).toBe(200);
    const verifyBody = TokenVerifyResponseSchema.parse(verified.json()).data;
    expect(verifyBody.valid).toBe(false);
    expect(verifyBody.reason).toBe('MALFORMED_TOKEN');

    const sweep = await app!.inject({
      method: 'POST',
      url: '/api/v1/orchestrator/reconcile/sweep',
      payload: {},
    });
    expect(sweep.statusCode).toBe(200);
    expect(ReconcileSweepResponseSchema.parse(sweep.json()).data.sweptAt).toBeTruthy();

    const cancel = await app!.inject({
      method: 'POST',
      url: `/api/v1/orchestrator/runs/${runId}/cancel`,
      payload: { reason: 'contract cancel' },
    });
    expect(cancel.statusCode).toBe(200);
    const cancelBody = CancelRunResponseSchema.parse(cancel.json()).data;
    expect(cancelBody.ok).toBe(true);
    expect(cancelBody.cancelledRunIds).toContain(runId);
  });

  it('rejects malformed orchestrator inputs with validation errors', async () => {
    const start = await app!.inject({
      method: 'POST',
      url: '/api/v1/orchestrator/runs',
      payload: {},
    });
    expect(start.statusCode).toBe(400);
    expect(ValidationErrorSchema.parse(start.json()).error).toBe('VALIDATION_ERROR');

    const steer = await app!.inject({
      method: 'POST',
      url: '/api/v1/orchestrator/runs/run_missing/steer',
      payload: { message: '   ' },
    });
    expect(steer.statusCode).toBe(400);
    expect(ValidationErrorSchema.parse(steer.json()).error).toBe('VALIDATION_ERROR');
  });
});
