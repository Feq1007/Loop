import crypto from 'node:crypto';
import { ulid } from 'ulid';
import { and, desc, eq, inArray, ne } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { agentRuns, executionRecords, goals, proposals, tasks } from '../../db/schema.js';
import { nowIso } from '../../config.js';
import { appendDomainEventTx, broadcastSse } from '../../domain/events.js';
import { createGoal, linkTaskToGoal } from '../../domain/goal-service.js';
import { createCategoryTask, promoteIdeaTask, updateTaskFields } from '../../domain/task-service.js';
import { crystallizeIdeaFromSession } from '../../domain/bill-import-service.js';
import { confirmMemory } from '../../domain/memory-service.js';
import { commitPlanVersion } from '../../domain/scheduler-service.js';
import { appendRunEvent } from '../orchestrator/run-state-machine.js';
import { isClosureType } from '@workplatform/shared';

export type ProposalOperation =
  | 'goal.create'
  | 'task.create'
  | 'task.create_batch'
  | 'task.update_fields'
  | 'idea.crystallize'
  | 'task.promote'
  | 'memory.confirm'
  // Phase 0 安全止血：未映射的 R2/R3 写工具一律以通用提案挂起，等待人工审批。
  | 'mcp_tool_call'
  // Phase 1：审批卡片统一进入 proposals，原 approvals 表中的决策卡片由该操作承载。
  | 'approval.request';

export type ProposalRiskLevel = 'R0' | 'R1' | 'R2' | 'R3';

// 内部排期计划版本在 proposals 表中以该 operation 存储，不进入人工审批 API。
export const SCHEDULE_PLAN_OPERATION = 'schedule.plan';

export interface CreateProposalInput {
  ownerId?: string;
  sourceRunId?: string | null;
  workflowRunId?: string | null;
  operation: ProposalOperation;
  targetType: string;
  targetId?: string | null;
  payload: Record<string, unknown>;
  baseVersion?: number | null;
  rationale: string;
  evidenceRefs?: string[];
  riskLevel?: ProposalRiskLevel;
  idempotencyKey?: string;
  expiresInSeconds?: number;
}

type ProposalDecidedCallback = (event: {
  proposalId: string;
  workflowRunId: string | null;
  decision: 'approved' | 'rejected';
  executionResult?: Record<string, unknown>;
  decisionNote?: string;
}) => Promise<void> | void;

let onDecidedCallback: ProposalDecidedCallback | null = null;

export function registerProposalDecidedListener(cb: ProposalDecidedCallback) {
  onDecidedCallback = cb;
}

function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => (v === undefined ? 'null' : canonicalStringify(v))).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalStringify(obj[k])}`).join(',')}}`;
}

export function computePayloadHash(payload: Record<string, unknown>): string {
  return crypto.createHash('sha256').update(canonicalStringify(payload)).digest('hex');
}

export function createProposal(input: CreateProposalInput) {
  const idemKey = input.idempotencyKey || `prop_idem_${ulid()}`;
  const existing = db.select().from(proposals).where(eq(proposals.idempotencyKey, idemKey)).get();
  if (existing) {
    return { proposal: existing, deduplicated: true };
  }

  const id = `prp_${ulid()}`;
  const ts = nowIso();
  const payloadHash = computePayloadHash(input.payload);
  const riskLevel = input.riskLevel || 'R2';
  const expiresAt = input.expiresInSeconds
    ? new Date(Date.now() + input.expiresInSeconds * 1000).toISOString()
    : null;

  db.insert(proposals)
    .values({
      id,
      ownerId: input.ownerId || 'default',
      sourceRunId: input.sourceRunId || null,
      workflowRunId: input.workflowRunId || null,
      operation: input.operation,
      targetType: input.targetType,
      targetId: input.targetId || null,
      payloadJson: input.payload,
      payloadHash,
      baseVersion: input.baseVersion ?? null,
      rationale: input.rationale,
      evidenceRefsJson: input.evidenceRefs || [],
      riskLevel,
      status: 'pending_approval',
      idempotencyKey: idemKey,
      decisionNote: null,
      decidedAt: null,
      executedAt: null,
      expiresAt,
      createdAt: ts,
      updatedAt: ts,
    })
    .run();

  const created = db.select().from(proposals).where(eq(proposals.id, id)).get()!;

  if (created.sourceRunId) {
    const run = db.select().from(agentRuns).where(eq(agentRuns.id, created.sourceRunId)).get();
    if (run) {
      appendRunEvent({
        runId: run.id,
        rootRunId: run.rootRunId || run.id,
        type: 'proposal.created',
        payload: {
          proposalId: created.id,
          operation: created.operation,
          riskLevel: created.riskLevel,
          payloadHash: created.payloadHash,
        },
      });
    }
  }

  broadcastSse('proposal.created', { proposal: created });
  return { proposal: created, deduplicated: false };
}

export function listProposals(filter?: {
  status?: string;
  workflowRunId?: string;
  sourceRunId?: string;
  limit?: number;
}) {
  const conds = [ne(proposals.operation, SCHEDULE_PLAN_OPERATION)];
  if (filter?.status) conds.push(eq(proposals.status, filter.status));
  if (filter?.workflowRunId) conds.push(eq(proposals.workflowRunId, filter.workflowRunId));
  if (filter?.sourceRunId) conds.push(eq(proposals.sourceRunId, filter.sourceRunId));

  const q = db.select().from(proposals);
  return conds.length > 0
    ? q
        .where(and(...conds))
        .orderBy(desc(proposals.createdAt))
        .limit(filter?.limit || 50)
        .all()
    : q
        .orderBy(desc(proposals.createdAt))
        .limit(filter?.limit || 50)
        .all();
}

export function getProposalDetail(proposalId: string) {
  const proposal = db.select().from(proposals).where(eq(proposals.id, proposalId)).get();
  if (!proposal || proposal.operation === SCHEDULE_PLAN_OPERATION) return null;
  const records = db
    .select()
    .from(executionRecords)
    .where(eq(executionRecords.proposalId, proposal.id))
    .orderBy(desc(executionRecords.executedAt))
    .all();
  return { proposal, executionRecords: records };
}

async function executeDomainCommand(
  proposal: typeof proposals.$inferSelect
): Promise<Record<string, unknown>> {
  const p = proposal.payloadJson as Record<string, any>;

  if (proposal.operation === 'goal.create') {
    const created = createGoal({
      title: String(p.title || '未命名目标'),
      description: p.description ? String(p.description) : undefined,
      priority: p.priority !== undefined ? Number(p.priority) : 2,
      startDate: p.startDate ? String(p.startDate) : undefined,
      targetDate: p.targetDate ? String(p.targetDate) : undefined,
      stages: Array.isArray(p.stages) ? p.stages : undefined,
      idempotencyKey: `cmd_${proposal.id}`,
    });
    return { goalId: created.goal.id, title: created.goal.title, goal: created.goal };
  }

  if (proposal.operation === 'task.create') {
    const task = createCategoryTask({
      categoryDir: String(p.categoryDir || '06_个人成长'),
      title: String(p.title || '未命名任务'),
      goalNote: p.goalNote ? String(p.goalNote) : undefined,
      tags: Array.isArray(p.tags) ? p.tags : undefined,
      taskType: p.taskType === 'recurring' ? 'recurring' : 'one_off',
      recurrenceRule: p.recurrenceRule ? String(p.recurrenceRule) : undefined,
      plannedStartAt: p.plannedStartAt ? String(p.plannedStartAt) : undefined,
      customCriteria: Array.isArray(p.customCriteria) ? p.customCriteria : undefined,
      closureType: isClosureType(p.closureType) ? p.closureType : undefined,
      priority: p.priority !== undefined ? Number(p.priority) : 2,
      estimatedMinutes: p.estimatedMinutes !== undefined ? Number(p.estimatedMinutes) : undefined,
      energyCost: p.energyCost !== undefined ? Number(p.energyCost) : 2,
      dueAt: p.dueAt ? String(p.dueAt) : undefined,
      actorType: 'agent',
      idempotencyKey: `cmd_${proposal.id}`,
    });
    if (p.goalId) {
      linkTaskToGoal({ goalId: String(p.goalId), taskId: task.id, weight: Number(p.weight ?? 1) });
    }
    return { taskId: task.id, displayCode: task.displayCode, title: task.title };
  }

  if (proposal.operation === 'task.create_batch') {
    const items = Array.isArray(p.tasks) ? p.tasks : [];
    const createdTasks: Array<{ taskId: string; displayCode: string; title: string }> = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i] || {};
      const task = createCategoryTask({
        categoryDir: String(item.categoryDir || p.defaultCategoryDir || '06_个人成长'),
        title: String(item.title || `子任务 ${i + 1}`),
        goalNote: item.goalNote ? String(item.goalNote) : undefined,
        tags: Array.isArray(item.tags) ? item.tags : undefined,
        taskType: item.taskType === 'recurring' ? 'recurring' : 'one_off',
        recurrenceRule: item.recurrenceRule ? String(item.recurrenceRule) : undefined,
        customCriteria: Array.isArray(item.customCriteria) ? item.customCriteria : undefined,
        closureType: isClosureType(item.closureType)
          ? item.closureType
          : isClosureType(p.closureType)
            ? p.closureType
            : undefined,
        priority: item.priority !== undefined ? Number(item.priority) : 2,
        estimatedMinutes: item.estimatedMinutes !== undefined ? Number(item.estimatedMinutes) : 45,
        actorType: 'agent',
        idempotencyKey: `cmd_${proposal.id}_${i}`,
      });
      if (p.goalId || item.goalId) {
        linkTaskToGoal({
          goalId: String(item.goalId || p.goalId),
          taskId: task.id,
          weight: Number(item.weight ?? 1),
        });
      }
      createdTasks.push({ taskId: task.id, displayCode: task.displayCode, title: task.title });
    }
    return { createdCount: createdTasks.length, tasks: createdTasks };
  }

  if (proposal.operation === 'task.update_fields') {
    const taskId = String(proposal.targetId || p.taskId || '');
    if (!taskId) throw new Error('TASK_ID_REQUIRED');
    const updated = updateTaskFields({
      taskId,
      title: p.title !== undefined ? String(p.title) : undefined,
      goalNote: p.goalNote !== undefined ? String(p.goalNote) : undefined,
      progress: p.progress !== undefined ? String(p.progress) : undefined,
      status: p.status,
      priority: p.priority !== undefined ? Number(p.priority) : undefined,
      energyCost: p.energyCost !== undefined ? Number(p.energyCost) : undefined,
      dueAt: p.dueAt !== undefined ? p.dueAt : undefined,
      closureType: isClosureType(p.closureType) ? p.closureType : undefined,
      expectedVersion: proposal.baseVersion ?? undefined,
      actorType: 'agent',
      idempotencyKey: `cmd_${proposal.id}`,
    });
    return { taskId: updated.id, version: updated.version, title: updated.title };
  }

  if (proposal.operation === 'idea.crystallize') {
    const out = crystallizeIdeaFromSession({
      sessionId: p.sessionId ? String(p.sessionId) : undefined,
      title: String(p.title || '新孵化 Idea'),
      goalNote: p.goalNote ? String(p.goalNote) : undefined,
      taskType: p.taskType === 'recurring' ? 'recurring' : 'one_off',
      recurrenceRule: p.recurrenceRule ? String(p.recurrenceRule) : undefined,
      plannedStartAt: p.plannedStartAt ? String(p.plannedStartAt) : undefined,
      recommendedCategoryDir: p.recommendedCategoryDir ? String(p.recommendedCategoryDir) : undefined,
      priority: p.priority !== undefined ? Number(p.priority) : 2,
      estimatedMinutes: p.estimatedMinutes !== undefined ? Number(p.estimatedMinutes) : 30,
      customCriteria: Array.isArray(p.customCriteria) ? p.customCriteria.map(String) : undefined,
      tags: Array.isArray(p.tags) ? p.tags.map(String) : undefined,
    });
    return {
      taskId: out.task.id,
      displayCode: out.task.displayCode,
      summaryPath: out.summaryPath,
      task: out.task,
    };
  }

  if (proposal.operation === 'task.promote') {
    const ideaTaskId = String(proposal.targetId || p.ideaTaskId || '');
    if (!ideaTaskId) throw new Error('IDEA_TASK_ID_REQUIRED');
    const out = promoteIdeaTask({
      ideaTaskId,
      targetCategoryDir: String(p.targetCategoryDir || '06_个人成长'),
      title: p.title ? String(p.title) : undefined,
      taskType: p.taskType === 'recurring' ? 'recurring' : 'one_off',
      recurrenceRule: p.recurrenceRule ? String(p.recurrenceRule) : undefined,
      plannedStartAt: p.plannedStartAt ? String(p.plannedStartAt) : undefined,
      customCriteria: Array.isArray(p.customCriteria) ? p.customCriteria.map(String) : undefined,
      closureType: isClosureType(p.closureType) ? p.closureType : undefined,
      expectedVersion: proposal.baseVersion ?? undefined,
      idempotencyKey: `cmd_${proposal.id}`,
    });
    return {
      taskId: out.promotedTask.id,
      displayCode: out.promotedTask.displayCode,
      promotedTask: out.promotedTask,
    };
  }

  if (proposal.operation === 'memory.confirm') {
    const memoryId = String(proposal.targetId || p.memoryId || '');
    if (!memoryId) throw new Error('MEMORY_ID_REQUIRED');
    const mem = confirmMemory({
      memoryId,
      action: p.action === 'reject' ? 'reject' : 'confirm',
      editedContent: p.editedContent ? String(p.editedContent) : undefined,
    });
    return { memoryId: mem.id, confirmationStatus: mem.confirmationStatus };
  }

  if (proposal.operation === 'approval.request') {
    const capability = String(p.capability || p.action || 'approval.request');
    const snap =
      p.paramsSnapshot && typeof p.paramsSnapshot === 'object'
        ? (p.paramsSnapshot as Record<string, unknown>)
        : null;
    const rawPlanVersionId = p.planVersionId ?? snap?.planVersionId;
    const planVersionId = rawPlanVersionId ? String(rawPlanVersionId) : null;
    if (capability === 'schedule.lock' && planVersionId) {
      try {
        const committed = commitPlanVersion({
          planVersionId,
          lockAllocations: true,
          idempotencyKey: `cmd_${proposal.id}`,
        });
        broadcastSse('approval.approved', {
          approvalId: proposal.id,
          capability,
          targetId: proposal.targetId,
          planVersionId,
        });
        return {
          approved: true,
          approvalId: proposal.id,
          capability,
          planVersionId,
          allocatedCount: committed.allocations.length,
        };
      } catch {
        broadcastSse('approval.approved', {
          approvalId: proposal.id,
          capability,
          targetId: proposal.targetId,
          planVersionId,
          alreadyCommitted: true,
        });
        return {
          approved: true,
          approvalId: proposal.id,
          capability,
          planVersionId,
          alreadyCommitted: true,
        };
      }
    }
    broadcastSse('approval.approved', {
      approvalId: proposal.id,
      capability,
      targetId: proposal.targetId,
    });
    return {
      approved: true,
      approvalId: proposal.id,
      capability,
      targetId: proposal.targetId ?? null,
    };
  }

  if (proposal.operation === 'mcp_tool_call') {
    const toolName = typeof p.toolName === 'string' ? p.toolName.trim() : '';
    if (!toolName) throw new Error('MCP_TOOL_NAME_REQUIRED');
    const rawArgs =
      p.args && typeof p.args === 'object' && !Array.isArray(p.args)
        ? { ...(p.args as Record<string, unknown>) }
        : {};
    if (!rawArgs.idempotencyKey) {
      rawArgs.idempotencyKey = `cmd_${proposal.id}`;
    }
    const { invokeMcpTool } = await import('../../mcp/server.js');
    const out = await invokeMcpTool(toolName, rawArgs);
    return { toolName, ok: out.ok, data: out.data };
  }

  throw new Error(`UNSUPPORTED_PROPOSAL_OPERATION: ${proposal.operation}`);
}

/**
 * 审批通过并经 Domain Command Gateway 正式落库。
 * 严格遵循 v2.0 架构：审批接口只接收 decisionNote，禁止客户端篡改 payload。
 */
export async function approveProposal(proposalId: string, decisionNote = 'Approved by user') {
  const proposal = db.select().from(proposals).where(eq(proposals.id, proposalId)).get();
  if (!proposal) throw new Error(`PROPOSAL_NOT_FOUND: ${proposalId}`);
  if (proposal.operation === SCHEDULE_PLAN_OPERATION) {
    throw new Error('PLAN_VERSION_NOT_APPROVABLE');
  }

  if (proposal.status !== 'pending_approval') {
    throw new Error(`PROPOSAL_NOT_PENDING: status=${proposal.status}`);
  }

  const ts = nowIso();

  // 1. 过期检查
  if (proposal.expiresAt && Date.parse(proposal.expiresAt) <= Date.now()) {
    db.update(proposals)
      .set({ status: 'expired', updatedAt: ts })
      .where(eq(proposals.id, proposal.id))
      .run();
    throw new Error('PROPOSAL_EXPIRED');
  }

  // 2. payloadHash 完整性复核（防篡改）
  const recomputedHash = computePayloadHash(proposal.payloadJson);
  if (recomputedHash !== proposal.payloadHash) {
    db.update(proposals)
      .set({ status: 'stale', updatedAt: ts })
      .where(eq(proposals.id, proposal.id))
      .run();
    throw new Error('PROPOSAL_PAYLOAD_HASH_MISMATCH');
  }

  // 3. baseVersion 乐观锁预检（防并发漂移）
  if (proposal.baseVersion !== null && proposal.baseVersion !== undefined && proposal.targetId) {
    if (proposal.targetType === 'task') {
      const t = db.select().from(tasks).where(eq(tasks.id, proposal.targetId)).get();
      if (!t || t.version !== proposal.baseVersion) {
        db.update(proposals)
          .set({
            status: 'stale',
            decisionNote: `Version drift: expected ${proposal.baseVersion}, actual ${t?.version ?? 'missing'}`,
            updatedAt: ts,
          })
          .where(eq(proposals.id, proposal.id))
          .run();
        throw new Error(
          `PROPOSAL_STALE_VERSION: expected ${proposal.baseVersion}, actual ${t?.version ?? 'missing'}`
        );
      }
    } else if (proposal.targetType === 'goal') {
      const g = db.select().from(goals).where(eq(goals.id, proposal.targetId)).get();
      if (!g || g.version !== proposal.baseVersion) {
        db.update(proposals)
          .set({ status: 'stale', updatedAt: ts })
          .where(eq(proposals.id, proposal.id))
          .run();
        throw new Error(`PROPOSAL_STALE_VERSION: goal version mismatch`);
      }
    }
  }

  // 4. 经 Domain Command Gateway 正式执行写入，记录 execution_records
  const recId = `exr_${ulid()}`;
  let result: Record<string, unknown>;
  try {
    result = await executeDomainCommand(proposal);
  } catch (err) {
    const msg = (err as Error).message;
    db.insert(executionRecords)
      .values({
        id: recId,
        proposalId: proposal.id,
        operation: proposal.operation,
        targetType: proposal.targetType,
        targetId: proposal.targetId,
        status: 'failed',
        resultJson: null,
        errorMessage: msg,
        executedBy: 'domain_command_gateway',
        executedAt: ts,
      })
      .run();
    throw err;
  }

  db.transaction((tx) => {
    tx.insert(executionRecords)
      .values({
        id: recId,
        proposalId: proposal.id,
        operation: proposal.operation,
        targetType: proposal.targetType,
        targetId: String(result.taskId || result.goalId || proposal.targetId || ''),
        status: 'succeeded',
        resultJson: result,
        errorMessage: null,
        executedBy: 'domain_command_gateway',
        executedAt: ts,
      })
      .run();

    tx.update(proposals)
      .set({
        status: 'executed',
        decisionNote,
        decidedAt: ts,
        executedAt: ts,
        updatedAt: ts,
      })
      .where(eq(proposals.id, proposal.id))
      .run();

    if (proposal.operation === 'approval.request') {
      const payload = (proposal.payloadJson || {}) as Record<string, unknown>;
      const workerThreadId =
        typeof payload.workerThreadId === 'string' ? payload.workerThreadId : null;
      appendDomainEventTx(tx, {
        aggregateType: 'approval',
        aggregateId: proposal.id,
        aggregateVersion: 2,
        eventType: 'approval.approved',
        actorType: 'user',
        actorId: 'user',
        idempotencyKey: `prop_evt_${proposal.id}_approved`,
        payload: {
          approvalId: proposal.id,
          decision: 'approved',
          workerThreadId,
          targetId: proposal.targetId,
          userDecision: { decisionNote },
        },
      });
    }
  });

  const updated = db.select().from(proposals).where(eq(proposals.id, proposal.id)).get()!;
  const execRecord = db.select().from(executionRecords).where(eq(executionRecords.id, recId)).get()!;

  broadcastSse('proposal.executed', { proposal: updated, executionRecord: execRecord });

  if (onDecidedCallback) {
    await onDecidedCallback({
      proposalId: updated.id,
      workflowRunId: updated.workflowRunId || null,
      decision: 'approved',
      executionResult: result,
      decisionNote,
    });
  }

  return { proposal: updated, executionRecord: execRecord, result };
}

export async function rejectProposal(proposalId: string, decisionNote = 'Rejected by user') {
  const proposal = db.select().from(proposals).where(eq(proposals.id, proposalId)).get();
  if (!proposal) throw new Error(`PROPOSAL_NOT_FOUND: ${proposalId}`);
  if (proposal.operation === SCHEDULE_PLAN_OPERATION) {
    throw new Error('PLAN_VERSION_NOT_APPROVABLE');
  }
  if (proposal.status !== 'pending_approval') {
    throw new Error(`PROPOSAL_NOT_PENDING: status=${proposal.status}`);
  }

  const ts = nowIso();
  db.transaction((tx) => {
    tx.update(proposals)
      .set({
        status: 'rejected',
        decisionNote,
        decidedAt: ts,
        updatedAt: ts,
      })
      .where(eq(proposals.id, proposal.id))
      .run();

    if (proposal.operation === 'approval.request') {
      const payload = (proposal.payloadJson || {}) as Record<string, unknown>;
      const workerThreadId =
        typeof payload.workerThreadId === 'string' ? payload.workerThreadId : null;
      appendDomainEventTx(tx, {
        aggregateType: 'approval',
        aggregateId: proposal.id,
        aggregateVersion: 2,
        eventType: 'approval.rejected',
        actorType: 'user',
        actorId: 'user',
        idempotencyKey: `prop_evt_${proposal.id}_rejected`,
        payload: {
          approvalId: proposal.id,
          decision: 'rejected',
          workerThreadId,
          targetId: proposal.targetId,
          userDecision: { decisionNote },
        },
      });
    }
  });

  const updated = db.select().from(proposals).where(eq(proposals.id, proposal.id)).get()!;
  broadcastSse('proposal.rejected', { proposal: updated });
  if (updated.operation === 'approval.request') {
    broadcastSse('approval.rejected', {
      approvalId: updated.id,
      targetId: updated.targetId,
    });
  }

  if (onDecidedCallback) {
    await onDecidedCallback({
      proposalId: updated.id,
      workflowRunId: updated.workflowRunId || null,
      decision: 'rejected',
      decisionNote,
    });
  }

  return { proposal: updated };
}

export function markProposalsStaleByRunIds(runIds: string[]): number {
  if (runIds.length === 0) return 0;
  const ts = nowIso();
  const res = db
    .update(proposals)
    .set({ status: 'stale', decisionNote: 'Parent run cancelled', updatedAt: ts })
    .where(and(inArray(proposals.sourceRunId, runIds), eq(proposals.status, 'pending_approval')))
    .run();
  return res.changes;
}
