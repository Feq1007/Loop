import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  ApprovalListResponseSchema,
  ApprovalResponseSchema,
  AuthLogoutResponseSchema,
  AuthMeResponseSchema,
  AuthUsersResponseSchema,
  CoreHealthResponseSchema,
  TaskDependencyListResponseSchema,
  TaskDetailResponseSchema,
  TaskListResponseSchema,
  TaskResponseSchema,
  ValidationErrorSchema,
  WorkerEventResponseSchema,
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
    payload: { categoryDir: '05_开发计划', title },
  });
  expect(res.statusCode).toBe(200);
  return TaskResponseSchema.parse(res.json()).data;
}

describe('Phase 1 task read, dependency, approval and system contracts', () => {
  it('validates task list/detail and dependency responses', async () => {
    const first = await createTask('read contract task one');
    const second = await createTask('read contract task two');

    const list = await app!.inject({ method: 'GET', url: '/api/v1/tasks' });
    expect(list.statusCode).toBe(200);
    expect(TaskListResponseSchema.parse(list.json()).data.some((t) => t.id === first.id)).toBe(true);

    const detail = await app!.inject({ method: 'GET', url: `/api/v1/tasks/${first.id}` });
    expect(detail.statusCode).toBe(200);
    const detailBody = TaskDetailResponseSchema.parse(detail.json()).data;
    expect(detailBody.task.id).toBe(first.id);
    expect(Array.isArray(detailBody.criteria)).toBe(true);
    expect(Array.isArray(detailBody.jobs)).toBe(true);

    const dependency = await app!.inject({
      method: 'POST',
      url: `/api/v1/tasks/${second.id}/dependencies`,
      payload: { dependsOnTaskId: first.id },
    });
    expect(dependency.statusCode).toBe(200);
    const deps = TaskDependencyListResponseSchema.parse(dependency.json()).data;
    expect(deps.some((d) => d.taskId === second.id && d.dependsOnTaskId === first.id)).toBe(true);

    const allDeps = await app!.inject({ method: 'GET', url: '/api/v1/dependencies' });
    expect(allDeps.statusCode).toBe(200);
    expect(TaskDependencyListResponseSchema.parse(allDeps.json()).data.length).toBeGreaterThanOrEqual(1);

    const invalid = await app!.inject({
      method: 'POST',
      url: `/api/v1/tasks/${second.id}/dependencies`,
      payload: {},
    });
    expect(invalid.statusCode).toBe(400);
    expect(ValidationErrorSchema.parse(invalid.json()).error).toBe('VALIDATION_ERROR');
  });

  it('validates approval list and decide responses', async () => {
    const task = await createTask('approval contract task');
    const approvalService = await import('../src/domain/approval-service.js');
    const pending = approvalService.createPendingApproval({
      workerThreadId: 'rt_contract_approval',
      capability: 'contract.test',
      riskLevel: 'R2',
      targetType: 'task',
      targetId: task.id,
      expectedVersion: task.version,
      title: 'Contract approval',
      cardSchema: { options: [{ id: 'approve', title: 'Approve' }] },
      paramsSnapshot: { taskId: task.id },
      idempotencyKey: 'phase1-approval-contract',
    });

    const list = await app!.inject({ method: 'GET', url: '/api/v1/approvals?status=pending' });
    expect(list.statusCode).toBe(200);
    expect(ApprovalListResponseSchema.parse(list.json()).data.some((a) => a.id === pending.id)).toBe(true);

    const decided = await app!.inject({
      method: 'POST',
      url: `/api/v1/approvals/${pending.id}/decide`,
      payload: { decision: 'approved', selectedOption: 'approve', comment: 'contract yes' },
    });
    expect(decided.statusCode).toBe(200);
    const decidedBody = ApprovalResponseSchema.parse(decided.json()).data;
    expect(decidedBody.status).toBe('approved');
    expect(decidedBody.userDecisionJson).toEqual({ selectedOption: 'approve', comment: 'contract yes' });
  });

  it('validates health, auth read/logout and internal worker event responses', async () => {
    const health = await app!.inject({ method: 'GET', url: '/api/v1/health' });
    expect(health.statusCode).toBe(200);
    expect(CoreHealthResponseSchema.parse(health.json()).service).toBe('workplatform-v3-core');

    const users = await app!.inject({ method: 'GET', url: '/api/v1/auth/users' });
    expect(users.statusCode).toBe(200);
    AuthUsersResponseSchema.parse(users.json());

    const me = await app!.inject({ method: 'GET', url: '/api/v1/auth/me' });
    expect(me.statusCode).toBe(200);
    AuthMeResponseSchema.parse(me.json());

    const logout = await app!.inject({ method: 'POST', url: '/api/v1/auth/logout' });
    expect(logout.statusCode).toBe(200);
    expect(AuthLogoutResponseSchema.parse(logout.json()).data.ok).toBe(true);

    const workerEvent = await app!.inject({
      method: 'POST',
      url: '/api/v1/internal/worker-event',
      headers: { 'x-internal-secret': 'test-internal-secret' },
      payload: { type: 'worker.progress', data: { message: 'contract event' } },
    });
    expect(workerEvent.statusCode).toBe(200);
    expect(WorkerEventResponseSchema.parse(workerEvent.json()).ok).toBe(true);
  });
});
