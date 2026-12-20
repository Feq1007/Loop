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
  it('no longer exposes legacy loop/fast-lane endpoints but keeps core routes', async () => {
    for (const url of ['/api/v1/workflows', '/api/v1/growth/dimensions']) {
      const res = await app!.inject({ method: 'GET', url });
      expect(res.statusCode).toBe(404);
    }
    const legacyGets = ['/api/v1/loop/bootstrap', '/api/v1/explore/suggestions'];
    for (const url of legacyGets) {
      const res = await app!.inject({ method: 'GET', url });
      expect(res.statusCode).toBe(404);
    }
    const legacyPosts = [
      '/api/v1/flashes',
      '/api/v1/fast-lane/classify',
      '/api/v1/dev-sandbox/tsk_test/trigger-agent',
      '/api/v1/video-studio/tsk_test/breakdown',
    ];
    for (const url of legacyPosts) {
      const res = await app!.inject({ method: 'POST', url, payload: {} });
      expect(res.statusCode).toBe(404);
    }

    for (const url of ['/api/v1/time-entries', '/api/v1/proposals']) {
      const res = await app!.inject({ method: 'GET', url });
      expect(res.statusCode).toBe(200);
    }
    const authUsers = await app!.inject({ method: 'GET', url: '/api/v1/auth/users' });
    expect(authUsers.statusCode).toBe(404);
    const authLogin = await app!.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'legacy' },
    });
    expect(authLogin.statusCode).toBe(404);
    const review = await app!.inject({
      method: 'POST',
      url: '/api/v1/review/generate',
      payload: {},
    });
    expect(review.statusCode).toBe(200);
    expect(review.json().data.metrics).toBeTruthy();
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
