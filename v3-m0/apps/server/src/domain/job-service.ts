import { ulid } from 'ulid';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { jobs } from '../db/schema.js';
import { nowIso } from '../config.js';
import { appendDomainEventTx, broadcastSse } from './events.js';

export function listJobs(taskId?: string) {
  const all = db.select().from(jobs).orderBy(desc(jobs.createdAt)).all();
  return taskId ? all.filter((j) => j.taskId === taskId) : all;
}

export function getJob(jobId: string) {
  return db.select().from(jobs).where(eq(jobs.id, jobId)).get() || null;
}

export function submitJob(input: {
  taskId?: string;
  jobType: string;
  params: Record<string, unknown>;
  onCompleteEvent?: string;
  idempotencyKey?: string;
}) {
  const id = `job_${ulid()}`;
  const ts = nowIso();

  const row = db.transaction((tx) => {
    tx.insert(jobs)
      .values({
        id,
        taskId: input.taskId || null,
        jobType: input.jobType,
        status: 'queued',
        progress: 0,
        paramsJson: input.params,
        onCompleteEvent: input.onCompleteEvent || null,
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
        jobType: input.jobType,
        params: input.params,
        onCompleteEvent: input.onCompleteEvent || null,
      },
    });

    return tx.select().from(jobs).where(eq(jobs.id, id)).get()!;
  });

  broadcastSse('job.updated', { job: row });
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

  const updated = db.transaction((tx) => {
    tx.update(jobs)
      .set({
        status: input.status,
        progress: input.status === 'completed' ? 100 : clampedProgress,
        resultJson: input.result ?? current.resultJson,
        errorMessage: input.errorMessage ?? current.errorMessage,
        updatedAt: ts,
      })
      .where(eq(jobs.id, input.jobId))
      .run();

    // 当长耗时媒体/沙箱任务完成且注册了回调事件时，原子写入 Outbox 唤醒下一阶段 Agent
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
          jobType: current.jobType,
          result: input.result || {},
        },
      });
    }

    return tx.select().from(jobs).where(eq(jobs.id, input.jobId)).get()!;
  });

  broadcastSse('job.updated', { job: updated, message: input.message || '' });
  return updated;
}
