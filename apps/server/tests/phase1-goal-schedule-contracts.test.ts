import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  CalendarWindowResponseSchema,
  GoalDetailResponseSchema,
  GoalListResponseSchema,
  LinkTaskToGoalResponseSchema,
  PlanVersionListResponseSchema,
  ProposalListResponseSchema,
  ScheduleCommitResponseSchema,
  ScheduleProposalResponseSchema,
  TaskResponseSchema,
  ValidationErrorSchema,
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

async function createTask(title: string) {
  const res = await app!.inject({
    method: 'POST',
    url: '/api/v1/tasks',
    payload: { categoryDir: '05_开发计划', title, estimatedMinutes: 60 },
  });
  expect(res.statusCode).toBe(200);
  return TaskResponseSchema.parse(res.json()).data;
}

describe('Phase 1 goal and schedule contracts', () => {
  it('validates goal create/list/detail and linked task responses', async () => {
    const invalid = await app!.inject({
      method: 'POST',
      url: '/api/v1/goals',
      payload: { description: 'missing title' },
    });
    expect(invalid.statusCode).toBe(400);
    expect(ValidationErrorSchema.parse(invalid.json()).error).toBe('VALIDATION_ERROR');

    const created = await app!.inject({
      method: 'POST',
      url: '/api/v1/goals',
      payload: {
        title: 'shared contract goal',
        description: 'goal for phase 1 contracts',
        priority: 2,
        stages: [
          {
            title: 'stage one',
            outcome: 'deliver contract',
            milestones: [{ title: 'milestone one' }],
          },
        ],
      },
    });
    expect(created.statusCode).toBe(200);
    const createdBody = GoalDetailResponseSchema.parse(created.json()).data;
    expect(createdBody.stages).toHaveLength(1);
    expect(createdBody.stages[0].milestones).toHaveLength(1);

    const list = await app!.inject({ method: 'GET', url: '/api/v1/goals' });
    expect(list.statusCode).toBe(200);
    const listBody = GoalListResponseSchema.parse(list.json());
    expect(listBody.data.some((goal) => goal.id === createdBody.goal.id)).toBe(true);

    const task = await createTask('goal linked contract task');
    const link = await app!.inject({
      method: 'POST',
      url: `/api/v1/goals/${createdBody.goal.id}/tasks`,
      payload: { taskId: task.id, stageId: createdBody.stages[0].id },
    });
    expect(link.statusCode).toBe(200);
    expect(LinkTaskToGoalResponseSchema.parse(link.json()).data.taskId).toBe(task.id);

    const detail = await app!.inject({
      method: 'GET',
      url: `/api/v1/goals/${createdBody.goal.id}`,
    });
    expect(detail.statusCode).toBe(200);
    const detailBody = GoalDetailResponseSchema.parse(detail.json());
    expect(detailBody.data.tasks.some((row) => row.id === task.id)).toBe(true);

    const progress = async () => GoalListResponseSchema.parse(
      (await app!.inject({ method: 'GET', url: '/api/v1/goals' })).json()
    ).data.find(g => g.id === createdBody.goal.id)?.progressPct;
    const close = () => app!.inject({ method: 'POST', url: '/api/v1/tasks/' + task.id + '/closure-proof',
      payload: { closureType: 'check' } });
    const sqlite = dbModule!.sqlite;
    const evidence = () => sqlite.prepare('SELECT count(*) AS n FROM acceptance_evidence').get();
    const before = evidence();
    sqlite.exec("CREATE TEMP TRIGGER fail_proof BEFORE UPDATE OF meta_json ON tasks BEGIN SELECT RAISE(ABORT, 'proof failed'); END");
    try {
      expect((await close()).statusCode).toBe(400);
      expect(evidence()).toEqual(before);
      expect(await progress()).toBe(0);
    } finally {
      sqlite.exec('DROP TRIGGER fail_proof');
    }
    expect((await close()).statusCode).toBe(200);
    expect(await progress()).toBe(100);
    const accepted = evidence();
    expect(accepted).not.toEqual(before);
    expect((await close()).statusCode).toBe(400);
    expect(evidence()).toEqual(accepted);
  });

  it('validates schedule propose/commit/calendar/version responses', async () => {
    const task = await createTask('schedule contract task');
    const windowStart = new Date().toISOString();
    const windowEnd = new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString();

    const proposed = await app!.inject({
      method: 'POST',
      url: '/api/v1/schedule/propose',
      payload: {
        planTitle: 'contract schedule proposal',
        taskIds: [task.id],
        windowStart,
        windowEnd,
        dailyEnergyBudget: 8,
        dailyFocusMinutes: 180,
      },
    });
    expect(proposed.statusCode).toBe(200);
    const proposalBody = ScheduleProposalResponseSchema.parse(proposed.json()).data;
    expect(proposalBody.allocations.some((slot) => slot.taskId === task.id)).toBe(true);

    const committed = await app!.inject({
      method: 'POST',
      url: '/api/v1/schedule/commit',
      payload: { planVersionId: proposalBody.planVersionId, lockAllocations: true },
    });
    expect(committed.statusCode).toBe(200);
    const commitBody = ScheduleCommitResponseSchema.parse(committed.json()).data;
    expect(commitBody.alreadyConfirmed).toBe(false);
    expect(commitBody.allocations.some((row) => row.taskId === task.id)).toBe(true);

    const calendar = await app!.inject({ method: 'GET', url: '/api/v1/calendar/window' });
    expect(calendar.statusCode).toBe(200);
    const calendarBody = CalendarWindowResponseSchema.parse(calendar.json()).data;
    expect(calendarBody.some((row) => row.taskId === task.id)).toBe(true);

    const versions = await app!.inject({ method: 'GET', url: '/api/v1/plans/versions' });
    expect(versions.statusCode).toBe(200);
    const versionsBody = PlanVersionListResponseSchema.parse(versions.json()).data;
    expect(versionsBody.some((row) => row.id === proposalBody.planVersionId)).toBe(true);

    const proposals = await app!.inject({ method: 'GET', url: '/api/v1/proposals' });
    expect(proposals.statusCode).toBe(200);
    expect(
      ProposalListResponseSchema.parse(proposals.json()).data.some(
        (row) => row.id === proposalBody.planVersionId
      )
    ).toBe(false);
    const hidden = await app!.inject({
      method: 'GET',
      url: `/api/v1/proposals/${proposalBody.planVersionId}`,
    });
    expect(hidden.statusCode).toBe(404);

    const invalid = await app!.inject({
      method: 'POST',
      url: '/api/v1/schedule/commit',
      payload: {},
    });
    expect(invalid.statusCode).toBe(400);
    expect(ValidationErrorSchema.parse(invalid.json()).error).toBe('VALIDATION_ERROR');
  });
});
