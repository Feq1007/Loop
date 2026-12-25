import type { FastifyInstance } from 'fastify';
import { ulid } from 'ulid';
import {
  WorkPlatformError,
  AddTaskDependencyInputSchema,
  CalendarWindowResponseSchema,
  CommitScheduleInputSchema,
  CreateGoalInputSchema,
  CreateScheduleAllocationInputSchema,
  CreateScheduleAllocationResponseSchema,
  CreateScheduleProposalInputSchema,
  DeleteScheduleAllocationResponseSchema,
  GoalDetailResponseSchema,
  GoalListResponseSchema,
  LinkTaskToGoalInputSchema,
  LinkTaskToGoalResponseSchema,
  PersonalSchedulePrefsResponseSchema,
  PersonalSchedulePrefsSchema,
  PlanVersionListResponseSchema,
  ScheduleCommitResponseSchema,
  ScheduleProposalResponseSchema,
  TaskDependencyListResponseSchema,
  UpdateGoalInputSchema,
  UpdateScheduleAllocationInputSchema,
  UpdateScheduleAllocationResponseSchema,
} from '@workplatform/shared';
import {
  addTaskDependency,
  createGoal,
  getGoalDetail,
  linkTaskToGoal,
  listAllDependencies,
  listGoals,
  updateGoal,
} from '../domain/goal-service.js';
import {
  commitPlanVersion,
  createScheduleAllocation,
  deleteScheduleAllocation,
  getCalendarWindow,
  getPersonalSchedulePrefs,
  listPlanVersions,
  proposeDeterministicSchedule,
  updatePersonalSchedulePrefs,
  updateScheduleAllocation,
} from '../domain/scheduler-service.js';
import { ensureGoalWorkspace } from '../domain/workspace-launcher-service.js';

export function registerGoalsScheduleRoutes(app: FastifyInstance) {
  // --- M2 目标、依赖 DAG 与确定性排期 API ---
  app.get('/api/v1/goals', async () => GoalListResponseSchema.parse({ data: listGoals() }));

  app.get('/api/v1/goals/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const detail = getGoalDetail(id);
    if (!detail) return reply.code(404).send({ error: 'GOAL_NOT_FOUND' });
    return GoalDetailResponseSchema.parse({ data: detail });
  });

  app.post('/api/v1/goals', async (req) => {
    const body = CreateGoalInputSchema.parse(req.body ?? {});
    const detail = createGoal({
      ...body,
      idempotencyKey: (req.headers['idempotency-key'] as string) || `gol_${ulid()}`,
    });
    try {
      ensureGoalWorkspace(detail.goal.id);
    } catch {
      // Directory scaffolding error should not discard persisted goal.
    }
    return GoalDetailResponseSchema.parse({ data: getGoalDetail(detail.goal.id) ?? detail });
  });

  app.patch('/api/v1/goals/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = UpdateGoalInputSchema.parse(req.body ?? {});
    try {
      return GoalDetailResponseSchema.parse({
        data: updateGoal({
          goalId: id,
          title: body.title,
          description: body.description,
          priority: body.priority,
          startDate: body.startDate,
          targetDate: body.targetDate,
          stages: body.stages,
          expectedVersion: body.expectedVersion,
        }),
      });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/goals/:id/tasks', async (req) => {
    const { id } = req.params as { id: string };
    const body = LinkTaskToGoalInputSchema.parse(req.body ?? {});
    return LinkTaskToGoalResponseSchema.parse({ data: linkTaskToGoal({ goalId: id, ...body }) });
  });

  app.get('/api/v1/dependencies', async () =>
    TaskDependencyListResponseSchema.parse({ data: listAllDependencies() })
  );

  app.post('/api/v1/tasks/:id/dependencies', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = AddTaskDependencyInputSchema.parse(req.body ?? {});
    try {
      return TaskDependencyListResponseSchema.parse({
        data: addTaskDependency({ taskId: id, ...body }),
      });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/schedule/propose', async (req, reply) => {
    const body = CreateScheduleProposalInputSchema.parse(req.body ?? {});
    try {
      return ScheduleProposalResponseSchema.parse({ data: proposeDeterministicSchedule(body) });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/schedule/commit', async (req, reply) => {
    const body = CommitScheduleInputSchema.parse(req.body ?? {});
    try {
      return ScheduleCommitResponseSchema.parse({
        data: commitPlanVersion({
          ...body,
          idempotencyKey: (req.headers['idempotency-key'] as string) || `cmt_${ulid()}`,
        }),
      });
    } catch (err) {
      if (err instanceof WorkPlatformError) throw err;
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.get('/api/v1/calendar/window', async (req) => {
    const q = req.query as { start?: string; end?: string };
    return CalendarWindowResponseSchema.parse({ data: getCalendarWindow(q.start, q.end) });
  });

  app.post('/api/v1/schedule/allocations', async (req) => {
    const body = CreateScheduleAllocationInputSchema.parse(req.body ?? {});
    return CreateScheduleAllocationResponseSchema.parse({
      data: createScheduleAllocation(body),
    });
  });

  app.patch('/api/v1/schedule/allocations/:id', async (req) => {
    const { id } = req.params as { id: string };
    const body = UpdateScheduleAllocationInputSchema.parse(req.body ?? {});
    return UpdateScheduleAllocationResponseSchema.parse({
      data: updateScheduleAllocation(id, body),
    });
  });

  app.delete('/api/v1/schedule/allocations/:id', async (req) => {
    const { id } = req.params as { id: string };
    return DeleteScheduleAllocationResponseSchema.parse({
      data: deleteScheduleAllocation(id),
    });
  });

  app.get('/api/v1/plans/versions', async () => {
    return PlanVersionListResponseSchema.parse({ data: listPlanVersions(15) });
  });

  app.get('/api/v1/preferences/schedule', async () => {
    return PersonalSchedulePrefsResponseSchema.parse({ data: getPersonalSchedulePrefs() });
  });

  app.put('/api/v1/preferences/schedule', async (req) => {
    const body = PersonalSchedulePrefsSchema.parse(req.body ?? {});
    return PersonalSchedulePrefsResponseSchema.parse({
      data: updatePersonalSchedulePrefs(body),
    });
  });
}
