import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createIsolatedTestEnv } from './helpers/test-env.js';
import { domainEvents, proposals } from '../src/db/schema.js';

const env = createIsolatedTestEnv();
let dbModule: typeof import('../src/db/index.js') | undefined;
let approvalService: typeof import('../src/domain/approval-service.js') | undefined;

beforeAll(async () => {
  dbModule = await import('../src/db/index.js');
  approvalService = await import('../src/domain/approval-service.js');
  dbModule.initDatabase();
});

afterAll(() => {
  dbModule?.sqlite.close();
  env.restore();
});

function approvalInput(idempotencyKey: string, workerThreadId: string) {
  return {
    workerThreadId,
    capability: 'git.merge_main',
    riskLevel: 'R3' as const,
    targetType: 'task',
    targetId: 'tsk_unified_approval',
    expectedVersion: 1,
    title: 'R3 merge approval',
    cardSchema: { options: [{ id: 'merge_squash', title: 'Merge' }] },
    paramsSnapshot: { branchName: 'feat/test', baseBranch: 'main' },
    idempotencyKey,
  };
}

describe('Phase 1 unified approvals in proposals', () => {
  it('stores a pending approval card as an approval.request proposal and dedupes idempotency', () => {
    const input = approvalInput('phase1-approval-idem', 'rt_test_thread');
    const created = approvalService!.createPendingApproval(input);

    expect(created.id).toMatch(/^prp_/);
    expect(created.status).toBe('pending');
    expect(created.capability).toBe('git.merge_main');
    expect(created.workerThreadId).toBe('rt_test_thread');
    expect(created.cardSchemaJson).toEqual(input.cardSchema);
    expect(approvalService!.listApprovals('pending').some((a) => a.id === created.id)).toBe(true);

    const row = dbModule!.db.select().from(proposals).where(eq(proposals.id, created.id)).get();
    expect(row?.operation).toBe('approval.request');
    expect(row?.rationale).toBe('R3 merge approval');
    expect(row?.baseVersion).toBe(1);

    const again = approvalService!.createPendingApproval(input);
    expect(again.id).toBe(created.id);
    const count = dbModule!.sqlite
      .prepare('SELECT COUNT(*) AS c FROM proposals WHERE idempotency_key = ?')
      .get(input.idempotencyKey) as { c: number };
    expect(count.c).toBe(1);
  });

  it('decides the approval in proposals and emits approval.approved', async () => {
    const created = approvalService!.createPendingApproval(
      approvalInput('phase1-approval-decide', 'rt_decide_thread')
    );
    const decided = await approvalService!.decideApproval({
      approvalId: created.id,
      decision: 'approved',
      userDecision: { selectedOption: 'merge_squash', comment: 'LGTM' },
    });

    expect(decided.status).toBe('approved');
    expect(decided.userDecisionJson).toEqual({
      selectedOption: 'merge_squash',
      comment: 'LGTM',
    });

    const row = dbModule!.db.select().from(proposals).where(eq(proposals.id, created.id)).get();
    expect(row?.status).toBe('approved');
    expect(row?.operation).toBe('approval.request');
    expect(row?.userDecisionJson).toEqual({
      selectedOption: 'merge_squash',
      comment: 'LGTM',
    });

    const events = dbModule!.db.select().from(domainEvents).all();
    expect(
      events.some(
        (e) => e.eventType === 'approval.approved' && e.aggregateId === created.id
      )
    ).toBe(true);

    await expect(
      approvalService!.decideApproval({ approvalId: created.id, decision: 'approved' })
    ).rejects.toThrow(/APPROVAL_ALREADY_DECIDED/);
  });

  it('marks only pending approvals for matching worker threads stale', async () => {
    const stale = approvalService!.createPendingApproval(
      approvalInput('phase1-approval-stale', 'rt_stale_thread')
    );
    const fresh = approvalService!.createPendingApproval(
      approvalInput('phase1-approval-fresh', 'rt_fresh_thread')
    );

    const count = approvalService!.markApprovalsStaleByWorkerThreads(['rt_stale_thread']);
    expect(count).toBeGreaterThanOrEqual(1);
    expect(approvalService!.getApprovalById(stale.id)?.status).toBe('stale');
    expect(approvalService!.getApprovalById(fresh.id)?.status).toBe('pending');
  });
});
