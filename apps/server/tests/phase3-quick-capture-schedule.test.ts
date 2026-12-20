import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  CalendarWindowResponseSchema,
  CreateScheduleAllocationResponseSchema,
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

describe('Slice 2: quick capture temporary task and direct schedule allocation API', () => {
  it('creates a temporary task with recurrence/closure fields and writes a real schedule allocation', async () => {
    const taskRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      payload: {
        categoryDir: '09_其他',
        title: '每周一二三 21:00 复盘当天记录',
        goalNote: '通过快速记录临时任务创建',
        tags: ['复盘', '加急'],
        taskType: 'recurring',
        recurrenceRule: '0 21 * * 1,2,3',
        closureType: 'note',
        estimatedMinutes: 30,
        priority: 4,
        dueAt: '2026-12-20T15:59:59.000Z',
        plannedStartAt: '2026-12-20T13:00:00.000Z',
      },
    });
    expect(taskRes.statusCode).toBe(200);
    const task = taskRes.json().data;
    expect(task.tagsJson).toEqual(['复盘', '加急']);
    expect(task.taskType).toBe('recurring');
    expect(task.recurrenceRule).toBe('0 21 * * 1,2,3');
    expect(task.closureType).toBe('note');

    const allocRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/schedule/allocations',
      payload: {
        taskId: task.id,
        startAt: '2026-12-20T13:00:00.000Z',
        endAt: '2026-12-20T13:30:00.000Z',
      },
    });
    expect(allocRes.statusCode).toBe(200);
    const parsed = CreateScheduleAllocationResponseSchema.parse(allocRes.json()).data;
    expect(parsed.allocation.taskId).toBe(task.id);
    expect(parsed.conflicts).toEqual([]);

    const winRes = await app!.inject({
      method: 'GET',
      url: '/api/v1/calendar/window?start=2026-12-20T00:00:00.000Z&end=2026-12-20T23:59:59.000Z',
    });
    expect(winRes.statusCode).toBe(200);
    const windowAllocs = CalendarWindowResponseSchema.parse(winRes.json()).data;
    expect(windowAllocs.some((item) => item.id === parsed.allocation.id)).toBe(true);
  });

  it('detects overlap conflicts when creating another allocation in the same slot', async () => {
    const taskRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      payload: {
        categoryDir: '05_开发计划',
        title: '冲突测试任务',
        estimatedMinutes: 45,
      },
    });
    expect(taskRes.statusCode).toBe(200);
    const task = taskRes.json().data;

    const allocRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/schedule/allocations',
      payload: {
        taskId: task.id,
        startAt: '2026-12-20T13:15:00.000Z',
        endAt: '2026-12-20T14:00:00.000Z',
      },
    });
    expect(allocRes.statusCode).toBe(200);
    const parsed = CreateScheduleAllocationResponseSchema.parse(allocRes.json()).data;
    expect(parsed.conflicts.length).toBeGreaterThanOrEqual(1);
    expect(parsed.conflicts[0].title).toBe('每周一二三 21:00 复盘当天记录');
  });

  it('rejects missing tasks with 404 and invalid time ranges with 400', async () => {
    const missingRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/schedule/allocations',
      payload: {
        taskId: 'tsk_missing_999',
        startAt: '2026-12-20T10:00:00.000Z',
        endAt: '2026-12-20T10:30:00.000Z',
      },
    });
    expect(missingRes.statusCode).toBe(404);

    const taskRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      payload: { categoryDir: '09_其他', title: '边界校验任务' },
    });
    const task = taskRes.json().data;

    const invalidRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/schedule/allocations',
      payload: {
        taskId: task.id,
        startAt: '2026-12-20T11:00:00.000Z',
        endAt: '2026-12-20T10:30:00.000Z',
      },
    });
    expect(invalidRes.statusCode).toBe(400);
  });
});
