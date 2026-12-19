import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { GoalDetailResponseSchema } from '@workplatform/shared';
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

describe('Phase 3 goal in-place update', () => {
  it('updates title/description/window and bumps version', async () => {
    const created = await app!.inject({
      method: 'POST',
      url: '/api/v1/goals',
      payload: { title: '初始目标', description: '初始说明', targetDate: '2027-05-01' },
    });
    expect(created.statusCode).toBe(200);
    const goal = GoalDetailResponseSchema.parse(created.json()).data.goal;
    expect(goal.version).toBe(1);

    const patched = await app!.inject({
      method: 'PATCH',
      url: `/api/v1/goals/${goal.id}`,
      payload: {
        title: '更新后的目标',
        description: '新的说明',
        targetDate: '2027-06-01',
        expectedVersion: 1,
      },
    });
    expect(patched.statusCode).toBe(200);
    const detail = GoalDetailResponseSchema.parse(patched.json()).data;
    expect(detail.goal.title).toBe('更新后的目标');
    expect(detail.goal.description).toBe('新的说明');
    expect(detail.goal.targetDate).toBe('2027-06-01');
    expect(detail.goal.version).toBe(2);

    const stale = await app!.inject({
      method: 'PATCH',
      url: `/api/v1/goals/${goal.id}`,
      payload: { title: '并发覆盖', expectedVersion: 1 },
    });
    expect(stale.statusCode).toBe(400);
    expect((stale.json() as { error: string }).error).toContain('GOAL_STALE_VERSION');
  });

  it('returns an explicit error for a missing goal', async () => {
    const res = await app!.inject({
      method: 'PATCH',
      url: '/api/v1/goals/missing-goal',
      payload: { title: 'x' },
    });
    expect(res.statusCode).toBe(400);
    expect((res.json() as { error: string }).error).toContain('GOAL_NOT_FOUND');
  });
});
