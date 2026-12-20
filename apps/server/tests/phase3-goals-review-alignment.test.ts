import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  GoalDetailResponseSchema,
  ReviewMetricsResponseSchema,
  TaskResponseSchema,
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

describe('REQ-20261221-06 Goals and Review alignment', () => {
  it('updates goal stages while preserving IDs and resolves sourceSessionId', async () => {
    const createRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/goals',
      payload: {
        title: '完成季度产品上线',
        description: '验证阶段编辑与来源会话解析',
        targetDate: '2027-06-30',
        stages: [
          {
            title: '阶段一：方案定稿',
            outcome: '评审通过 PRD',
            targetDate: '2027-02-28',
            milestones: [{ title: '完成用户访谈' }, { title: '锁定 MVP 范围' }],
          },
        ],
      },
    });
    expect(createRes.statusCode).toBe(200);
    const created = GoalDetailResponseSchema.parse(createRes.json()).data;
    const origStageId = created.stages[0].id;
    const origMsId = created.stages[0].milestones[0].id;

    // 关联任务与来源会话
    const taskRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      payload: { categoryDir: '05_开发计划', title: '梳理上线清单' },
    });
    const task = TaskResponseSchema.parse(taskRes.json()).data;
    await app!.inject({
      method: 'POST',
      url: `/api/v1/goals/${created.goal.id}/tasks`,
      payload: { taskId: task.id, stageId: origStageId },
    });
    const sessRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/sessions',
      payload: { agentProfile: 'explore', taskId: task.id, title: '上线探索课题' },
    });
    expect(sessRes.statusCode).toBe(200);
    const sessionId = sessRes.json().data.id as string;

    // 编辑阶段（保留既有 ID 并新增阶段二）
    const patchRes = await app!.inject({
      method: 'PATCH',
      url: `/api/v1/goals/${created.goal.id}`,
      payload: {
        expectedVersion: created.goal.version,
        stages: [
          {
            id: origStageId,
            title: '阶段一：方案定稿（已修订）',
            outcome: '评审通过 PRD v2',
            targetDate: '2027-03-01',
            milestones: [
              { id: origMsId, title: '完成用户访谈' },
              { title: '输出架构草图' },
            ],
          },
          {
            title: '阶段二：灰度发布',
            outcome: '上线核心路径',
            targetDate: '2027-05-15',
            milestones: [{ title: '完成冒烟测试' }],
          },
        ],
      },
    });
    expect(patchRes.statusCode).toBe(200);
    const updated = GoalDetailResponseSchema.parse(patchRes.json()).data;
    expect(updated.stages).toHaveLength(2);
    expect(updated.stages[0].id).toBe(origStageId);
    expect(updated.stages[0].milestones[0].id).toBe(origMsId);
    expect(updated.sourceSessionId).toBe(sessionId);
  });

  it('enforces endDate upper bound and returns planVsActualSeries, expectedProgressPct and suggestions', async () => {
    const taskRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      payload: {
        categoryDir: '05_开发计划',
        title: '高频改期复盘样本',
        estimatedMinutes: 60,
      },
    });
    const task = TaskResponseSchema.parse(taskRes.json()).data;
    expect(task.id).toBeTruthy();

    // 历史窗口（不含今日创建的任务）应正确被 endDate 截断
    const pastRes = await app!.inject({
      method: 'GET',
      url: '/api/v1/review/metrics?startDate=2025-01-01&endDate=2025-01-31',
    });
    expect(pastRes.statusCode).toBe(200);
    const pastMetrics = ReviewMetricsResponseSchema.parse(pastRes.json()).data;
    expect(pastMetrics.summary.totalTasks).toBe(0);
    expect(pastMetrics.planVsActualSeries.length).toBeGreaterThanOrEqual(3);
    expect(pastMetrics.suggestions.length).toBeGreaterThanOrEqual(1);

    // 含今日的 7 天窗口应返回 7 个每日桶与目标 expectedProgressPct
    const now = new Date();
    const start = new Date(now.getTime() - 6 * 86_400_000).toISOString().slice(0, 10);
    const end = now.toISOString().slice(0, 10);
    const curRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/review/metrics?startDate=${start}&endDate=${end}`,
    });
    expect(curRes.statusCode).toBe(200);
    const curMetrics = ReviewMetricsResponseSchema.parse(curRes.json()).data;
    expect(curMetrics.summary.totalTasks).toBeGreaterThanOrEqual(1);
    expect(curMetrics.planVsActualSeries).toHaveLength(7);
    expect(curMetrics.goalProgress.every((g) => g.expectedProgressPct >= 0 && g.expectedProgressPct <= 100)).toBe(true);
  });
});
