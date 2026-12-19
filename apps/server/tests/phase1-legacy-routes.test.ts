import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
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

describe('Phase 1 removed legacy routes', () => {
  it('no longer exposes workflow or growth endpoints but keeps proposals', async () => {
    for (const url of ['/api/v1/workflows', '/api/v1/growth/dimensions']) {
      const res = await app!.inject({ method: 'GET', url });
      expect(res.statusCode).toBe(404);
    }
    const proposals = await app!.inject({ method: 'GET', url: '/api/v1/proposals' });
    expect(proposals.statusCode).toBe(200);

    const delegate = await app!.inject({
      method: 'POST',
      url: '/api/v1/orchestrator/runs/run_test/delegate',
      payload: {},
    });
    expect(delegate.statusCode).toBe(404);
  });
});
