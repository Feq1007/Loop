import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  MemoryListResponseSchema,
  MemoryResponseSchema,
  ProposalApproveResponseSchema,
  ScheduleProposalResponseSchema,
  TaskResponseSchema,
} from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv();
let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;
let approvalModule: typeof import('../src/domain/approval-service.js') | undefined;

beforeAll(async () => {
  const { buildApp } = await import('../src/app.js');
  dbModule = await import('../src/db/index.js');
  approvalModule = await import('../src/domain/approval-service.js');
  app = await buildApp({ logger: false });
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  dbModule?.sqlite.close();
  env.restore();
});

describe('REQ-20261222-01 approval.request execution and manual memory entry', () => {
  it('approves approval.request proposals including schedule.lock without UNSUPPORTED_PROPOSAL_OPERATION', async () => {
    const readApproval = approvalModule!.createPendingApproval({
      title: '读取本地参考目录',
      riskLevel: 'R2',
      targetType: 'workspace',
      targetId: 'ref_dir',
      capability: 'fs.read_external',
      cardSchema: {},
      paramsSnapshot: { path: 'ref_dir' },
      idempotencyKey: 'test_read_approval_1',
    });

    const approveReadRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/proposals/${readApproval.id}/approve`,
      payload: { decisionNote: '同意只读查看' },
    });
    expect(approveReadRes.statusCode).toBe(200);
    const readOut = ProposalApproveResponseSchema.parse(approveReadRes.json()).data;
    expect(readOut.proposal.status).toBe('executed');
    expect(readOut.result.approved).toBe(true);

    // 联动 schedule.lock 审批提交排期草案
    const taskRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      payload: { categoryDir: '05_开发计划', title: '待审批排期任务', estimatedMinutes: 60 },
    });
    const task = TaskResponseSchema.parse(taskRes.json()).data;
    const propRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/schedule/propose',
      payload: {
        taskIds: [task.id],
        windowStart: '2027-03-01T00:00:00+08:00',
        windowEnd: '2027-03-07T23:59:59+08:00',
      },
    });
    const planVersionId = ScheduleProposalResponseSchema.parse(propRes.json()).data.planVersionId;

    const lockApproval = approvalModule!.createPendingApproval({
      title: '锁定本周开发排期',
      riskLevel: 'R2',
      targetType: 'schedule_plan',
      targetId: planVersionId,
      capability: 'schedule.lock',
      cardSchema: {},
      paramsSnapshot: { planVersionId },
      idempotencyKey: 'test_lock_approval_1',
    });

    const approveLockRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/proposals/${lockApproval.id}/approve`,
      payload: { decisionNote: '同意锁定排期' },
    });
    expect(approveLockRes.statusCode).toBe(200);
    const lockOut = ProposalApproveResponseSchema.parse(approveLockRes.json()).data;
    expect(lockOut.proposal.status).toBe('executed');
    expect(lockOut.result.allocatedCount).toBe(1);
  });

  it('creates confirmed manual memories searchable immediately', async () => {
    const createRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/memories',
      payload: {
        content: '所有涉及文件或软件删除的操作必须经由我逐项确认',
        type: 'procedural',
        scope: 'global',
      },
    });
    expect(createRes.statusCode).toBe(200);
    const created = MemoryResponseSchema.parse(createRes.json()).data;
    expect(created.confirmationStatus).toBe('user_confirmed');
    expect(created.sourceType).toBe('manual');
    expect(created.confidence).toBe(1);

    const searchRes = await app!.inject({
      method: 'GET',
      url: '/api/v1/memories?query=%E9%80%90%E9%A1%B9%E7%A1%AE%E8%AE%A4&confirmedOnly=true',
    });
    expect(searchRes.statusCode).toBe(200);
    const found = MemoryListResponseSchema.parse(searchRes.json()).data;
    expect(found.some((m) => m.id === created.id)).toBe(true);
  });
});
