import { ulid } from 'ulid';
import { and, asc, eq, gt } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { agentRuns, runEvents } from '../../db/schema.js';
import { nowIso } from '../../config.js';
import { broadcastSse } from '../../domain/events.js';

export type OsRunStatus =
  | 'queued'
  | 'preparing'
  | 'running'
  | 'waiting_for_user'
  | 'waiting_for_child'
  | 'waiting_for_approval'
  | 'recovering'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'timed_out';

export type ExecutorSyncState = 'idle' | 'attached' | 'executor_lost' | 'reconciling' | 'detached';

export const TERMINAL_RUN_STATUSES = new Set([
  'succeeded',
  'completed',
  'failed',
  'cancelled',
  'canceled',
  'timed_out',
]);

export interface TransitionRunInput {
  runId: string;
  toStatus: OsRunStatus;
  eventType: string;
  expectedVersion?: number;
  executorSyncState?: ExecutorSyncState;
  executorId?: string;
  summary?: string;
  errorMessage?: string;
  payload?: Record<string, unknown>;
}

export function appendRunEvent(input: {
  runId: string;
  rootRunId: string;
  type: string;
  payload?: Record<string, unknown>;
}) {
  const eventId = `revt_${ulid()}`;
  const createdAt = nowIso();

  const inserted = db
    .insert(runEvents)
    .values({
      eventId,
      runId: input.runId,
      rootRunId: input.rootRunId,
      type: input.type,
      payloadJson: input.payload || {},
      createdAt,
    })
    .returning()
    .get();

  broadcastSse('orchestrator.run_event', {
    seq: inserted.seq,
    eventId: inserted.eventId,
    runId: inserted.runId,
    rootRunId: inserted.rootRunId,
    type: inserted.type,
    payload: inserted.payloadJson,
    createdAt: inserted.createdAt,
  });

  return inserted;
}

/**
 * 单一 SQLite 事务内完成 CAS 乐观锁状态迁移 + 持久化 run_events(seq)，杜绝幽灵状态。
 */
export function transitionRunState(input: TransitionRunInput) {
  const ts = nowIso();
  const isTerminal = TERMINAL_RUN_STATUSES.has(input.toStatus);

  const outcome = db.transaction((tx) => {
    const current = tx.select().from(agentRuns).where(eq(agentRuns.id, input.runId)).get();
    if (!current) {
      throw new Error(`RUN_NOT_FOUND: ${input.runId}`);
    }
    if (input.expectedVersion !== undefined && current.version !== input.expectedVersion) {
      return { ok: false as const, reason: 'VERSION_CONFLICT', run: current };
    }
    if (TERMINAL_RUN_STATUSES.has(current.status) && current.status !== input.toStatus) {
      return { ok: false as const, reason: `ALREADY_TERMINAL:${current.status}`, run: current };
    }

    const nextVersion = (current.version || 1) + 1;
    const whereClause =
      input.expectedVersion !== undefined
        ? and(eq(agentRuns.id, current.id), eq(agentRuns.version, input.expectedVersion))
        : eq(agentRuns.id, current.id);

    const upd = tx
      .update(agentRuns)
      .set({
        status: input.toStatus,
        version: nextVersion,
        executorSyncState: input.executorSyncState ?? current.executorSyncState,
        executorId: input.executorId ?? current.executorId,
        summary: input.summary !== undefined ? input.summary : current.summary,
        errorMessage: input.errorMessage !== undefined ? input.errorMessage : current.errorMessage,
        finishedAt: isTerminal ? current.finishedAt || ts : current.finishedAt,
        updatedAt: ts,
      })
      .where(whereClause)
      .run();

    if (upd.changes === 0) {
      return { ok: false as const, reason: 'CAS_LOST', run: current };
    }

    const eventId = `revt_${ulid()}`;
    const rootRunId = current.rootRunId || current.id;
    const ev = tx
      .insert(runEvents)
      .values({
        eventId,
        runId: current.id,
        rootRunId,
        type: input.eventType,
        payloadJson: {
          fromStatus: current.status,
          toStatus: input.toStatus,
          version: nextVersion,
          executorSyncState: input.executorSyncState ?? current.executorSyncState,
          ...(input.payload || {}),
        },
        createdAt: ts,
      })
      .returning()
      .get();

    const updated = tx.select().from(agentRuns).where(eq(agentRuns.id, current.id)).get()!;
    return { ok: true as const, run: updated, event: ev };
  });

  if (outcome.ok && outcome.event) {
    broadcastSse('orchestrator.run_event', {
      seq: outcome.event.seq,
      eventId: outcome.event.eventId,
      runId: outcome.event.runId,
      rootRunId: outcome.event.rootRunId,
      type: outcome.event.type,
      payload: outcome.event.payloadJson,
      createdAt: outcome.event.createdAt,
    });
  }

  return outcome;
}

export function listRunEventsAfter(runId: string, cursorSeq = 0, limit = 200) {
  return db
    .select()
    .from(runEvents)
    .where(and(eq(runEvents.runId, runId), gt(runEvents.seq, cursorSeq)))
    .orderBy(asc(runEvents.seq))
    .limit(limit)
    .all();
}
