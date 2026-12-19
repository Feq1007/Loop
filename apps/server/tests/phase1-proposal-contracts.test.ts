import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  ProposalApproveResponseSchema,
  ProposalDetailResponseSchema,
  ProposalListResponseSchema,
  ProposalMutationResponseSchema,
  ProposalRejectResponseSchema,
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

const taskPayload = {
  categoryDir: '05_开发计划',
  title: 'proposal contract task',
  closureType: 'check',
};

describe('Phase 1 proposal contracts', () => {
  it('creates, lists, describes and approves a task.create proposal', async () => {
    const invalid = await app!.inject({
      method: 'POST',
      url: '/api/v1/proposals',
      payload: { operation: 'task.create' },
    });
    expect(invalid.statusCode).toBe(400);
    expect(ValidationErrorSchema.parse(invalid.json()).error).toBe('VALIDATION_ERROR');

    const created = await app!.inject({
      method: 'POST',
      url: '/api/v1/proposals',
      payload: {
        operation: 'task.create',
        targetType: 'task',
        payload: taskPayload,
        rationale: 'contract proposal approval',
        riskLevel: 'R1',
      },
    });
    expect(created.statusCode).toBe(200);
    const createdBody = ProposalMutationResponseSchema.parse(created.json()).data;
    expect(createdBody.proposal.status).toBe('pending_approval');
    expect(createdBody.proposal.operation).toBe('task.create');

    const list = await app!.inject({ method: 'GET', url: '/api/v1/proposals' });
    expect(list.statusCode).toBe(200);
    expect(ProposalListResponseSchema.parse(list.json()).data.some((p) => p.id === createdBody.proposal.id)).toBe(true);

    const detail = await app!.inject({
      method: 'GET',
      url: `/api/v1/proposals/${createdBody.proposal.id}`,
    });
    expect(detail.statusCode).toBe(200);
    expect(ProposalDetailResponseSchema.parse(detail.json()).data.proposal.id).toBe(createdBody.proposal.id);

    const approved = await app!.inject({
      method: 'POST',
      url: `/api/v1/proposals/${createdBody.proposal.id}/approve`,
      payload: { decisionNote: 'approved in contract test' },
    });
    expect(approved.statusCode).toBe(200);
    const approvedBody = ProposalApproveResponseSchema.parse(approved.json()).data;
    expect(approvedBody.proposal.status).toBe('executed');
    expect(approvedBody.proposal.decisionNote).toBe('approved in contract test');
    expect(approvedBody.executionRecord.status).toBe('succeeded');
    expect(approvedBody.result.taskId).toBeTruthy();

    const tasks = dbModule!.sqlite
      .prepare('SELECT COUNT(*) AS c FROM tasks WHERE title = ?')
      .get('proposal contract task') as { c: number };
    expect(tasks.c).toBe(1);
  });

  it('rejects a pending proposal through the shared contract', async () => {
    const created = await app!.inject({
      method: 'POST',
      url: '/api/v1/proposals',
      payload: {
        operation: 'task.create',
        targetType: 'task',
        payload: { ...taskPayload, title: 'proposal rejected task' },
        rationale: 'contract proposal rejection',
        riskLevel: 'R1',
      },
    });
    expect(created.statusCode).toBe(200);
    const proposal = ProposalMutationResponseSchema.parse(created.json()).data.proposal;

    const rejected = await app!.inject({
      method: 'POST',
      url: `/api/v1/proposals/${proposal.id}/reject`,
      payload: { decisionNote: 'not now' },
    });
    expect(rejected.statusCode).toBe(200);
    const body = ProposalRejectResponseSchema.parse(rejected.json()).data;
    expect(body.proposal.status).toBe('rejected');
    expect(body.proposal.decisionNote).toBe('not now');

    const tasks = dbModule!.sqlite
      .prepare('SELECT COUNT(*) AS c FROM tasks WHERE title = ?')
      .get('proposal rejected task') as { c: number };
    expect(tasks.c).toBe(0);
  });
});
