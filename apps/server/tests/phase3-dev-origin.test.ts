import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv('workplatform-origin-test-');
// 模拟仓库初始 .env 的旧值：只有 localhost:5173，没有 Vite 实际打印的 127.0.0.1:5173。
process.env.ALLOWED_ORIGINS = 'http://localhost:8766,http://localhost:5173';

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

describe('Phase 3 Vite dev origin allowlist', () => {
  it('allows http://127.0.0.1:5173 even when stale ALLOWED_ORIGINS lacks it', async () => {
    const res = await app!.inject({
      method: 'GET',
      url: '/api/v1/health',
      headers: { origin: 'http://127.0.0.1:5173' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('http://127.0.0.1:5173');
  });

  it('keeps localhost:5173 and the Core own origin explicitly allowed', async () => {
    for (const origin of ['http://localhost:5173', 'http://127.0.0.1:3891']) {
      const res = await app!.inject({
        method: 'GET',
        url: '/api/v1/health',
        headers: { origin },
      });
      expect(res.statusCode).toBe(200);
      expect(res.headers['access-control-allow-origin']).toBe(origin);
    }
  });

  it('still rejects an origin outside the explicit allowlist', async () => {
    const res = await app!.inject({
      method: 'GET',
      url: '/api/v1/health',
      headers: { origin: 'http://evil.example' },
    });
    expect(res.statusCode).toBe(403);
    expect((res.json() as { error: string }).error).toBe('ORIGIN_NOT_ALLOWED');
  });
});
