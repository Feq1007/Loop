import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  DailyPlanResponseSchema,
  SentinelAlertsResponseSchema,
  ToolGatewayResponseSchema,
  UserLiveBriefResponseSchema,
} from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv('workplatform-opt-slice-c-');
let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;
let schemaModule: typeof import('../src/db/schema.js') | undefined;
let taskService: typeof import('../src/domain/task-service.js') | undefined;
let goalService: typeof import('../src/domain/goal-service.js') | undefined;
let memoryService: typeof import('../src/domain/memory-service.js') | undefined;
let capTokenModule: typeof import('../src/ai-control/orchestrator/capability-token-service.js') | undefined;
let mcpServer: typeof import('../src/mcp/server.js') | undefined;
let runServiceModule: typeof import('../src/domain/runtime-run-service.js') | undefined;

beforeAll(async () => {
  const { buildApp } = await import('../src/app.js');
  dbModule = await import('../src/db/index.js');
  schemaModule = await import('../src/db/schema.js');
  taskService = await import('../src/domain/task-service.js');
  goalService = await import('../src/domain/goal-service.js');
  memoryService = await import('../src/domain/memory-service.js');
  capTokenModule = await import('../src/ai-control/orchestrator/capability-token-service.js');
  mcpServer = await import('../src/mcp/server.js');
  runServiceModule = await import('../src/domain/runtime-run-service.js');
  app = await buildApp({ logger: false });
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  dbModule?.sqlite.close();
  env.restore();
});

describe('Slice C: live brief, Top-3 daily pinning & goal drift supervision', () => {
  it('detects GOAL_STAGNANT & PRIORITY_DRIFT, serves live brief/MCP/ToolGateway, and pins Top-3 plan', async () => {
    const { eq } = await import('drizzle-orm');

    // 1. Seed confirmed persona memories (hobby, habit, boundary)
    memoryService!.createManualMemory({
      content: '周末喜欢摄影、徒步和研究开源效率工具',
      scope: 'interests',
      type: 'semantic',
    });
    memoryService!.createManualMemory({
      content: '工作日晚上 19:30 后精力最好，适合深度开发',
      scope: 'global',
      type: 'procedural',
    });
    memoryService!.createManualMemory({
      content: '原则：任何删除和重排动作必须经过我确认',
      scope: 'global',
      type: 'procedural',
    });

    // 2. Seed a stagnant active goal (updated 7 days ago) with 1 open task
    const sevenDaysAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const stagnantGoal = goalService!.createGoal({
      title: '长期停滞的写作目标',
      priority: 3,
      idempotencyKey: 'slice-c-stagnant-goal',
    });
    const stagnantGoalId = stagnantGoal.goal.id;
    const stagnantTask = taskService!.createCategoryTask({
      categoryDir: '06_个人成长',
      title: '完成第一篇复盘草稿',
      priority: 2,
      estimatedMinutes: 45,
    });
    goalService!.linkTaskToGoal({ goalId: stagnantGoalId, taskId: stagnantTask.id });
    dbModule!.db
      .update(schemaModule!.goals)
      .set({ updatedAt: sevenDaysAgo })
      .where(eq(schemaModule!.goals.id, stagnantGoalId))
      .run();
    dbModule!.db
      .update(schemaModule!.tasks)
      .set({ updatedAt: sevenDaysAgo })
      .where(eq(schemaModule!.tasks.id, stagnantTask.id))
      .run();

    // 3. Seed a high-priority active goal with 0 allocations in next 3 days + 3 low-priority doing tasks
    const driftedGoal = goalService!.createGoal({
      title: '核心产品上线目标',
      priority: 3,
      idempotencyKey: 'slice-c-drift-goal',
    });
    const driftedGoalId = driftedGoal.goal.id;
    const driftedTask = taskService!.createCategoryTask({
      categoryDir: '05_开发计划',
      title: '打磨核心上线清单',
      priority: 3,
      estimatedMinutes: 60,
    });
    goalService!.linkTaskToGoal({ goalId: driftedGoalId, taskId: driftedTask.id });

    for (let i = 1; i <= 3; i += 1) {
      const low = taskService!.createCategoryTask({
        categoryDir: '09_其他',
        title: `零散低优杂事 ${i}`,
        priority: 1,
        estimatedMinutes: 30,
      });
      dbModule!.db
        .update(schemaModule!.tasks)
        .set({ status: 'doing' })
        .where(eq(schemaModule!.tasks.id, low.id))
        .run();
    }

    // 4. Verify sentinel detects GOAL_STAGNANT & PRIORITY_DRIFT
    const alertsRes = await app!.inject({ method: 'GET', url: '/api/v1/sentinel/alerts' });
    expect(alertsRes.statusCode).toBe(200);
    const alerts = SentinelAlertsResponseSchema.parse(alertsRes.json()).data;
    const stagnantAlert = alerts.find(
      (a) => a.rule === 'GOAL_STAGNANT' && a.targetType === 'goal' && a.targetId === stagnantGoalId
    );
    const driftAlert = alerts.find(
      (a) => a.rule === 'PRIORITY_DRIFT' && a.targetType === 'goal' && a.targetId === driftedGoalId
    );
    expect(stagnantAlert).toBeTruthy();
    expect(driftAlert).toBeTruthy();

    // 5. Verify GET /api/v1/profile/live-brief
    const briefRes = await app!.inject({ method: 'GET', url: '/api/v1/profile/live-brief' });
    expect(briefRes.statusCode).toBe(200);
    const brief = UserLiveBriefResponseSchema.parse(briefRes.json()).data;
    expect(brief.persona.totalConfirmedMemories).toBe(3);
    expect(brief.persona.hobbiesAndInterests.length).toBeGreaterThanOrEqual(1);
    expect(brief.persona.workHabitsAndRhythm.length).toBeGreaterThanOrEqual(1);
    expect(brief.persona.boundariesAndRules.length).toBeGreaterThanOrEqual(1);
    expect(brief.topFocus.length).toBe(3);
    expect(brief.briefMarkdown.length).toBeGreaterThan(50);
    expect(brief.briefMarkdown.length).toBeLessThanOrEqual(2600);
    expect(brief.goalHealth.some((g) => g.goalId === stagnantGoalId && g.health === 'stagnant')).toBe(
      true
    );
    expect(brief.goalHealth.some((g) => g.goalId === driftedGoalId && g.health === 'drifting')).toBe(
      true
    );

    // 6. Verify POST /api/v1/profile/daily-plan pins Top-3 tasks with 今日置顶 tag
    const planRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/profile/daily-plan',
      payload: { pinTopTasks: true, autoProposeSchedule: true },
    });
    expect(planRes.statusCode).toBe(200);
    const plan = DailyPlanResponseSchema.parse(planRes.json()).data;
    expect(plan.pinnedTaskIds.length).toBe(3);
    const pinnedTask = dbModule!.db
      .select()
      .from(schemaModule!.tasks)
      .where(eq(schemaModule!.tasks.id, plan.pinnedTaskIds[0]))
      .get();
    expect(pinnedTask?.tagsJson).toContain('今日置顶');

    // 7. Verify MCP resource workbench://user/brief and ToolGateway R0 direct read
    const resource = mcpServer!.readMcpResource('workbench://user/brief') as {
      briefMarkdown: string;
    };
    expect(resource.briefMarkdown).toContain('个人全貌画像');

    const run = await runServiceModule!.startAgentRun({
      agentId: 'chief_of_staff_agent',
      prompt: '读取个人全貌画像',
      registerOnly: true,
    });
    const token = capTokenModule!.issueCapabilityToken({
      runId: run.id,
      rootRunId: run.id,
      executorId: 'agy-cli-harness',
      allowedTools: ['workbench.profile.get_brief'],
      workspaceDir: 'runs/test',
      artifactWritePrefix: 'artifacts/test/',
      ttlSeconds: 120,
    });
    const gwRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/tool-gateway/invoke',
      headers: { 'x-capability-token': token.token },
      payload: { toolName: 'workbench.profile.get_brief', args: {} },
    });
    expect(gwRes.statusCode).toBe(200);
    const gwBody = ToolGatewayResponseSchema.parse(gwRes.json());
    expect(gwBody.ok && gwBody.mode === 'executed').toBe(true);
  });
});
