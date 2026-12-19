import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { TaskResponseSchema } from '@workplatform/shared';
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

function taskCountByTitle(title: string): number {
  const row = dbModule!.sqlite
    .prepare('SELECT COUNT(*) AS c FROM tasks WHERE title = ?')
    .get(title) as { c: number };
  return row.c;
}

describe('Phase 1 HTTP idempotency and GET zero-write', () => {
  it('replays the first successful response for a repeated Idempotency-Key', async () => {
    const title = 'idempotent task';
    const payload = { categoryDir: '05_开发计划', title };
    const headers = { 'idempotency-key': 'phase1-idem-task' };

    const first = await app!.inject({ method: 'POST', url: '/api/v1/tasks', headers, payload });
    expect(first.statusCode).toBe(200);
    const firstBody = TaskResponseSchema.parse(first.json());

    const second = await app!.inject({ method: 'POST', url: '/api/v1/tasks', headers, payload });
    expect(second.statusCode).toBe(200);
    const secondBody = TaskResponseSchema.parse(second.json());
    expect(secondBody.data.id).toBe(firstBody.data.id);
    expect(taskCountByTitle(title)).toBe(1);

    const third = await app!.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      headers: { 'idempotency-key': 'phase1-idem-task-2' },
      payload,
    });
    expect(third.statusCode).toBe(200);
    expect(TaskResponseSchema.parse(third.json()).data.id).not.toBe(firstBody.data.id);
    expect(taskCountByTitle(title)).toBe(2);
  });

  it('performs zero database writes on read-only GET endpoints', async () => {
    const urls = [
      '/api/v1/tasks',
      '/api/v1/goals',
      '/api/v1/dependencies',
      '/api/v1/calendar/window',
      '/api/v1/plans/versions',
      '/api/v1/memories',
      '/api/v1/sessions',
      '/api/v1/time-entries',
      '/api/v1/review/metrics',
      '/api/v1/sentinel/alerts',
      '/api/v1/knowledge/overview',
      '/api/v1/assets',
      '/api/v1/proposals',
      '/api/v1/runtime/overview',
      '/api/v1/orchestrator/executors',
      '/api/v1/auth/users',
      '/api/v1/plugins',
    ];

    const changesBefore = (
      dbModule!.sqlite.prepare('SELECT total_changes() AS c').get() as { c: number }
    ).c;
    const eventsBefore = (
      dbModule!.sqlite.prepare('SELECT COUNT(*) AS c FROM domain_events').get() as { c: number }
    ).c;
    const outboxBefore = (
      dbModule!.sqlite.prepare('SELECT COUNT(*) AS c FROM outbox_events').get() as { c: number }
    ).c;

    for (const url of urls) {
      const res = await app!.inject({ method: 'GET', url });
      expect(res.statusCode, url).toBe(200);
    }

    const changesAfter = (
      dbModule!.sqlite.prepare('SELECT total_changes() AS c').get() as { c: number }
    ).c;
    const eventsAfter = (
      dbModule!.sqlite.prepare('SELECT COUNT(*) AS c FROM domain_events').get() as { c: number }
    ).c;
    const outboxAfter = (
      dbModule!.sqlite.prepare('SELECT COUNT(*) AS c FROM outbox_events').get() as { c: number }
    ).c;
    expect(changesAfter).toBe(changesBefore);
    expect(eventsAfter).toBe(eventsBefore);
    expect(outboxAfter).toBe(outboxBefore);
  });
});
