import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  ScheduleProposalResponseSchema,
  TaskResponseSchema,
  addDaysToDateKey,
  dateKeyInTimeZone,
  zonedDateTimeToUtcIso,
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

describe('Phase 1 UTC/IANA date handling', () => {
  it('uses IANA timezone date keys and converts local evening slots to UTC', () => {
    expect(dateKeyInTimeZone('2026-12-18T16:30:00.000Z', 'Asia/Shanghai')).toBe('2026-12-19');
    expect(dateKeyInTimeZone('2026-12-18T16:30:00.000Z', 'UTC')).toBe('2026-12-18');
    expect(addDaysToDateKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(zonedDateTimeToUtcIso('2026-12-19', 19, 0, 'Asia/Shanghai')).toBe(
      '2026-12-19T11:00:00.000Z'
    );
  });

  it('loads the configured timezone and schedules the local 09:00 daytime slot', async () => {
    const { config } = await import('../src/config.js');
    expect(config.appTimezone).toBe('Asia/Shanghai');

    const taskRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      payload: {
        categoryDir: '05_开发计划',
        title: 'timezone contract task',
        estimatedMinutes: 60,
      },
    });
    expect(taskRes.statusCode).toBe(200);
    const task = TaskResponseSchema.parse(taskRes.json()).data;

    const proposalRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/schedule/propose',
      payload: {
        taskIds: [task.id],
        windowStart: '2026-12-19T00:00:00+08:00',
        windowEnd: '2026-12-20T23:59:59+08:00',
        dailyEnergyBudget: 8,
        dailyFocusMinutes: 180,
      },
    });
    expect(proposalRes.statusCode).toBe(200);
    const proposal = ScheduleProposalResponseSchema.parse(proposalRes.json()).data;
    const slot = proposal.allocations.find((allocation) => allocation.taskId === task.id);
    expect(slot?.startAt).toBe('2026-12-19T01:00:00.000Z');
  });
});
