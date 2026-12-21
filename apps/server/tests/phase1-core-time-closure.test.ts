import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  DeleteTaskResponseSchema,
  TaskResponseSchema,
  TimeEntryListResponseSchema,
  TimeEntryResponseSchema,
  TypedTaskClosureResponseSchema,
  ValidationErrorSchema,
} from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv();
let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;

beforeAll(async () => {
  const { buildApp } = await import('../src/app.js');
  dbModule = await import('../src/db/index.js');
  app = await buildApp({ logger: false });
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  dbModule?.sqlite.close();
  env.restore();
});

async function createTask(title: string) {
  const res = await app!.inject({
    method: 'POST',
    url: '/api/v1/tasks',
    payload: { categoryDir: '05_开发计划', title },
  });
  expect(res.statusCode).toBe(200);
  return TaskResponseSchema.parse(res.json()).data;
}

describe('Phase 1 core time entries and typed closure', () => {
  it('creates and lists time entries and updates task actual minutes', async () => {
    const task = await createTask('timed contract task');
    const startedAt = '2026-12-19T01:00:00.000Z';
    const endedAt = '2026-12-19T01:30:00.000Z';
    const created = await app!.inject({
      method: 'POST',
      url: '/api/v1/time-entries',
      payload: { taskId: task.id, durationSecs: 1800, startedAt, endedAt, note: 'focus block' },
    });
    expect(created.statusCode).toBe(200);
    const entry = TimeEntryResponseSchema.parse(created.json()).data;
    expect(entry.taskId).toBe(task.id);
    expect(entry.durSecs).toBe(1800);

    const list = await app!.inject({ method: 'GET', url: '/api/v1/time-entries?limit=10' });
    expect(list.statusCode).toBe(200);
    expect(TimeEntryListResponseSchema.parse(list.json()).data.some((row) => row.id === entry.id)).toBe(true);

    const detail = await app!.inject({ method: 'GET', url: `/api/v1/tasks/${task.id}` });
    expect(detail.statusCode).toBe(200);
    expect(detail.json().data.task.actualMinutes).toBe(30);
  });

  it('rejects a time entry without a positive duration', async () => {
    const res = await app!.inject({
      method: 'POST',
      url: '/api/v1/time-entries',
      payload: { title: 'bad entry' },
    });
    expect(res.statusCode).toBe(400);
    const body = ValidationErrorSchema.parse(res.json());
    expect(body.details.some((issue) => issue.path === 'durationSecs')).toBe(true);
  });

  it('completes a task through graded closure proof', async () => {
    const task = await createTask('typed closure task');
    const res = await app!.inject({
      method: 'POST',
      url: `/api/v1/tasks/${task.id}/closure-proof`,
      payload: {
        closureType: 'file',
        proofValue: 'vault/artifacts/typed-proof.pdf',
        note: 'reviewed evidence',
      },
    });
    expect(res.statusCode).toBe(200);
    const body = TypedTaskClosureResponseSchema.parse(res.json()).data;
    expect(body.task.status).toBe('done');
    expect(body.task.closureStatus).toBe('verified');
    expect(body.task.closureType).toBe('file');
    expect(body.proof.type).toBe('file');
    expect(body.proof.value).toBe('vault/artifacts/typed-proof.pdf');
  });

  it('rejects a typed proof without proof value for file/link/note', async () => {
    const task = await createTask('missing proof task');
    const res = await app!.inject({
      method: 'POST',
      url: `/api/v1/tasks/${task.id}/closure-proof`,
      payload: { closureType: 'file' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatch(/CLOSURE_PROOF_REQUIRED/);

    const detail = await app!.inject({ method: 'GET', url: `/api/v1/tasks/${task.id}` });
    expect(detail.json().data.task.status).not.toBe('done');
    expect(detail.json().data.task.closureStatus).toBe('pending_evidence');
  });

  it('soft-deletes a task through the core API', async () => {
    const task = await createTask('soft delete task');
    const res = await app!.inject({ method: 'DELETE', url: `/api/v1/tasks/${task.id}` });
    expect(res.statusCode).toBe(200);
    const body = DeleteTaskResponseSchema.parse(res.json());
    expect(body.data).toEqual({ deleted: true, taskId: task.id });
  });
});

it('does not replace a required file with a checkbox', async () => {
  const created = await app!.inject({ method: 'POST', url: '/api/v1/tasks',
    payload: { title: '需要文件', categoryDir: '05_开发计划', closureType: 'file' } });
  const url = '/api/v1/tasks/' + created.json().data.id + '/closure-proof';
  const bad = await app!.inject({ method: 'POST', url, payload: { closureType: 'check' } });
  expect(bad.statusCode).toBe(400);
  expect(bad.json().error).toContain('CLOSURE_REJECTED');
  const good = await app!.inject({ method: 'POST', url,
    payload: { closureType: 'file', proofValue: 'vault/output.txt' } });
  expect(good.statusCode).toBe(200);
});
