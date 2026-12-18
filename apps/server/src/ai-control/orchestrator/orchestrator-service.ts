import { ulid } from 'ulid';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
  agentRuns,
  agentRunSnapshots,
  approvals,
  delegations,
  executorHandles,
  runEvents,
} from '../../db/schema.js';
import { nowIso } from '../../config.js';
import { executorRegistry } from '../../ai-runtime/adapters/executor-registry.js';
import type {
  ExecutionEvent,
  ExecutionHandle,
  ExecutionResult,
  ExecutorIsolationLevel,
} from '../../ai-runtime/adapters/execution-adapter.js';
import { buildAndFreezeRunSnapshot } from './run-snapshot-builder.js';
import {
  issueCapabilityToken,
  revokeTokensByRootRunId,
  revokeTokensByRunId,
} from './capability-token-service.js';
import {
  appendRunEvent,
  listRunEventsAfter,
  TERMINAL_RUN_STATUSES,
  transitionRunState,
} from './run-state-machine.js';
import { selectExecutorForTask } from './execution-router.js';
import { markProposalsStaleByRunIds } from '../proposals/proposal-service.js';

export const MAX_DELEGATION_DEPTH = 2;
export const MAX_GLOBAL_ACTIVE_RUNS = 8;

export interface StartOrchestratedRunCommand {
  prompt: string;
  agentId?: string;
  teamId?: string;
  taskId?: string;
  sessionId?: string;
  workflowRunId?: string;
  parentRunId?: string;
  rootRunId?: string;
  depth?: number;
  mode?: string;
  priority?: number;
  preferredExecutor?: 'builtin' | 'external' | 'auto';
  preferredExecutorId?: string;
  requiredIsolation?: ExecutorIsolationLevel;
  heavyTask?: boolean;
  allowedToolsOverride?: string[];
  skillRefsOverride?: string[];
  memoryScope?: string[];
  artifactRefs?: string[];
  reviewerIsolated?: boolean;
  budget?: {
    maxTokens?: number;
    maxCost?: number;
    maxSteps?: number;
  };
  deadlineAt?: string;
  idempotencyKey?: string;
  metadata?: Record<string, unknown>;
}

export interface DelegateRunCommand {
  parentRunId: string;
  idempotencyKey: string;
  mode: 'worker' | 'reviewer' | 'parallel_branch';
  agentId: string;
  objective: string;
  allowedTools?: string[];
  skillRefs?: string[];
  memoryScope?: string[];
  artifactRefs?: string[];
  preferredExecutor?: 'builtin' | 'external' | 'auto';
  requiredIsolation?: ExecutorIsolationLevel;
  budgetReservation: {
    maxTokens?: number;
    maxCost?: number;
    maxSteps?: number;
  };
  joinGroupId?: string;
  metadata?: Record<string, unknown>;
}

let hooksBound = false;

function ensureAdapterHooks() {
  if (hooksBound) return;
  hooksBound = true;

  const makeOnEvent = (executorId: string) => (runId: string, ev: ExecutionEvent) => {
    const run = db.select().from(agentRuns).where(eq(agentRuns.id, runId)).get();
    if (!run) return;
    const ts = nowIso();
    db.update(executorHandles)
      .set({
        lastExternalCursor: ev.cursor,
        lastHeartbeatAt: ts,
        updatedAt: ts,
      })
      .where(and(eq(executorHandles.runId, runId), eq(executorHandles.executorId, executorId)))
      .run();

    appendRunEvent({
      runId: run.id,
      rootRunId: run.rootRunId || run.id,
      type: ev.type,
      payload: {
        cursor: ev.cursor,
        summary: ev.summary,
        ...(ev.payload || {}),
      },
    });
  };

  executorRegistry.mockExternalAdapter.setCallbacks({
    onEvent: makeOnEvent(executorRegistry.mockExternalAdapter.id),
    onComplete: (runId: string, res: ExecutionResult) => {
      finalizeOrchestratedRun(runId, res);
    },
  });

  executorRegistry.localProcessAdapter.setCallbacks({
    onEvent: makeOnEvent(executorRegistry.localProcessAdapter.id),
    onComplete: (runId: string, res: ExecutionResult) => {
      finalizeOrchestratedRun(runId, res);
    },
  });

  executorRegistry.deepseekHarnessAdapter.setCallbacks({
    onEvent: makeOnEvent(executorRegistry.deepseekHarnessAdapter.id),
    onComplete: (runId: string, res: ExecutionResult) => {
      finalizeOrchestratedRun(runId, res);
    },
  });
}

function finalizeOrchestratedRun(runId: string, res: ExecutionResult) {
  const run = db.select().from(agentRuns).where(eq(agentRuns.id, runId)).get();
  if (!run || TERMINAL_RUN_STATUSES.has(run.status)) return;

  const ts = nowIso();
  const toStatus =
    res.status === 'succeeded' ? 'succeeded' : res.status === 'cancelled' ? 'cancelled' : 'failed';

  db.update(agentRuns)
    .set({
      budgetUsedJson: {
        promptTokens: res.usage.promptTokens,
        completionTokens: res.usage.completionTokens,
        estimatedCost: res.usage.estimatedCost,
        stepsUsed: res.usage.stepsUsed,
      },
      stepCount: Math.max(run.stepCount, res.usage.stepsUsed),
      updatedAt: ts,
    })
    .where(eq(agentRuns.id, runId))
    .run();

  if (run.executorId) {
    db.update(executorHandles)
      .set({
        status: toStatus === 'succeeded' ? 'completed' : toStatus,
        updatedAt: ts,
      })
      .where(and(eq(executorHandles.runId, runId), eq(executorHandles.executorId, run.executorId)))
      .run();
    executorRegistry.decrementActive(run.executorId);
    executorRegistry.recordOutcome(run.executorId, toStatus === 'succeeded');
  }

  revokeTokensByRunId(runId);

  transitionRunState({
    runId,
    toStatus,
    eventType:
      toStatus === 'succeeded'
        ? 'run.completed'
        : toStatus === 'cancelled'
          ? 'run.cancelled'
          : 'run.failed',
    executorSyncState: 'detached',
    summary: res.summary,
    errorMessage: res.error?.message,
    payload: {
      usage: res.usage,
      artifactsCount: res.artifacts.length,
      evidenceCount: res.evidence.length,
      structuredOutput: res.structuredOutput || null,
    },
  });

  settleDelegationForChild(runId, res);
}

function settleDelegationForChild(childRunId: string, res: ExecutionResult) {
  const del = db.select().from(delegations).where(eq(delegations.childRunId, childRunId)).get();
  if (!del || del.status === 'completed' || del.status === 'cancelled') return;

  const ts = nowIso();
  const actualTokens = res.usage.promptTokens + res.usage.completionTokens;
  const actualCost = res.usage.estimatedCost;
  const reservedTokens = del.reservedBudgetJson?.maxTokens || 0;
  const reservedCost = del.reservedBudgetJson?.maxCost || 0;

  db.transaction((tx) => {
    tx.update(delegations)
      .set({
        status: res.status === 'succeeded' ? 'completed' : res.status === 'cancelled' ? 'cancelled' : 'failed',
        resultJson: {
          status: res.status,
          summary: res.summary,
          structuredOutput: res.structuredOutput || null,
          artifacts: res.artifacts,
          evidence: res.evidence,
          usage: res.usage,
        },
        settledBudgetJson: {
          promptTokens: res.usage.promptTokens,
          completionTokens: res.usage.completionTokens,
          estimatedCost: actualCost,
          stepsUsed: res.usage.stepsUsed,
        },
        updatedAt: ts,
      })
      .where(eq(delegations.id, del.id))
      .run();

    // 预算双阶段账本 Settle：扣除预留，核销真实消耗，差额自动返还父 Run 可用池
    const parent = tx.select().from(agentRuns).where(eq(agentRuns.id, del.parentRunId)).get();
    if (parent) {
      const prevRes = parent.budgetReservedJson || { tokens: 0, cost: 0 };
      const prevUsed = parent.budgetUsedJson || {
        promptTokens: 0,
        completionTokens: 0,
        estimatedCost: 0,
        stepsUsed: 0,
      };
      tx.update(agentRuns)
        .set({
          budgetReservedJson: {
            tokens: Math.max(0, prevRes.tokens - reservedTokens),
            cost: Number(Math.max(0, prevRes.cost - reservedCost).toFixed(6)),
          },
          budgetUsedJson: {
            promptTokens: prevUsed.promptTokens + res.usage.promptTokens,
            completionTokens: prevUsed.completionTokens + res.usage.completionTokens,
            estimatedCost: Number((prevUsed.estimatedCost + actualCost).toFixed(6)),
            stepsUsed: prevUsed.stepsUsed + res.usage.stepsUsed,
          },
          updatedAt: ts,
        })
        .where(eq(agentRuns.id, parent.id))
        .run();
    }
  });

  const parent = db.select().from(agentRuns).where(eq(agentRuns.id, del.parentRunId)).get();
  if (parent) {
    appendRunEvent({
      runId: parent.id,
      rootRunId: parent.rootRunId || parent.id,
      type: 'child_run.completed',
      payload: {
        delegationId: del.id,
        childRunId,
        status: res.status,
        reservedTokens,
        actualTokens,
        refundedTokens: Math.max(0, reservedTokens - actualTokens),
      },
    });
  }
}

export async function startOrchestratedRun(cmd: StartOrchestratedRunCommand) {
  ensureAdapterHooks();

  // 幂等性检查
  if (cmd.idempotencyKey) {
    const existing = db
      .select()
      .from(agentRuns)
      .where(eq(agentRuns.idempotencyKey, cmd.idempotencyKey))
      .get();
    if (existing) {
      const snapshot = db
        .select()
        .from(agentRunSnapshots)
        .where(eq(agentRunSnapshots.runId, existing.id))
        .get();
      return {
        run: existing,
        snapshot,
        deduplicated: true,
      };
    }
  }

  const ts = nowIso();
  const runId = `run_${ulid()}`;
  const threadId = `rt_${runId}`;
  const rootRunId = cmd.rootRunId || cmd.parentRunId || runId;
  const agentId = cmd.agentId || 'general_executor_agent';
  const traceId = `trc_${ulid()}`;

  const budgetLimit = {
    maxTokens: cmd.budget?.maxTokens ?? 60_000,
    maxCost: cmd.budget?.maxCost ?? 0.5,
    maxSteps: cmd.budget?.maxSteps ?? 12,
  };

  // 1. 插入 queued 状态 Run
  db.insert(agentRuns)
    .values({
      id: runId,
      threadId,
      rootRunId,
      parentRunId: cmd.parentRunId || null,
      workflowRunId: cmd.workflowRunId || null,
      snapshotId: null,
      sessionId: cmd.sessionId || null,
      taskId: cmd.taskId || null,
      agentId,
      teamId: cmd.teamId || null,
      mode: cmd.mode || 'single',
      prompt: cmd.prompt,
      status: 'queued',
      executorSyncState: 'idle',
      executorId: null,
      priority: cmd.priority ?? (cmd.parentRunId ? 60 : 80),
      depth: cmd.depth ?? 0,
      budgetLimitJson: budgetLimit,
      budgetReservedJson: { tokens: 0, cost: 0 },
      budgetUsedJson: { promptTokens: 0, completionTokens: 0, estimatedCost: 0, stepsUsed: 0 },
      deadlineAt: cmd.deadlineAt || null,
      version: 1,
      idempotencyKey: cmd.idempotencyKey || null,
      traceId,
      controlSignal: 'none',
      steeringNote: null,
      stepCount: 0,
      maxSteps: budgetLimit.maxSteps,
      summary: null,
      errorMessage: null,
      metaJson: cmd.metadata || {},
      startedAt: ts,
      finishedAt: null,
      updatedAt: ts,
    })
    .run();

  // 2. 冻结不可变 AgentRunSnapshot
  const snapshot = buildAndFreezeRunSnapshot({
    runId,
    agentId,
    preferredExecutor: cmd.preferredExecutor || 'auto',
    allowedToolsOverride: cmd.allowedToolsOverride,
    skillRefsOverride: cmd.skillRefsOverride,
    taskId: cmd.taskId,
    sessionId: cmd.sessionId,
    memoryScope: cmd.memoryScope,
    artifactRefs: cmd.artifactRefs,
    reviewerIsolated: cmd.reviewerIsolated,
    maxSteps: budgetLimit.maxSteps,
    tokenBudget: budgetLimit.maxTokens,
    costBudget: budgetLimit.maxCost,
  });

  db.update(agentRuns)
    .set({ snapshotId: snapshot.snapshotId, updatedAt: nowIso() })
    .where(eq(agentRuns.id, runId))
    .run();

  appendRunEvent({
    runId,
    rootRunId,
    type: 'run.created',
    payload: {
      agentId,
      snapshotId: snapshot.snapshotId,
      promptHash: snapshot.promptHash,
      preferredExecutor: cmd.preferredExecutor || 'auto',
      depth: cmd.depth ?? 0,
    },
  });

  // 3. L2 执行器路由选择
  const routing = await selectExecutorForTask({
    preferredExecutor: cmd.preferredExecutor || 'auto',
    preferredExecutorId: cmd.preferredExecutorId,
    requiredIsolation: cmd.requiredIsolation,
    heavyTask: cmd.heavyTask,
    fallbackToBuiltin: !cmd.preferredExecutorId && cmd.preferredExecutor !== 'external',
  });

  if (!routing) {
    transitionRunState({
      runId,
      toStatus: 'failed',
      eventType: 'run.failed',
      errorMessage: 'NO_ELIGIBLE_EXECUTOR',
    });
    throw new Error('NO_ELIGIBLE_EXECUTOR');
  }

  const adapter = executorRegistry.get(routing.selected.id)!;

  // 4. 短事务 CAS：queued -> preparing
  const prep = transitionRunState({
    runId,
    expectedVersion: 1,
    toStatus: 'preparing',
    eventType: 'run.preparing',
    executorId: adapter.id,
    payload: {
      executorId: adapter.id,
      routingScore: routing.score,
      candidates: routing.candidates,
    },
  });
  if (!prep.ok) {
    throw new Error(`CAS_PREPARE_FAILED: ${prep.reason}`);
  }

  // 5. 签发短期最小权限 Capability Token
  const capToken = issueCapabilityToken({
    runId,
    rootRunId,
    executorId: adapter.id,
    allowedTools: snapshot.allowedTools,
    workspaceDir: `runs/${runId}`,
    artifactWritePrefix: `artifacts/${runId}/`,
    ttlSeconds: 900,
  });

  // 6. 事务外调用 ExecutionAdapter.start()
  executorRegistry.incrementActive(adapter.id);
  let handle: ExecutionHandle;
  try {
    handle = await adapter.start({
      runId,
      threadId,
      rootRunId,
      parentRunId: cmd.parentRunId || null,
      sessionId: cmd.sessionId || null,
      taskId: cmd.taskId || null,
      teamId: cmd.teamId || null,
      mode: cmd.mode || 'single',
      prompt: cmd.prompt,
      maxSteps: budgetLimit.maxSteps,
      snapshot,
      capabilityToken: capToken,
      budget: budgetLimit,
      metadata: cmd.metadata,
    });
  } catch (err) {
    executorRegistry.decrementActive(adapter.id);
    executorRegistry.recordOutcome(adapter.id, false);
    revokeTokensByRunId(runId);
    transitionRunState({
      runId,
      toStatus: 'failed',
      eventType: 'run.failed',
      errorMessage: (err as Error).message,
    });
    throw err;
  }

  // 7. 事务内持久化 executor_handles 并迁移 preparing -> running
  const handleId = `hdl_${ulid()}`;
  const now = nowIso();
  db.insert(executorHandles)
    .values({
      id: handleId,
      runId,
      executorId: adapter.id,
      externalRefId: handle.externalRefId,
      lastExternalCursor: '0',
      lastHeartbeatAt: now,
      status: 'active',
      metaJson: handle.meta || {},
      createdAt: now,
      updatedAt: now,
    })
    .run();

  const started = transitionRunState({
    runId,
    expectedVersion: prep.run.version,
    toStatus: 'running',
    eventType: 'run.started',
    executorSyncState: 'attached',
    executorId: adapter.id,
    payload: {
      executorId: adapter.id,
      externalRefId: handle.externalRefId,
      capabilityTokenJti: capToken.jti,
    },
  });

  return {
    run: started.run,
    snapshot,
    routing,
    handle,
    capabilityToken: {
      jti: capToken.jti,
      token: capToken.token,
      expiresAt: capToken.expiresAt,
      allowedTools: capToken.allowedTools,
    },
    deduplicated: false,
  };
}

/**
 * 委派协议：严格执行 4 项安全与治理不变量
 * 1) 深度硬熔断 (MAX_DELEGATION_DEPTH = 2)
 * 2) 权限单调递减 (requested ∩ childAllowlist ∩ parentEffectiveTools)
 * 3) Reviewer 强制上下文隔离
 * 4) 预算双阶段账本 (Reserve -> Settle)
 */
export async function delegateOrchestratedRun(cmd: DelegateRunCommand) {
  ensureAdapterHooks();

  const parent = db.select().from(agentRuns).where(eq(agentRuns.id, cmd.parentRunId)).get();
  if (!parent) throw new Error(`PARENT_RUN_NOT_FOUND: ${cmd.parentRunId}`);
  if (TERMINAL_RUN_STATUSES.has(parent.status)) {
    throw new Error(`PARENT_RUN_TERMINAL: ${parent.status}`);
  }

  // 幂等检查
  const existingDel = db
    .select()
    .from(delegations)
    .where(
      and(
        eq(delegations.parentRunId, cmd.parentRunId),
        eq(delegations.idempotencyKey, cmd.idempotencyKey)
      )
    )
    .get();
  if (existingDel) {
    return { delegation: existingDel, deduplicated: true };
  }

  // 不变量 1：深度硬熔断
  const nextDepth = (parent.depth || 0) + 1;
  if (nextDepth > MAX_DELEGATION_DEPTH) {
    throw new Error(
      `DELEGATION_DEPTH_EXCEEDED: depth ${nextDepth} exceeds limit ${MAX_DELEGATION_DEPTH}`
    );
  }

  // 不变量 2：权限单调递减
  const parentSnapshot = db
    .select()
    .from(agentRunSnapshots)
    .where(eq(agentRunSnapshots.runId, parent.id))
    .get();
  const parentTools = parentSnapshot?.toolsJson || [];
  const requestedTools = cmd.allowedTools && cmd.allowedTools.length > 0 ? cmd.allowedTools : parentTools;
  const attenuatedTools =
    parentTools.length > 0
      ? requestedTools.filter((t) => parentTools.includes(t))
      : requestedTools;

  // 不变量 3：预算 Reserve 检查与原子预扣
  const reserveTokens = cmd.budgetReservation.maxTokens ?? 10_000;
  const reserveCost = cmd.budgetReservation.maxCost ?? 0.1;
  const parentLimitTokens = parent.budgetLimitJson?.maxTokens ?? 60_000;
  const parentLimitCost = parent.budgetLimitJson?.maxCost ?? 0.5;
  const usedTokens =
    (parent.budgetUsedJson?.promptTokens || 0) + (parent.budgetUsedJson?.completionTokens || 0);
  const usedCost = parent.budgetUsedJson?.estimatedCost || 0;
  const reservedTokens = parent.budgetReservedJson?.tokens || 0;
  const reservedCost = parent.budgetReservedJson?.cost || 0;

  const remainingTokens = parentLimitTokens - usedTokens - reservedTokens;
  const remainingCost = Number((parentLimitCost - usedCost - reservedCost).toFixed(6));

  if (reserveTokens > remainingTokens || reserveCost > remainingCost) {
    throw new Error(
      `BUDGET_INSUFFICIENT: requested (${reserveTokens} tokens / $${reserveCost}) exceeds remaining (${remainingTokens} tokens / $${remainingCost})`
    );
  }

  const delId = `del_${ulid()}`;
  const ts = nowIso();

  // 事务内预扣父预算 + 写入 delegations(admitted)
  db.transaction((tx) => {
    tx.update(agentRuns)
      .set({
        budgetReservedJson: {
          tokens: reservedTokens + reserveTokens,
          cost: Number((reservedCost + reserveCost).toFixed(6)),
        },
        updatedAt: ts,
      })
      .where(eq(agentRuns.id, parent.id))
      .run();

    tx.insert(delegations)
      .values({
        id: delId,
        parentRunId: parent.id,
        childRunId: null,
        idempotencyKey: cmd.idempotencyKey,
        mode: cmd.mode,
        status: 'admitted',
        joinGroupId: cmd.joinGroupId || null,
        requestJson: {
          agentId: cmd.agentId,
          objective: cmd.objective,
          requestedTools,
          attenuatedTools,
          reviewerIsolated: cmd.mode === 'reviewer',
        },
        resultJson: null,
        reservedBudgetJson: {
          maxTokens: reserveTokens,
          maxCost: reserveCost,
          maxSteps: cmd.budgetReservation.maxSteps ?? 6,
        },
        settledBudgetJson: null,
        createdAt: ts,
        updatedAt: ts,
      })
      .run();
  });

  // 不变量 4：Reviewer 强制上下文隔离（只给 artifactRefs，不继承主对话 session）
  const isReviewer = cmd.mode === 'reviewer';
  const childResult = await startOrchestratedRun({
    prompt: cmd.objective,
    agentId: cmd.agentId,
    taskId: parent.taskId || undefined,
    sessionId: isReviewer ? undefined : parent.sessionId || undefined,
    workflowRunId: parent.workflowRunId || undefined,
    parentRunId: parent.id,
    rootRunId: parent.rootRunId || parent.id,
    depth: nextDepth,
    mode: cmd.mode,
    priority: 60,
    preferredExecutor: cmd.preferredExecutor || 'external',
    requiredIsolation: cmd.requiredIsolation,
    allowedToolsOverride: attenuatedTools,
    skillRefsOverride: cmd.skillRefs,
    memoryScope: isReviewer ? ['review-isolated'] : cmd.memoryScope || ['global'],
    artifactRefs: cmd.artifactRefs || [],
    reviewerIsolated: isReviewer,
    budget: {
      maxTokens: reserveTokens,
      maxCost: reserveCost,
      maxSteps: cmd.budgetReservation.maxSteps ?? 6,
    },
    metadata: {
      ...(cmd.metadata || {}),
      delegationId: delId,
      delegationMode: cmd.mode,
    },
  });

  db.update(delegations)
    .set({
      childRunId: childResult.run.id,
      status: 'running',
      updatedAt: nowIso(),
    })
    .where(eq(delegations.id, delId))
    .run();

  appendRunEvent({
    runId: parent.id,
    rootRunId: parent.rootRunId || parent.id,
    type: 'agent.delegated',
    payload: {
      delegationId: delId,
      childRunId: childResult.run.id,
      mode: cmd.mode,
      attenuatedTools,
      reservedTokens: reserveTokens,
      reviewerIsolated: isReviewer,
    },
  });

  const updatedDel = db.select().from(delegations).where(eq(delegations.id, delId)).get()!;
  return {
    delegation: updatedDel,
    childRun: childResult.run,
    childSnapshot: childResult.snapshot,
    attenuatedTools,
    deduplicated: false,
  };
}

export async function steerOrchestratedRun(runId: string, message: string) {
  const run = db.select().from(agentRuns).where(eq(agentRuns.id, runId)).get();
  if (!run) throw new Error(`RUN_NOT_FOUND: ${runId}`);
  if (TERMINAL_RUN_STATUSES.has(run.status)) {
    throw new Error(`RUN_ALREADY_TERMINAL: ${run.status}`);
  }

  const handleRow = db.select().from(executorHandles).where(eq(executorHandles.runId, runId)).get();
  if (handleRow) {
    const adapter = executorRegistry.get(handleRow.executorId);
    if (adapter) {
      await adapter.steer(
        {
          executorId: handleRow.executorId,
          externalRefId: handleRow.externalRefId,
          runId,
          startedAt: handleRow.createdAt,
        },
        message
      );
    }
  }

  const ts = nowIso();
  db.update(agentRuns)
    .set({ controlSignal: 'steer', steeringNote: message, updatedAt: ts })
    .where(eq(agentRuns.id, runId))
    .run();

  const ev = appendRunEvent({
    runId: run.id,
    rootRunId: run.rootRunId || run.id,
    type: 'run.steered',
    payload: { message },
  });

  return { ok: true, runId, event: ev };
}

/**
 * 级联取消收敛：
 * 1) 瞬时吊销 rootRunId 下所有 capability_tokens
 * 2) 失效关联的 pending approvals (status -> stale)
 * 3) 广度优先将当前 Run 与所有未终结后代子 Run 置为 cancelled，并调用 adapter.cancel()
 * 4) 归还未结算委派的预留预算
 */
export async function cancelOrchestratedRun(runId: string, reason = 'Cancelled by user') {
  const rootTarget = db.select().from(agentRuns).where(eq(agentRuns.id, runId)).get();
  if (!rootTarget) throw new Error(`RUN_NOT_FOUND: ${runId}`);

  // 收集自身与所有后代子 Run（BFS）
  const affectedRuns: Array<typeof agentRuns.$inferSelect> = [rootTarget];
  const queue = [rootTarget.id];
  while (queue.length > 0) {
    const curId = queue.shift()!;
    const children = db.select().from(agentRuns).where(eq(agentRuns.parentRunId, curId)).all();
    for (const c of children) {
      affectedRuns.push(c);
      queue.push(c.id);
    }
  }

  const affectedIds = affectedRuns.map((r) => r.id);
  const affectedThreads = affectedRuns.map((r) => r.threadId);
  const ts = nowIso();

  // 1) 瞬时吊销相关 Capability Tokens
  let revokedTokensCount = 0;
  if (!rootTarget.parentRunId) {
    revokedTokensCount = revokeTokensByRootRunId(rootTarget.rootRunId || rootTarget.id);
  } else {
    for (const id of affectedIds) {
      revokedTokensCount += revokeTokensByRunId(id);
    }
  }

  // 2) 失效未决 Approvals 与 Proposals（防止取消后误点审批生效）
  let staleApprovalsCount = 0;
  if (affectedThreads.length > 0) {
    const res = db
      .update(approvals)
      .set({ status: 'stale', updatedAt: ts })
      .where(and(inArray(approvals.workerThreadId, affectedThreads), eq(approvals.status, 'pending')))
      .run();
    staleApprovalsCount = res.changes;
  }
  const staleProposalsCount = markProposalsStaleByRunIds(affectedIds);

  // 3) 级联取消所有未终结 Run，并通知外部/内置 Adapter
  const cancelledIds: string[] = [];
  for (const r of affectedRuns) {
    if (TERMINAL_RUN_STATUSES.has(r.status)) continue;
    const handleRow = db.select().from(executorHandles).where(eq(executorHandles.runId, r.id)).get();
    if (handleRow) {
      const adapter = executorRegistry.get(handleRow.executorId);
      if (adapter) {
        await adapter.cancel({
          executorId: handleRow.executorId,
          externalRefId: handleRow.externalRefId,
          runId: r.id,
          startedAt: handleRow.createdAt,
        });
      }
      db.update(executorHandles)
        .set({ status: 'cancelled', updatedAt: ts })
        .where(eq(executorHandles.id, handleRow.id))
        .run();
      executorRegistry.decrementActive(handleRow.executorId);
    }

    transitionRunState({
      runId: r.id,
      toStatus: 'cancelled',
      eventType: 'run.cancelled',
      executorSyncState: 'detached',
      summary: reason,
      payload: { reason, cascadeFrom: runId },
    });
    cancelledIds.push(r.id);
  }

  // 4) 清理未结算的 delegations 并归还预留预算
  if (affectedIds.length > 0) {
    db.update(delegations)
      .set({ status: 'cancelled', updatedAt: ts })
      .where(inArray(delegations.childRunId, affectedIds))
      .run();

    db.update(agentRuns)
      .set({ budgetReservedJson: { tokens: 0, cost: 0 }, updatedAt: ts })
      .where(inArray(agentRuns.id, affectedIds))
      .run();
  }

  return {
    ok: true,
    rootTargetId: runId,
    cancelledRunIds: cancelledIds,
    revokedTokensCount,
    staleApprovalsCount,
    staleProposalsCount,
  };
}

/**
 * 外部执行器断连对账（Reconciliation）：
 * executor_lost -> reconciling -> 拉取远端状态与增量游标事件 -> 恢复 running 或直接收口 succeeded/failed。
 */
export async function reconcileOrchestratedRun(runId: string, simulateLostFirst = false) {
  const run = db.select().from(agentRuns).where(eq(agentRuns.id, runId)).get();
  if (!run) throw new Error(`RUN_NOT_FOUND: ${runId}`);

  const handleRow = db.select().from(executorHandles).where(eq(executorHandles.runId, runId)).get();
  if (!handleRow) {
    throw new Error(`EXECUTOR_HANDLE_NOT_FOUND: ${runId}`);
  }
  const adapter = executorRegistry.get(handleRow.executorId);
  if (!adapter) {
    throw new Error(`EXECUTOR_NOT_REGISTERED: ${handleRow.executorId}`);
  }

  const handle: ExecutionHandle = {
    executorId: handleRow.executorId,
    externalRefId: handleRow.externalRefId,
    runId: run.id,
    startedAt: handleRow.createdAt,
  };

  // 可选：测试模式下先显式进入 recovering + executor_lost
  if (simulateLostFirst && !TERMINAL_RUN_STATUSES.has(run.status)) {
    transitionRunState({
      runId,
      toStatus: 'recovering',
      eventType: 'run.executor_lost',
      executorSyncState: 'executor_lost',
      payload: { externalRefId: handle.externalRefId },
    });
  }

  const ts = nowIso();
  db.update(agentRuns)
    .set({ executorSyncState: 'reconciling', updatedAt: ts })
    .where(eq(agentRuns.id, runId))
    .run();

  const remoteStatus = await adapter.getStatus(handle);
  const missedEvents = await adapter.getEvents(handle, handleRow.lastExternalCursor || '0');

  let lastCursor = handleRow.lastExternalCursor || '0';
  for (const ev of missedEvents) {
    appendRunEvent({
      runId: run.id,
      rootRunId: run.rootRunId || run.id,
      type: ev.type,
      payload: {
        reconciled: true,
        cursor: ev.cursor,
        summary: ev.summary,
        ...(ev.payload || {}),
      },
    });
    lastCursor = ev.cursor;
  }

  db.update(executorHandles)
    .set({
      lastExternalCursor: lastCursor,
      lastHeartbeatAt: nowIso(),
      updatedAt: nowIso(),
    })
    .where(eq(executorHandles.id, handleRow.id))
    .run();

  if (remoteStatus.state === 'completed') {
    const result = await adapter.collectResult(handle);
    finalizeOrchestratedRun(runId, result);
    return {
      outcome: 'reconcile_found_succeeded',
      replayedEvents: missedEvents.length,
      lastCursor,
      run: db.select().from(agentRuns).where(eq(agentRuns.id, runId)).get(),
    };
  }

  if (remoteStatus.state === 'running') {
    const recovered = transitionRunState({
      runId,
      toStatus: 'running',
      eventType: 'run.recovered',
      executorSyncState: 'attached',
      payload: { replayedEvents: missedEvents.length, lastCursor },
    });
    return {
      outcome: 'reconcile_resumed',
      replayedEvents: missedEvents.length,
      lastCursor,
      run: recovered.run,
    };
  }

  if (remoteStatus.state === 'cancelled') {
    const res = await adapter.collectResult(handle);
    finalizeOrchestratedRun(runId, { ...res, status: 'cancelled' });
    return {
      outcome: 'reconcile_found_cancelled',
      replayedEvents: missedEvents.length,
      lastCursor,
      run: db.select().from(agentRuns).where(eq(agentRuns.id, runId)).get(),
    };
  }

  transitionRunState({
    runId,
    toStatus: 'failed',
    eventType: 'run.failed',
    executorSyncState: 'detached',
    errorMessage: 'RECONCILE_NEEDS_MANUAL_INTERVENTION',
    payload: { remoteStatus },
  });
  return {
    outcome: 'reconcile_unrecoverable',
    replayedEvents: missedEvents.length,
    lastCursor,
    run: db.select().from(agentRuns).where(eq(agentRuns.id, runId)).get(),
  };
}

export function getOrchestratedRunTree(runId: string) {
  const run = db.select().from(agentRuns).where(eq(agentRuns.id, runId)).get();
  if (!run) return null;

  const snapshot = db
    .select()
    .from(agentRunSnapshots)
    .where(eq(agentRunSnapshots.runId, run.id))
    .get();
  const handle = db.select().from(executorHandles).where(eq(executorHandles.runId, run.id)).get();
  const childRuns = db
    .select()
    .from(agentRuns)
    .where(eq(agentRuns.parentRunId, run.id))
    .orderBy(asc(agentRuns.startedAt))
    .all();
  const delList = db
    .select()
    .from(delegations)
    .where(eq(delegations.parentRunId, run.id))
    .orderBy(asc(delegations.createdAt))
    .all();
  const events = db
    .select()
    .from(runEvents)
    .where(eq(runEvents.runId, run.id))
    .orderBy(asc(runEvents.seq))
    .all();

  return {
    run,
    snapshot: snapshot || null,
    executorHandle: handle || null,
    delegations: delList,
    childRuns,
    eventsCount: events.length,
    lastSeq: events.length > 0 ? events[events.length - 1].seq : 0,
  };
}

export { listRunEventsAfter };
