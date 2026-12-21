import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  MemoryListResponseSchema,
  PersonalSchedulePrefsResponseSchema,
  ScheduleProposalResponseSchema,
  TaskResponseSchema,
  dateKeyInTimeZone,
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

describe('REQ-20261222-03 personal available time preferences', () => {
  it('saves custom weekday/weekend slots without polluting user memories and constrains scheduler', async () => {
    const defaultRes = await app!.inject({
      method: 'GET',
      url: '/api/v1/preferences/schedule',
    });
    expect(defaultRes.statusCode).toBe(200);
    const defaults = PersonalSchedulePrefsResponseSchema.parse(defaultRes.json()).data;
    expect(defaults.weekdaySlots.length).toBeGreaterThanOrEqual(1);

    const putRes = await app!.inject({
      method: 'PUT',
      url: '/api/v1/preferences/schedule',
      payload: {
        weekdaySlots: [{ start: '19:30', end: '21:30', label: '晚间专注' }],
        weekendSlots: [{ start: '10:00', end: '12:00', label: '周末上午' }],
        dailyFocusMinutes: 120,
        dailyEnergyBudget: 6,
      },
    });
    expect(putRes.statusCode).toBe(200);
    const saved = PersonalSchedulePrefsResponseSchema.parse(putRes.json()).data;
    expect(saved.weekdaySlots[0].start).toBe('19:30');
    expect(saved.weekendSlots[0].start).toBe('10:00');

    // 不污染用户长期记忆列表
    const memRes = await app!.inject({ method: 'GET', url: '/api/v1/memories' });
    expect(memRes.statusCode).toBe(200);
    const mems = MemoryListResponseSchema.parse(memRes.json()).data;
    expect(mems.some((m) => m.id === 'pref_schedule_available_time')).toBe(false);

    // 工作日（2027-03-01 周一）排期严格落在 19:30–21:30 (Asia/Shanghai)
    const wdTaskRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      payload: { categoryDir: '05_开发计划', title: '工作日夜晚任务', estimatedMinutes: 60 },
    });
    const wdTask = TaskResponseSchema.parse(wdTaskRes.json()).data;
    const wdPropRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/schedule/propose',
      payload: {
        taskIds: [wdTask.id],
        windowStart: '2027-03-01T00:00:00+08:00',
        windowEnd: '2027-03-01T23:59:59+08:00',
      },
    });
    expect(wdPropRes.statusCode).toBe(200);
    const wdSlot = ScheduleProposalResponseSchema.parse(wdPropRes.json()).data.allocations[0];
    expect(wdSlot).toBeTruthy();
    expect(dateKeyInTimeZone(wdSlot.startAt, 'Asia/Shanghai')).toBe('2027-03-01');
    expect(wdSlot.startAt).toBe('2027-03-01T11:30:00.000Z'); // 19:30+08:00

    // 周末（2027-03-06 周六）排期严格落在 10:00–12:00 (Asia/Shanghai)
    const weTaskRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      payload: { categoryDir: '05_开发计划', title: '周末上午任务', estimatedMinutes: 60 },
    });
    const weTask = TaskResponseSchema.parse(weTaskRes.json()).data;
    const wePropRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/schedule/propose',
      payload: {
        taskIds: [weTask.id],
        windowStart: '2027-03-06T00:00:00+08:00',
        windowEnd: '2027-03-06T23:59:59+08:00',
      },
    });
    expect(wePropRes.statusCode).toBe(200);
    const weSlot = ScheduleProposalResponseSchema.parse(wePropRes.json()).data.allocations[0];
    expect(weSlot).toBeTruthy();
    expect(dateKeyInTimeZone(weSlot.startAt, 'Asia/Shanghai')).toBe('2027-03-06');
    expect(weSlot.startAt).toBe('2027-03-06T02:00:00.000Z'); // 10:00+08:00
  });
});
