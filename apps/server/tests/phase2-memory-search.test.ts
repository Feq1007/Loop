import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { MemoryListResponseSchema } from '@workplatform/shared';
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

describe('Phase 2 memory search fallback', () => {
  it('finds CJK substrings that FTS5 unicode61 tokenization would miss', async () => {
    const created = await app!.inject({
      method: 'POST',
      url: '/api/v1/memories/candidates',
      payload: {
        scope: 'project',
        type: 'semantic',
        content: '视频发布前先核对字幕时间戳与封面文案',
        sourceType: 'user_explicit',
        confidence: 0.9,
      },
    });
    expect(created.statusCode).toBe(200);

    const searched = await app!.inject({ method: 'GET', url: '/api/v1/memories?query=%E8%A7%86%E9%A2%91' });
    expect(searched.statusCode).toBe(200);
    const memories = MemoryListResponseSchema.parse(searched.json()).data;
    expect(memories.some((memory) => memory.content.includes('视频发布前'))).toBe(true);
    expect(memories.some((memory) => memory.id === 'mem_seed_video_style')).toBe(true);
  });
});
