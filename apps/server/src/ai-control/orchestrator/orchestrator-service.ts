import { ulid } from 'ulid';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
  HarnessPrefsSchema,
  type HarnessPrefs,
  type UpdateHarnessPrefsInput,
} from '@workplatform/shared';
import {
  agentRuns,
  agentRunSnapshots,
  agentRunSteps,
  executorHandles,
  memories,
  runEvents,
} from '../../db/schema.js';
import { nowIso } from '../../config.js';
import { executorRegistry } from '../../ai-runtime/adapters/executor-registry.js';
import { registerExternalCliPathGetter } from '../../ai-runtime/adapters/external-cli-harness.adapter.js';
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
import { markApprovalsStaleByWorkerThreads } from '../../domain/approval-service.js';
import { interruptAgentRun } from '../../domain/runtime-run-service.js';
import { buildUserLiveBrief } from '../../domain/user-brief-service.js';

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
  workspaceDir?: string;
  metadata?: Record<string, unknown>;
}

const HARNESS_PREFS_ID = 'pref_default_harness';

export const DEFAULT_HARNESS_PREFS: HarnessPrefs = {
  defaultExternalExecutorId: 'agy-cli-harness',
  autoDispatchToCli: false,
  customAgyPath: null,
  customCodexPath: null,
};

export function getHarnessPrefs(): HarnessPrefs {
  const row = db.select().from(memories).where(eq(memories.id, HARNESS_PREFS_ID)).get();
  if (!row) return DEFAULT_HARNESS_PREFS;
  try {
    const parsed = HarnessPrefsSchema.safeParse(JSON.parse(row.content));
    if (parsed.success) return parsed.data;
  } catch {
    // Fallback to defaults if stored preference JSON is malformed.
  }
  return DEFAULT_HARNESS_PREFS;
}

export function updateHarnessPrefs(input: UpdateHarnessPrefsInput): HarnessPrefs {
  const current = getHarnessPrefs();
  const next = HarnessPrefsSchema.parse({
    ...current,
    ...input,
  });
  const ts = nowIso();
  const content = JSON.stringify(next);
  const existing = db.select().from(memories).where(eq(memories.id, HARNESS_PREFS_ID)).get();
  if (existing) {
    db.update(memories)
      .set({ content, confirmationStatus: 'system_pref', updatedAt: ts })
      .where(eq(memories.id, HARNESS_PREFS_ID))
      .run();
  } else {
    db.insert(memories)
      .values({
        id: HARNESS_PREFS_ID,
        workspaceId: 'default',
        scope: 'system_prefs',
        type: 'procedural',
        content,
        sourceType: 'user_harness_prefs',
        sourceId: null,
        confidence: 1.0,
        confirmationStatus: 'system_pref',
        supersedesMemoryId: null,
        sensitivity: 'normal',
        validFrom: ts,
        validUntil: null,
        createdAt: ts,
        updatedAt: ts,
      })
      .run();
  }
  return next;
}

registerExternalCliPathGetter('agy', () => getHarnessPrefs().customAgyPath);
registerExternalCliPathGetter('codex', () => getHarnessPrefs().customCodexPath);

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

  const onComplete = (runId: string, res: ExecutionResult) => {
    finalizeOrchestratedRun(runId, res);
  };

  executorRegistry.agyCliAdapter.setCallbacks({
    onEvent: makeOnEvent(executorRegistry.agyCliAdapter.id),
    onComplete,
  });
  executorRegistry.codexCliAdapter.setCallbacks({
    onEvent: makeOnEvent(executorRegistry.codexCliAdapter.id),
    onComplete,
  });
  executorRegistry.deepseekHarnessAdapter.setCallbacks({
    onEvent: makeOnEvent(executorRegistry.deepseekHarnessAdapter.id),
    onComplete,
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

  // 3. L2 执行器路由选择（external 未指定 ID 时优先遵循用户默认 CLI 偏好）
  const effectivePreferredExecutorId =
    cmd.preferredExecutorId ||
    (cmd.preferredExecutor === 'external'
      ? getHarnessPrefs().defaultExternalExecutorId
      : undefined);

  const routing = await selectExecutorForTask({
    preferredExecutor: cmd.preferredExecutor || 'auto',
    preferredExecutorId: effectivePreferredExecutorId,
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
  let injectedBriefMarkdown: string | undefined;
  const isExternalHarness =
    adapter.id === 'agy-cli-harness' ||
    adapter.id === 'codex-cli-harness' ||
    adapter.id === 'deepseek-coding-harness';
  if (isExternalHarness && typeof cmd.metadata?.userBriefMarkdown !== 'string') {
    try {
      injectedBriefMarkdown = buildUserLiveBrief().briefMarkdown;
    } catch {
      injectedBriefMarkdown = undefined;
    }
  }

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
      metadata: {
        ...(cmd.metadata || {}),
        ...(cmd.workspaceDir ? { workspaceDir: cmd.workspaceDir } : {}),
        ...(injectedBriefMarkdown ? { userBriefMarkdown: injectedBriefMarkdown } : {}),
      },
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
  } else {
    // Bridge runs initiated via legacy startAgentRun() directly to Python Worker interrupt signal.
    await interruptAgentRun({ runId, signal: 'steer', steeringNote: message });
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
  const staleApprovalsCount =
    affectedThreads.length > 0 ? markApprovalsStaleByWorkerThreads(affectedThreads) : 0;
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
    } else {
      await interruptAgentRun({ runId: r.id, signal: 'cancel', steeringNote: reason }).catch(
        () => {}
      );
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

  // 4) 归还未使用的预算预留（delegation 旁路已移除，正常流程预留在取消时兜底清理）
  if (affectedIds.length > 0) {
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
    childRuns,
    eventsCount: events.length,
    lastSeq: events.length > 0 ? events[events.length - 1].seq : 0,
  };
}

export function listUnifiedRuns(filter?: {
  limit?: number;
  status?: string;
  taskId?: string;
  executorId?: string;
}) {
  const conds = [];
  if (filter?.status) conds.push(eq(agentRuns.status, filter.status));
  if (filter?.taskId) conds.push(eq(agentRuns.taskId, filter.taskId));
  const limit = Math.min(Math.max(filter?.limit || 30, 1), 100);
  const rows = (
    conds.length > 0
      ? db
          .select()
          .from(agentRuns)
          .where(and(...conds))
          .orderBy(desc(agentRuns.startedAt))
          .limit(limit)
          .all()
      : db.select().from(agentRuns).orderBy(desc(agentRuns.startedAt)).limit(limit).all()
  );

  const out = rows
    .map((r) => {
      const executorId = r.executorId || 'builtin-python-langgraph';
      const eventsCount = db
        .select({ seq: runEvents.seq })
        .from(runEvents)
        .where(eq(runEvents.runId, r.id))
        .all().length;
      const stepsCount = db
        .select({ id: agentRunSteps.id })
        .from(agentRunSteps)
        .where(eq(agentRunSteps.runId, r.id))
        .all().length;
      return {
        id: r.id,
        threadId: r.threadId,
        agentId: r.agentId,
        taskId: r.taskId ?? null,
        sessionId: r.sessionId ?? null,
        executorId,
        status: r.status,
        mode: r.mode,
        prompt: r.prompt,
        summary: r.summary ?? null,
        errorMessage: r.errorMessage ?? null,
        stepCount: Math.max(r.stepCount, stepsCount),
        eventsCount,
        steerable: executorId === 'builtin-python-langgraph',
        startedAt: r.startedAt,
        finishedAt: r.finishedAt ?? null,
        updatedAt: r.updatedAt,
      };
    })
    .filter((r) => (!filter?.executorId ? true : r.executorId === filter.executorId));
  return out;
}

export function getUnifiedRunTimeline(runId: string) {
  const run = db.select().from(agentRuns).where(eq(agentRuns.id, runId)).get();
  if (!run) return null;

  const steps = db
    .select()
    .from(agentRunSteps)
    .where(eq(agentRunSteps.runId, runId))
    .orderBy(asc(agentRunSteps.stepNo))
    .all()
    .map((s) => ({
      id: s.id,
      source: 'step' as const,
      type: `step.${s.stepType}`,
      summary: s.summary,
      toolName: s.toolName ?? null,
      payload:
        s.inputJson || s.outputJson
          ? {
              ...(s.inputJson ? { input: s.inputJson } : {}),
              ...(s.outputJson ? { output: s.outputJson } : {}),
            }
          : null,
      timestamp: s.createdAt,
    }));

  const events = db
    .select()
    .from(runEvents)
    .where(eq(runEvents.runId, runId))
    .orderBy(asc(runEvents.seq))
    .all()
    .map((e) => ({
      id: e.eventId,
      source: 'event' as const,
      type: e.type,
      summary:
        typeof (e.payloadJson as Record<string, unknown>)?.summary === 'string'
          ? String((e.payloadJson as Record<string, unknown>).summary)
          : e.type,
      toolName:
        typeof (e.payloadJson as Record<string, unknown>)?.tool === 'string'
          ? String((e.payloadJson as Record<string, unknown>).tool)
          : typeof (e.payloadJson as Record<string, unknown>)?.toolName === 'string'
            ? String((e.payloadJson as Record<string, unknown>).toolName)
            : null,
      payload: (e.payloadJson as Record<string, unknown>) || null,
      timestamp: e.createdAt,
    }));

  return [...steps, ...events].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
}

export { listRunEventsAfter };
