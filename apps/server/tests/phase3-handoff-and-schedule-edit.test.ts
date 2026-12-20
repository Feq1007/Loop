import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  DeleteScheduleAllocationResponseSchema,
  GoalListResponseSchema,
  TaskHandoffResponseSchema,
  UpdateScheduleAllocationResponseSchema,
} from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv();
let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;
let configModule: typeof import('../src/config.js') | undefined;

beforeAll(async () => {
  const { buildApp } = await import('../src/app.js');
  dbModule = await import('../src/db/index.js');
  configModule = await import('../src/config.js');
  app = await buildApp({ logger: false });
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  dbModule?.sqlite.close();
  env.restore();
});

describe('Slice A: external agent handoff, goal linkedTaskIds, and schedule allocation edits', () => {
  it('returns linkedTaskIds in GET /api/v1/goals and projects enhanced CONTEXT.md on POST /api/v1/tasks/:id/handoff', async () => {
    const createdTask = await app!.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      payload: {
        categoryDir: '05_开发计划',
        title: '验证外部 Agent MCP 交接',
        goalNote: '通过 CONTEXT.md 与 MCP 闭环协作',
        closureType: 'file',
        customCriteria: ['输出有效单测证据'],
      },
    });
    expect(createdTask.statusCode).toBe(200);
    const task = createdTask.json().data;

    const createdGoal = await app!.inject({
      method: 'POST',
      url: '/api/v1/goals',
      payload: { title: '完成 Phase 3 北极星收口' },
    });
    expect(createdGoal.statusCode).toBe(200);
    const goal = createdGoal.json().data.goal;

    const linked = await app!.inject({
      method: 'POST',
      url: `/api/v1/goals/${goal.id}/tasks`,
      payload: { taskId: task.id, isPrimary: true },
    });
    expect(linked.statusCode).toBe(200);

    const candidate = await app!.inject({
      method: 'POST',
      url: '/api/v1/memories/candidates',
      payload: {
        scope: 'global',
        type: 'procedural',
        content: '所有写操作必须先经由 Proposal 审批闸门确认',
        sourceType: 'user_explicit',
        confidence: 1,
      },
    });
    expect(candidate.statusCode).toBe(200);
    const memoryId = candidate.json().data.memory.id as string;
    const confirmed = await app!.inject({
      method: 'POST',
      url: `/api/v1/memories/${memoryId}/confirm`,
      payload: { action: 'confirm' },
    });
    expect(confirmed.statusCode).toBe(200);

    const goalsRes = await app!.inject({ method: 'GET', url: '/api/v1/goals' });
    expect(goalsRes.statusCode).toBe(200);
    const parsedGoals = GoalListResponseSchema.parse(goalsRes.json()).data;
    const matchedGoal = parsedGoals.find((g) => g.id === goal.id);
    expect(matchedGoal?.linkedTaskIds).toContain(task.id);

    const handoffRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/tasks/${task.id}/handoff`,
    });
    expect(handoffRes.statusCode).toBe(200);
    const handoff = TaskHandoffResponseSchema.parse(handoffRes.json()).data;
    expect(handoff.taskId).toBe(task.id);
    expect(handoff.contextPath.endsWith('/CONTEXT.md')).toBe(true);
    expect(handoff.handoffPrompt).toContain(task.id);
    expect(handoff.handoffPrompt).toContain('/mcp');
    expect(handoff.handoffPrompt).not.toContain(configModule!.config.internalSecret);
    expect(handoff.handoffPrompt).not.toContain(configModule!.config.capabilityTokenSecret);

    const contextFile = path.resolve(configModule!.config.vaultRoot, handoff.contextPath);
    expect(fs.existsSync(contextFile)).toBe(true);
    const contextContent = fs.readFileSync(contextFile, 'utf-8');
    expect(contextContent).toContain('closure_type: file');
    expect(contextContent).toContain('完成 Phase 3 北极星收口');
    expect(contextContent).toContain('输出有效单测证据');
    expect(contextContent).toContain('所有写操作必须先经由 Proposal 审批闸门确认');

    const missing = await app!.inject({
      method: 'POST',
      url: '/api/v1/tasks/tsk_does_not_exist/handoff',
    });
    expect(missing.statusCode).toBe(404);
  });

  it('updates schedule allocations with conflict detection, validation, and deletes back to backlog', async () => {
    const taskARes = await app!.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      payload: { categoryDir: '05_开发计划', title: '排期任务 A', estimatedMinutes: 60 },
    });
    const taskBRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      payload: { categoryDir: '05_开发计划', title: '排期任务 B', estimatedMinutes: 60 },
    });
    const taskA = taskARes.json().data;
    const taskB = taskBRes.json().data;

    const proposeRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/schedule/propose',
      payload: {
        taskIds: [taskA.id, taskB.id],
        windowStart: '2026-12-21T00:00:00.000Z',
        windowEnd: '2026-12-25T00:00:00.000Z',
      },
    });
    expect(proposeRes.statusCode).toBe(200);
    const planVersionId = proposeRes.json().data.planVersionId as string;

    const commitRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/schedule/commit',
      payload: { planVersionId, lockAllocations: false },
    });
    expect(commitRes.statusCode).toBe(200);
    const allocs = commitRes.json().data.allocations as Array<{
      id: string;
      taskId: string;
      startAt: string;
      endAt: string;
    }>;
    expect(allocs.length).toBe(2);
    const first = allocs[0];
    const second = allocs[1];

    // Overlap second with first
    const overlapRes = await app!.inject({
      method: 'PATCH',
      url: `/api/v1/schedule/allocations/${second.id}`,
      payload: {
        startAt: first.startAt,
        endAt: first.endAt,
        locked: true,
        note: '调整至与任务 A 重叠以测试冲突提示',
      },
    });
    expect(overlapRes.statusCode).toBe(200);
    const overlapData = UpdateScheduleAllocationResponseSchema.parse(overlapRes.json()).data;
    expect(overlapData.allocation.locked).toBe(true);
    expect(overlapData.allocation.note).toBe('调整至与任务 A 重叠以测试冲突提示');
    expect(overlapData.conflicts.some((c) => c.allocationId === first.id)).toBe(true);

    const taskBDetail = await app!.inject({ method: 'GET', url: `/api/v1/tasks/${second.taskId}` });
    expect(taskBDetail.json().data.task.rescheduleCount).toBe(1);

    const invalidRange = await app!.inject({
      method: 'PATCH',
      url: `/api/v1/schedule/allocations/${second.id}`,
      payload: { startAt: '2026-12-22T12:00:00.000Z', endAt: '2026-12-22T11:00:00.000Z' },
    });
    expect(invalidRange.statusCode).toBe(400);

    const notFoundPatch = await app!.inject({
      method: 'PATCH',
      url: '/api/v1/schedule/allocations/alc_missing',
      payload: { locked: true },
    });
    expect(notFoundPatch.statusCode).toBe(404);

    const deleteRes = await app!.inject({
      method: 'DELETE',
      url: `/api/v1/schedule/allocations/${second.id}`,
    });
    expect(deleteRes.statusCode).toBe(200);
    const deleted = DeleteScheduleAllocationResponseSchema.parse(deleteRes.json()).data;
    expect(deleted.deleted).toBe(true);
    expect(deleted.allocationId).toBe(second.id);

    const repeatDelete = await app!.inject({
      method: 'DELETE',
      url: `/api/v1/schedule/allocations/${second.id}`,
    });
    expect(repeatDelete.statusCode).toBe(404);
  });
});
