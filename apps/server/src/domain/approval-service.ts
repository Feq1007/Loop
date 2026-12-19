import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.js';
import { proposals } from '../db/schema.js';
import { nowIso } from '../config.js';
import { appendDomainEventTx, broadcastSse } from './events.js';
import { sendMobilePushNotification } from './push-service.js';
import {
  createProposal,
  type ProposalRiskLevel,
} from '../ai-control/proposals/proposal-service.js';

/**
 * Phase 1：审批卡片与业务提案统一存放在 proposals 表。
 * 本文件保留旧的“approval 视图”门面，供 MCP、移动端、哨兵、R3 merge gate 与 Outbox 兼容调用。
 * 新代码应直接使用 proposals；Phase 1 路由收敛后旧 /api/v1/approvals 入口会移除。
 */

export interface ApprovalRecord {
  id: string;
  sessionId: string | null;
  workerThreadId: string | null;
  capability: string;
  riskLevel: ProposalRiskLevel;
  targetType: string;
  targetId: string;
  expectedVersion: number | null;
  title: string;
  cardSchemaJson: Record<string, unknown>;
  paramsSnapshotJson: Record<string, unknown>;
  userDecisionJson: Record<string, unknown> | null;
  status: string;
  idempotencyKey: string;
  expiresAt: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

type ProposalRow = typeof proposals.$inferSelect;

function mapProposalStatus(status: string): string {
  return status === 'pending_approval' ? 'pending' : status;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function toApprovalRecord(proposal: ProposalRow): ApprovalRecord {
  const payload = asRecord(proposal.payloadJson);
  return {
    id: proposal.id,
    sessionId: asString(payload.sessionId),
    workerThreadId: asString(payload.workerThreadId),
    capability: asString(payload.capability) || '',
    riskLevel: (proposal.riskLevel || 'R2') as ProposalRiskLevel,
    targetType: proposal.targetType,
    targetId: proposal.targetId || '',
    expectedVersion: proposal.baseVersion ?? null,
    title: asString(payload.title) || proposal.rationale,
    cardSchemaJson: asRecord(payload.cardSchema),
    paramsSnapshotJson: asRecord(payload.paramsSnapshot),
    userDecisionJson: proposal.userDecisionJson ?? null,
    status: mapProposalStatus(proposal.status),
    idempotencyKey: proposal.idempotencyKey,
    expiresAt: proposal.expiresAt ?? null,
    decidedAt: proposal.decidedAt ?? null,
    createdAt: proposal.createdAt,
    updatedAt: proposal.updatedAt,
  };
}

function listApprovalProposals(status?: string) {
  const rows = db
    .select()
    .from(proposals)
    .where(eq(proposals.operation, 'approval.request'))
    .orderBy(desc(proposals.createdAt))
    .all();
  const mapped = rows.map(toApprovalRecord);
  return status ? mapped.filter((row) => row.status === status) : mapped;
}

export function listApprovals(status?: string): ApprovalRecord[] {
  return listApprovalProposals(status);
}

export function getApprovalById(approvalId: string): ApprovalRecord | undefined {
  const row = db
    .select()
    .from(proposals)
    .where(and(eq(proposals.id, approvalId), eq(proposals.operation, 'approval.request')))
    .get();
  return row ? toApprovalRecord(row) : undefined;
}

/**
 * 运行被取消时，将同一 worker thread 下仍未决的审批卡片置为 stale。
 * 返回变更数量，语义与原 approvals.status='pending' → 'stale' 一致。
 */
export function markApprovalsStaleByWorkerThreads(threadIds: string[]): number {
  if (threadIds.length === 0) return 0;
  const pending = db
    .select()
    .from(proposals)
    .where(
      and(eq(proposals.operation, 'approval.request'), eq(proposals.status, 'pending_approval'))
    )
    .all();
  const ids = pending
    .filter((row) => {
      const workerThreadId = asString(asRecord(row.payloadJson).workerThreadId);
      return workerThreadId !== null && threadIds.includes(workerThreadId);
    })
    .map((row) => row.id);
  if (ids.length === 0) return 0;
  const res = db
    .update(proposals)
    .set({ status: 'stale', updatedAt: nowIso() })
    .where(inArray(proposals.id, ids))
    .run();
  return res.changes;
}

export function createPendingApproval(input: {
  sessionId?: string;
  workerThreadId?: string;
  capability: string;
  riskLevel: 'R0' | 'R1' | 'R2' | 'R3';
  targetType: string;
  targetId: string;
  expectedVersion?: number;
  title: string;
  cardSchema: Record<string, unknown>;
  paramsSnapshot: Record<string, unknown>;
  idempotencyKey: string;
}): ApprovalRecord {
  const payload = {
    capability: input.capability,
    sessionId: input.sessionId || null,
    workerThreadId: input.workerThreadId || null,
    expectedVersion: input.expectedVersion ?? null,
    title: input.title,
    cardSchema: input.cardSchema,
    paramsSnapshot: input.paramsSnapshot,
  };

  const { proposal, deduplicated } = createProposal({
    operation: 'approval.request',
    targetType: input.targetType,
    targetId: input.targetId,
    baseVersion: input.expectedVersion ?? null,
    riskLevel: input.riskLevel,
    rationale: input.title,
    payload,
    idempotencyKey: input.idempotencyKey,
  });

  const row = toApprovalRecord(proposal);
  if (deduplicated) return row;

  db.transaction((tx) => {
    appendDomainEventTx(tx, {
      aggregateType: 'approval',
      aggregateId: row.id,
      aggregateVersion: 1,
      eventType: 'approval.created',
      actorType: 'agent',
      actorId: 'ai-worker',
      idempotencyKey: input.idempotencyKey,
      payload: {
        approvalId: row.id,
        title: input.title,
        targetId: input.targetId,
        workerThreadId: input.workerThreadId,
      },
    });
  });

  broadcastSse('approval.created', { approval: row });
  void sendMobilePushNotification({
    title: `WorkPlatform 待审批 (${row.riskLevel})`,
    body: row.title,
    deepLink: `workplatform://approvals/${row.id}`,
    data: { approvalId: row.id, targetId: row.targetId },
  });
  return row;
}

export async function decideApproval(input: {
  approvalId: string;
  decision: 'approved' | 'rejected';
  userDecision?: Record<string, unknown>;
}): Promise<ApprovalRecord> {
  const current = db.select().from(proposals).where(eq(proposals.id, input.approvalId)).get();
  if (!current || current.operation !== 'approval.request') {
    throw new Error(`Approval not found: ${input.approvalId}`);
  }
  if (current.status !== 'pending_approval') {
    throw new Error(
      `APPROVAL_ALREADY_DECIDED: current status is ${mapProposalStatus(current.status)}`
    );
  }

  const ts = nowIso();
  const payload = asRecord(current.payloadJson);
  const targetStatus = input.decision === 'approved' ? 'approved' : 'rejected';

  const updated = db.transaction((tx) => {
    const info = tx
      .update(proposals)
      .set({
        status: targetStatus,
        userDecisionJson: input.userDecision || {},
        decidedAt: ts,
        updatedAt: ts,
      })
      .where(
        and(eq(proposals.id, input.approvalId), eq(proposals.status, 'pending_approval'))
      )
      .run();

    if (info.changes === 0) {
      throw new Error('APPROVAL_RACE_CONFLICT: already modified concurrently');
    }

    appendDomainEventTx(tx, {
      aggregateType: 'approval',
      aggregateId: input.approvalId,
      aggregateVersion: 2,
      eventType: `approval.${input.decision}`,
      actorType: 'user',
      actorId: 'user',
      payload: {
        approvalId: input.approvalId,
        decision: input.decision,
        workerThreadId: asString(payload.workerThreadId),
        targetId: current.targetId,
        userDecision: input.userDecision || {},
      },
    });

    return tx.select().from(proposals).where(eq(proposals.id, input.approvalId)).get()!;
  });

  const row = toApprovalRecord(updated);
  broadcastSse(`approval.${input.decision}`, { approval: row });
  return row;
}
