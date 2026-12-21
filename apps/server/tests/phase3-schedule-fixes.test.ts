import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  ScheduleProposalResponseSchema,
  TaskResponseSchema,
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

describe('REQ-20261221-05 schedule bug fixes', () => {
  it('includes inbox tasks, excludes already-scheduled tasks, avoids locked blocks, and syncs plannedStartAt', async () => {
    const inboxRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      payload: {
        categoryDir: '01_idea记录',
        title: '闪念待排期任务',
        status: 'inbox',
        priority: 4,
        estimatedMinutes: 60,
      },
    });
    expect(inboxRes.statusCode).toBe(200);
    const inboxTask = TaskResponseSchema.parse(inboxRes.json()).data;

    const goal = await app!.inject({ method: 'POST', url: '/api/v1/goals', payload: { title: '排期目标' } });
    const linked = await app!.inject({ method: 'POST', url: `/api/v1/goals/${goal.json().data.goal.id}/tasks`, payload: { taskId: inboxTask.id } });
    expect(linked.statusCode).toBe(200);
    const flash = await app!.inject({ method: 'POST', url: '/api/v1/tasks', payload: { categoryDir: '01_idea记录', title: '灵感' } });

    const lockedTaskRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      payload: {
        categoryDir: '05_开发计划',
        title: '已锁定晚间块',
        status: 'todo',
        priority: 3,
        estimatedMinutes: 60,
      },
    });
    const lockedTask = TaskResponseSchema.parse(lockedTaskRes.json()).data;

    // 锁定 2027-01-04 19:00-20:00 (Asia/Shanghai)
    const lockStart = zonedDateTimeToUtcIso('2027-01-04', 19, 0, 'Asia/Shanghai');
    const lockEnd = zonedDateTimeToUtcIso('2027-01-04', 20, 0, 'Asia/Shanghai');
    const allocRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/schedule/allocations',
      payload: {
        taskId: lockedTask.id,
        startAt: lockStart,
        endAt: lockEnd,
        locked: true,
      },
    });
    expect(allocRes.statusCode).toBe(200);
    const lockAllocId = allocRes.json().data.allocation.id as string;

    // 不传 taskIds：应自动纳入 inboxTask，自动排除 lockedTask，且不与 19:00-20:00 重叠
    const propRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/schedule/propose',
      payload: {
        windowStart: '2027-01-04T00:00:00+08:00',
        windowEnd: '2027-01-10T23:59:59+08:00',
        dailyEnergyBudget: 8,
        dailyFocusMinutes: 180,
      },
    });
    expect(propRes.statusCode).toBe(200);
    const prop = ScheduleProposalResponseSchema.parse(propRes.json()).data;

    const inboxSlot = prop.allocations.find((s) => s.taskId === inboxTask.id);
    expect(prop.allocations.some((s) => s.taskId === flash.json().data.id)).toBe(false);
    expect(inboxSlot).toBeTruthy();
    expect(prop.allocations.some((s) => s.taskId === lockedTask.id)).toBe(false);

    // 验证绝对不与已锁定 19:00-20:00 重叠
    const sMs = Date.parse(inboxSlot!.startAt);
    const eMs = Date.parse(inboxSlot!.endAt);
    const lStartMs = Date.parse(lockStart);
    const lEndMs = Date.parse(lockEnd);
    expect(sMs < lEndMs && lStartMs < eMs).toBe(false);

    // 提交排期应回写 tasks.plannedStartAt
    const commitRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/schedule/commit',
      payload: { planVersionId: prop.planVersionId, lockAllocations: true },
    });
    expect(commitRes.statusCode).toBe(200);

    const taskAfterCommit = await app!.inject({
      method: 'GET',
      url: `/api/v1/tasks/${inboxTask.id}`,
    });
    expect(taskAfterCommit.json().data.task.plannedStartAt).toBe(inboxSlot!.startAt);

    // 删除排期后应清空 tasks.plannedStartAt，使任务立即回到待排期
    const delRes = await app!.inject({
      method: 'DELETE',
      url: `/api/v1/schedule/allocations/${lockAllocId}`,
    });
    expect(delRes.statusCode).toBe(200);
    const lockedAfterDelete = await app!.inject({
      method: 'GET',
      url: `/api/v1/tasks/${lockedTask.id}`,
    });
    expect(lockedAfterDelete.json().data.task.plannedStartAt).toBeNull();

    // 验证年范围 getCalendarWindow 正常返回
    const yearRes = await app!.inject({
      method: 'GET',
      url: '/api/v1/calendar/window?start=2027-01-01T00:00:00.000Z&end=2027-12-31T23:59:59.000Z',
    });
    expect(yearRes.statusCode).toBe(200);
    const yearAllocs = yearRes.json().data as Array<{ taskId: string }>;
    expect(yearAllocs.some((a) => a.taskId === inboxTask.id)).toBe(true);
  });

  it('orders higher priority number first during scheduling', async () => {
    const lowRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      payload: {
        categoryDir: '05_开发计划',
        title: '低优先级任务',
        status: 'todo',
        priority: 1,
        estimatedMinutes: 60,
      },
    });
    const highRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      payload: {
        categoryDir: '05_开发计划',
        title: '高优先级任务',
        status: 'todo',
        priority: 5,
        estimatedMinutes: 60,
      },
    });
    const low = TaskResponseSchema.parse(lowRes.json()).data;
    const high = TaskResponseSchema.parse(highRes.json()).data;

    const propRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/schedule/propose',
      payload: {
        taskIds: [low.id, high.id],
        windowStart: '2027-02-01T00:00:00+08:00',
        windowEnd: '2027-02-07T23:59:59+08:00',
        dailyEnergyBudget: 8,
        dailyFocusMinutes: 180,
      },
    });
    expect(propRes.statusCode).toBe(200);
    const prop = ScheduleProposalResponseSchema.parse(propRes.json()).data;
    const highSlot = prop.allocations.find((s) => s.taskId === high.id);
    const lowSlot = prop.allocations.find((s) => s.taskId === low.id);
    expect(highSlot && lowSlot).toBeTruthy();
    expect(Date.parse(highSlot!.startAt)).toBeLessThan(Date.parse(lowSlot!.startAt));
  });
});

it('rejects stale plans without overwriting manual edits and tracks the earliest remaining slot', async () => {
  const create = async (title: string) => (await app!.inject({
    method: 'POST', url: '/api/v1/tasks',
    payload: { title, categoryDir: '05_开发计划', status: 'todo', estimatedMinutes: 30 },
  })).json().data.id;
  const taskId = await create('草案任务');
  const other = await create('手动会议');
  const proposal = (await app!.inject({
    method: 'POST', url: '/api/v1/schedule/propose',
    payload: { taskIds: [taskId], windowStart: '2031-05-01T00:00:00Z', windowEnd: '2031-05-08T00:00:00Z' },
  })).json().data;
  const { startAt, endAt } = proposal.allocations[0];
  const url = '/api/v1/schedule/allocations';
  const add = async (startAt: string, endAt: string) => (await app!.inject({
    method: 'POST', url, payload: { taskId: other, startAt, endAt, locked: true },
  })).json().data.allocation.id;
  const planned = async (id: string) => (await app!.inject({
    method: 'GET', url: '/api/v1/tasks/' + id,
  })).json().data.task.plannedStartAt;
  const first = await add(startAt, endAt);
  const commit = await app!.inject({ method: 'POST', url: '/api/v1/schedule/commit',
    payload: { planVersionId: proposal.planVersionId } });
  expect(commit.statusCode).toBe(409);
  expect(await planned(taskId)).toBeNull();
  const second = await add('2031-05-11T00:00:00.000Z', '2031-05-11T01:00:00.000Z');
  expect(await planned(other)).toBe(startAt);
  const moved = '2031-05-12T00:00:00.000Z';
  const patch = await app!.inject({ method: 'PATCH', url: url + '/' + first,
    payload: { startAt: moved, endAt: '2031-05-12T01:00:00.000Z' } });
  expect(patch.statusCode).toBe(200);
  expect(await planned(other)).toBe('2031-05-11T00:00:00.000Z');
  await app!.inject({ method: 'DELETE', url: url + '/' + second });
  expect(await planned(other)).toBe(moved);
});
