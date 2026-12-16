import { ulid } from 'ulid';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { jobs } from '../db/schema.js';
import { nowIso } from '../config.js';
import { appendDomainEventTx, broadcastSse } from './events.js';

export function listJobs(taskId?: string, sessionId?: string) {
  const all = db.select().from(jobs).orderBy(desc(jobs.createdAt)).all();
  return all.filter((j) => {
    if (taskId && j.taskId !== taskId) return false;
    if (sessionId && j.sessionId !== sessionId) return false;
    return true;
  });
}

export function getJob(jobId: string) {
  return db.select().from(jobs).where(eq(jobs.id, jobId)).get() || null;
}

export function submitJob(input: {
  taskId?: string;
  sessionId?: string;
  jobType: string;
  params: Record<string, unknown>;
  onCompleteEvent?: string;
  onFailedEvent?: string;
  idempotencyKey?: string;
}) {
  const id = `job_${ulid()}`;
  const ts = nowIso();

  const row = db.transaction((tx) => {
    tx.insert(jobs)
      .values({
        id,
        taskId: input.taskId || null,
        sessionId: input.sessionId || null,
        jobType: input.jobType,
        status: 'queued',
        progress: 0,
        paramsJson: input.params,
        onCompleteEvent: input.onCompleteEvent || null,
        onFailedEvent: input.onFailedEvent || null,
        createdAt: ts,
        updatedAt: ts,
      })
      .run();

    appendDomainEventTx(tx, {
      aggregateType: 'job',
      aggregateId: id,
      aggregateVersion: 1,
      eventType: 'job.submitted',
      actorType: 'agent',
      actorId: 'ai-worker',
      idempotencyKey: input.idempotencyKey,
      payload: {
        jobId: id,
        taskId: input.taskId || null,
        sessionId: input.sessionId || null,
        jobType: input.jobType,
        params: input.params,
        onCompleteEvent: input.onCompleteEvent || null,
        onFailedEvent: input.onFailedEvent || null,
      },
    });

    return tx.select().from(jobs).where(eq(jobs.id, id)).get()!;
  });

  broadcastSse('job.updated', { job: row });
  if (row.jobType === 'content.parse') {
    broadcastSse('parse_job.updated', { job: row, reason: 'created' });
  }
  return row;
}

export function reportJobProgress(input: {
  jobId: string;
  status: 'running' | 'completed' | 'failed' | 'canceled';
  progress: number;
  message?: string;
  result?: Record<string, unknown>;
  errorMessage?: string;
}) {
  const current = db.select().from(jobs).where(eq(jobs.id, input.jobId)).get();
  if (!current) throw new Error(`Job not found: ${input.jobId}`);

  const ts = nowIso();
  const clampedProgress = Math.max(0, Math.min(100, Math.round(input.progress)));
  const nextResult = input.result ?? (current.resultJson as Record<string, unknown> | null) ?? undefined;

  const updated = db.transaction((tx) => {
    tx.update(jobs)
      .set({
        status: input.status,
        progress: input.status === 'completed' ? 100 : clampedProgress,
        resultJson: nextResult as Record<string, unknown> | undefined,
        errorMessage: input.errorMessage ?? current.errorMessage,
        updatedAt: ts,
      })
      .where(eq(jobs.id, input.jobId))
      .run();

    // 长耗时媒体/解析任务完成时，原子写入 Outbox 唤醒下一阶段
    if (input.status === 'completed' && current.onCompleteEvent) {
      appendDomainEventTx(tx, {
        aggregateType: 'job',
        aggregateId: current.id,
        aggregateVersion: 2,
        eventType: current.onCompleteEvent,
        actorType: 'system',
        actorId: 'job-runner',
        idempotencyKey: `job_cb_${current.id}`,
        payload: {
          jobId: current.id,
          taskId: current.taskId,
          sessionId: current.sessionId,
          jobType: current.jobType,
          result: nextResult || {},
        },
      });
    }

    // 失败/取消同样需要回调（content.parse 用于通知会话，避免任务卡死无反馈）
    const wasTerminal = current.status === 'completed' || current.status === 'failed' || current.status === 'canceled';
    if (
      (input.status === 'failed' || input.status === 'canceled') &&
      !wasTerminal &&
      current.onFailedEvent
    ) {
      const resultObj = (nextResult || {}) as Record<string, unknown>;
      appendDomainEventTx(tx, {
        aggregateType: 'job',
        aggregateId: current.id,
        aggregateVersion: 2,
        eventType: current.onFailedEvent,
        actorType: 'system',
        actorId: 'job-runner',
        idempotencyKey: `job_cb_${current.id}_failed`,
        payload: {
          jobId: current.id,
          taskId: current.taskId,
          sessionId: current.sessionId,
          jobType: current.jobType,
          status: input.status,
          errorCode: typeof resultObj.errorCode === 'string' ? resultObj.errorCode : null,
          retryable: typeof resultObj.retryable === 'boolean' ? resultObj.retryable : null,
          errorMessage: input.errorMessage || '',
          result: resultObj,
        },
      });
    }

    return tx.select().from(jobs).where(eq(jobs.id, input.jobId)).get()!;
  });

  broadcastSse('job.updated', { job: updated, message: input.message || '' });
  if (updated.jobType === 'content.parse') {
    broadcastSse('parse_job.updated', { job: updated, reason: 'progress', message: input.message || '' });
  }
  return updated;
}
