import { ulid } from 'ulid';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { approvals } from '../db/schema.js';
import { nowIso } from '../config.js';
import { appendDomainEventTx, broadcastSse } from './events.js';
import { sendMobilePushNotification } from './push-service.js';

export function listApprovals(status?: string) {
  const all = db.select().from(approvals).orderBy(desc(approvals.createdAt)).all();
  return status ? all.filter((a) => a.status === status) : all;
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
}) {
  const existing = db
    .select()
    .from(approvals)
    .where(eq(approvals.idempotencyKey, input.idempotencyKey))
    .get();
  if (existing) return existing;

  const id = `apr_${ulid()}`;
  const ts = nowIso();

  const row = db.transaction((tx) => {
    tx.insert(approvals)
      .values({
        id,
        sessionId: input.sessionId || null,
        workerThreadId: input.workerThreadId || null,
        capability: input.capability,
        riskLevel: input.riskLevel,
        targetType: input.targetType,
        targetId: input.targetId,
        expectedVersion: input.expectedVersion ?? null,
        title: input.title,
        cardSchemaJson: input.cardSchema,
        paramsSnapshotJson: input.paramsSnapshot,
        status: 'pending',
        idempotencyKey: input.idempotencyKey,
        createdAt: ts,
        updatedAt: ts,
      })
      .run();

    appendDomainEventTx(tx, {
      aggregateType: 'approval',
      aggregateId: id,
      aggregateVersion: 1,
      eventType: 'approval.created',
      actorType: 'agent',
      actorId: 'ai-worker',
      idempotencyKey: input.idempotencyKey,
      payload: {
        approvalId: id,
        title: input.title,
        targetId: input.targetId,
        workerThreadId: input.workerThreadId,
      },
    });

    return tx.select().from(approvals).where(eq(approvals.id, id)).get()!;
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
}) {
  const current = db.select().from(approvals).where(eq(approvals.id, input.approvalId)).get();
  if (!current) throw new Error(`Approval not found: ${input.approvalId}`);
  if (current.status !== 'pending') {
    throw new Error(`APPROVAL_ALREADY_DECIDED: current status is ${current.status}`);
  }

  const ts = nowIso();
  const updated = db.transaction((tx) => {
    const info = tx
      .update(approvals)
      .set({
        status: input.decision,
        userDecisionJson: input.userDecision || {},
        decidedAt: ts,
        updatedAt: ts,
      })
      .where(and(eq(approvals.id, input.approvalId), eq(approvals.status, 'pending')))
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
        workerThreadId: current.workerThreadId,
        targetId: current.targetId,
        userDecision: input.userDecision || {},
      },
    });

    return tx.select().from(approvals).where(eq(approvals.id, input.approvalId)).get()!;
  });

  broadcastSse(`approval.${input.decision}`, { approval: updated });
  return updated;
}
