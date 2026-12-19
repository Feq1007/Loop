import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createIsolatedTestEnv } from './helpers/test-env.js';
import { tasks } from '../src/db/schema.js';

const env = createIsolatedTestEnv();
let dbModule: typeof import('../src/db/index.js') | undefined;
let taskService: typeof import('../src/domain/task-service.js') | undefined;

beforeAll(async () => {
  dbModule = await import('../src/db/index.js');
  taskService = await import('../src/domain/task-service.js');
  dbModule.initDatabase();
});

afterAll(() => {
  dbModule?.sqlite.close();
  env.restore();
});

function readTask(taskId: string) {
  return dbModule!.db.select().from(tasks).where(eq(tasks.id, taskId)).get();
}

describe('Phase 1 task closure type and core indexes', () => {
  it('persists the requested closure type on task creation', () => {
    const created = taskService!.createCategoryTask({
      categoryDir: '05_开发计划',
      title: 'closure type file task',
      closureType: 'file',
      actorType: 'system',
      idempotencyKey: 'phase1-closure-file',
    });
    expect(readTask(created.id)?.closureType).toBe('file');
  });

  it('defaults closure type to check when omitted', () => {
    const created = taskService!.createCategoryTask({
      categoryDir: '09_其他',
      title: 'closure type default task',
      actorType: 'system',
      idempotencyKey: 'phase1-closure-default',
    });
    expect(readTask(created.id)?.closureType).toBe('check');
  });

  it('updates closure type through updateTaskFields', () => {
    const created = taskService!.createCategoryTask({
      categoryDir: '02_阅读计划',
      title: 'closure type update task',
      closureType: 'check',
      actorType: 'system',
      idempotencyKey: 'phase1-closure-update',
    });
    const updated = taskService!.updateTaskFields({
      taskId: created.id,
      closureType: 'link',
      actorType: 'system',
      idempotencyKey: 'phase1-closure-update-set',
    });
    expect(updated.closureType).toBe('link');
    expect(readTask(created.id)?.closureType).toBe('link');
  });

  it('enforces unique agent run idempotency keys', () => {
    const ts = new Date().toISOString();
    const insert = dbModule!.sqlite.prepare(
      `INSERT INTO agent_runs (id, thread_id, agent_id, prompt, status, started_at, updated_at, idempotency_key)
       VALUES (?, ?, ?, ?, 'queued', ?, ?, ?)`
    );
    insert.run('run_uniq_1', 'thr_uniq_1', 'test-agent', 'test', ts, ts, 'phase1-duplicate-run-key');
    expect(() =>
      insert.run('run_uniq_2', 'thr_uniq_2', 'test-agent', 'test', ts, ts, 'phase1-duplicate-run-key')
    ).toThrow(/UNIQUE constraint failed/);
  });

  it('creates the required task/run/proposal indexes', () => {
    const indexes = (
      dbModule!.sqlite
        .prepare("SELECT name FROM sqlite_master WHERE type = 'index'")
        .all() as Array<{ name: string }>
    ).map((row) => row.name);
    expect(indexes).toEqual(
      expect.arrayContaining([
        'idx_tasks_deleted',
        'idx_tasks_status',
        'idx_tasks_updated_at',
        'uniq_runs_idem_key',
        'idx_proposals_operation',
      ])
    );
  });
});
