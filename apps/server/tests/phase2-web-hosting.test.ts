import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { CoreHealthResponseSchema } from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv();
let app: FastifyInstance | null = null;
let configModule: typeof import('../src/config.js') | undefined;
let dbModule: typeof import('../src/db/index.js') | undefined;

beforeAll(async () => {
  const { buildApp } = await import('../src/app.js');
  configModule = await import('../src/config.js');
  dbModule = await import('../src/db/index.js');
  app = await buildApp({ logger: false });
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  dbModule?.sqlite.close();
  env.restore();
});

describe('Phase 2 same-origin React hosting', () => {
  it('serves the built React shell, hashed assets and SPA fallback from one origin', async () => {
    const root = await app!.inject({ method: 'GET', url: '/' });
    expect(root.statusCode).toBe(200);
    expect(root.headers['content-type']).toContain('text/html');
    expect(root.body).toContain('id="root"');
    expect(root.headers['cache-control']).toBe('no-store');

    const asset = await app!.inject({ method: 'GET', url: '/assets/index-test.js' });
    expect(asset.statusCode).toBe(200);
    expect(asset.headers['content-type']).toContain('application/javascript');
    expect(asset.headers['cache-control']).toContain('immutable');
    expect(asset.body).toContain('console.log');

    const spaRoute = await app!.inject({ method: 'GET', url: '/hub/today' });
    expect(spaRoute.statusCode).toBe(200);
    expect(spaRoute.body).toContain('id="root"');

    const missingApi = await app!.inject({ method: 'GET', url: '/api/v1/not-a-route' });
    expect(missingApi.statusCode).toBe(404);
    expect(missingApi.json()).toEqual({ error: 'ROUTE_NOT_FOUND', path: '/api/v1/not-a-route' });

    const health = await app!.inject({ method: 'GET', url: '/api/v1/health' });
    expect(health.statusCode).toBe(200);
    expect(CoreHealthResponseSchema.parse(health.json()).webUiMode).toBe('react-spa');
  });

  it('allows the Core own origin for module script requests but still rejects unknown origins', async () => {
    const own = await app!.inject({
      method: 'GET',
      url: '/',
      headers: { origin: 'http://127.0.0.1:3891' },
    });
    expect(own.statusCode).toBe(200);
    expect(own.headers['access-control-allow-origin']).toBe('http://127.0.0.1:3891');

    const unknown = await app!.inject({
      method: 'GET',
      url: '/',
      headers: { origin: 'http://evil.example' },
    });
    expect(unknown.statusCode).toBe(403);
    expect(unknown.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('returns an explicit WEB_UI_NOT_BUILT error instead of a legacy fallback', async () => {
    const original = configModule!.config.webDistDir;
    configModule!.config.webDistDir = path.join(env.rootDir, 'missing-web-dist');
    try {
      const root = await app!.inject({ method: 'GET', url: '/' });
      expect(root.statusCode).toBe(503);
      expect(root.json()).toEqual({ error: 'WEB_UI_NOT_BUILT' });

      const health = await app!.inject({ method: 'GET', url: '/api/v1/health' });
      expect(health.statusCode).toBe(200);
      expect(CoreHealthResponseSchema.parse(health.json()).webUiMode).toBe('not-built');
    } finally {
      configModule!.config.webDistDir = original;
    }
  });
});
