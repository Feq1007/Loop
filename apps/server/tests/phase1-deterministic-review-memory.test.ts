import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv();
let dbModule: typeof import('../src/db/index.js') | undefined;
let taskService: typeof import('../src/domain/task-service.js') | undefined;
let memoryService: typeof import('../src/domain/memory-service.js') | undefined;
let reviewService: typeof import('../src/domain/review-service.js') | undefined;

beforeAll(async () => {
  dbModule = await import('../src/db/index.js');
  taskService = await import('../src/domain/task-service.js');
  memoryService = await import('../src/domain/memory-service.js');
  reviewService = await import('../src/domain/review-service.js');
  dbModule.initDatabase();
});

afterAll(() => {
  dbModule?.sqlite.close();
  env.restore();
});

describe('Phase 1 deterministic review and task-closure memory', () => {
  it('proposes an inferred procedural memory from a completed task closure', () => {
    const task = taskService!.createCategoryTask({
      categoryDir: '05_开发计划',
      title: 'review memory task',
      actorType: 'user',
      idempotencyKey: 'phase1-memory-task',
    });
    taskService!.completeTaskClosure({
      taskId: task.id,
      closureSummary: 'completed with deterministic checks',
      autoAcceptPendingCriteria: true,
      actorType: 'user',
      idempotencyKey: 'phase1-memory-closure',
    });

    const result = memoryService!.proposeTaskClosureMemory({
      taskId: task.id,
      categoryDir: '05_开发计划',
      closureSummary: 'completed with deterministic checks',
    });
    expect(result).not.toBeNull();
    expect(result!.memory.confirmationStatus).toBe('inferred');
    expect(result!.memory.sourceType).toBe('task_closure');
    expect(result!.memory.sourceId).toBe(task.id);
    expect(result!.memory.content).toContain('review memory task');
  });

  it('generates deterministic review metrics and a deduplicated memory candidate', () => {
    const task = taskService!.createCategoryTask({
      categoryDir: '02_阅读计划',
      title: 'review aggregate task',
      actorType: 'user',
      idempotencyKey: 'phase1-review-task',
    });
    taskService!.completeTaskClosure({
      taskId: task.id,
      closureSummary: 'finished reading review',
      autoAcceptPendingCriteria: true,
      actorType: 'user',
      idempotencyKey: 'phase1-review-closure',
    });

    const first = reviewService!.generateActionReview();
    expect(first.metrics.summary.completedCount).toBeGreaterThanOrEqual(1);
    expect(first.metrics.summary.completionRatePct).toBeGreaterThan(0);
    expect(first.narrative).toContain('完成率');
    expect(first.proposedMemory.memory.confirmationStatus).toBe('inferred');
    expect(first.proposedMemory.memory.sourceType).toBe('action_review');

    const second = reviewService!.generateActionReview();
    expect(second.proposedMemory.deduplicated).toBe(true);
  });
});
