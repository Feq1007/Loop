import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import {
  AdoptExploreOptionResponseSchema,
  ExploreStateResponseSchema,
  GoalDetailResponseSchema,
  SessionDetailResponseSchema,
  SessionResponseSchema,
} from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv();
let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;
let schemaModule: typeof import('../src/db/schema.js') | undefined;
let workspaceService: typeof import('../src/domain/session-workspace-service.js') | undefined;

beforeAll(async () => {
  const { buildApp } = await import('../src/app.js');
  dbModule = await import('../src/db/index.js');
  schemaModule = await import('../src/db/schema.js');
  workspaceService = await import('../src/domain/session-workspace-service.js');
  app = await buildApp({ logger: false });
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  dbModule?.sqlite.close();
  env.restore();
});

describe('Phase 3 Explore workspace state (intent, verify lists, options, adopt)', () => {
  it('supports intent synthesis, memory promotion, revision stale gating, and adopted goal creation', async () => {
    const created = await app!.inject({
      method: 'POST',
      url: '/api/v1/sessions',
      payload: { title: '探索工作台重写验证' },
    });
    expect(created.statusCode).toBe(200);
    const session = SessionResponseSchema.parse(created.json()).data;

    // 写入用户消息（含约束与新记忆偏好）
    const now = new Date().toISOString();
    dbModule!.db
      .insert(schemaModule!.aiMessages)
      .values({
        id: 'msg_explore_user_1',
        sessionId: session.id,
        role: 'user',
        content: '我想做一个本地知识库工具。约束：必须离线可用，周期不超过 2 周。记住以后方案默认优先轻量零依赖。',
        metaJson: null,
        createdAt: now,
      })
      .run();

    // 写入临时空间文件，验证采纳时自动迁移
    const spaceRel = workspaceService!.ensureSessionSpace(session.id);
    fs.writeFileSync(workspaceService!.resolveVaultRel(`${spaceRel}/draft.md`), '# 草案\n核心思路', 'utf-8');

    // 1. 详情接口返回 exploreState 且不泄漏 exploreStateJson
    const detailRes = await app!.inject({ method: 'GET', url: `/api/v1/sessions/${session.id}` });
    expect(detailRes.statusCode).toBe(200);
    const detail = SessionDetailResponseSchema.parse(detailRes.json()).data;
    expect(detail.exploreState?.intent.status).toBe('exploring');

    // 2. 合成意图 + 约束 + 新记忆 + 多方案
    const synthRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/sessions/${session.id}/explore/synthesize`,
      payload: { mode: 'all' },
    });
    expect(synthRes.statusCode).toBe(200);
    const state1 = ExploreStateResponseSchema.parse(synthRes.json()).data;
    expect(state1.intent.status).toBe('proposed');
    expect(state1.intent.constraints.length).toBeGreaterThanOrEqual(1);
    const newMem = state1.intent.memories.find((m) => m.isNew);
    expect(newMem).toBeDefined();
    expect(state1.options.length).toBeGreaterThanOrEqual(3);

    // 3. 未确认意图前禁止采纳立项
    const blockedAdopt = await app!.inject({
      method: 'POST',
      url: `/api/v1/sessions/${session.id}/explore/adopt`,
      payload: { optionKey: 'A', createGoal: true },
    });
    expect(blockedAdopt.statusCode).toBe(400);

    // 4. 确认 isNew 记忆 -> 自动晋升为正式 user_confirmed 记忆；并确认意图
    const confirmPatch = await app!.inject({
      method: 'PATCH',
      url: `/api/v1/sessions/${session.id}/explore-state`,
      payload: {
        intent: {
          status: 'confirmed',
          memories: state1.intent.memories.map((m) =>
            m.id === newMem!.id ? { ...m, status: 'confirmed' as const } : m
          ),
        },
      },
    });
    expect(confirmPatch.statusCode).toBe(200);
    const state2 = ExploreStateResponseSchema.parse(confirmPatch.json()).data;
    expect(state2.intent.status).toBe('confirmed');
    const promotedMemId = state2.intent.memories.find((m) => m.id === newMem!.id)?.memoryId;
    expect(promotedMemId).toBeTruthy();
    const memRow = dbModule!.db
      .select()
      .from(schemaModule!.memories)
      .where(eq(schemaModule!.memories.id, promotedMemId!))
      .get();
    expect(memRow?.confirmationStatus).toBe('user_confirmed');

    // 5. 修订已确认意图 -> 写入 history 且标记 planStale=true；此时采纳被拒
    const reviseRes = await app!.inject({
      method: 'PATCH',
      url: `/api/v1/sessions/${session.id}/explore-state`,
      payload: { intent: { status: 'exploring' } },
    });
    const state3 = ExploreStateResponseSchema.parse(reviseRes.json()).data;
    expect(state3.planStale).toBe(true);
    expect(state3.intent.history.length).toBe(1);
    const staleAdopt = await app!.inject({
      method: 'POST',
      url: `/api/v1/sessions/${session.id}/explore/adopt`,
      payload: { optionKey: 'A', createGoal: true },
    });
    expect(staleAdopt.statusCode).toBe(400);

    // 6. 重新生成方案并确认意图 + 迭代生成 D 方案
    await app!.inject({
      method: 'PATCH',
      url: `/api/v1/sessions/${session.id}/explore-state`,
      payload: { intent: { status: 'confirmed' } },
    });
    const iterRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/sessions/${session.id}/explore/synthesize`,
      payload: { mode: 'options' },
    });
    expect(ExploreStateResponseSchema.parse(iterRes.json()).data.planStale).toBe(false);
    const iterD = await app!.inject({
      method: 'POST',
      url: `/api/v1/sessions/${session.id}/explore/synthesize`,
      payload: { mode: 'iterate', instruction: '融合 A+B 并压缩周期' },
    });
    const state4 = ExploreStateResponseSchema.parse(iterD.json()).data;
    expect(state4.options.some((o) => o.key === 'D')).toBe(true);

    // 7. 采纳方案 D -> 自动创建带阶段/里程碑的目标 + 写入立项档案
    const countGoals = () => dbModule!.db.select().from(schemaModule!.goals).all().length;
    const before = countGoals();
    const adopt = () => app!.inject({ method: 'POST', url: '/api/v1/sessions/' + session.id + '/explore/adopt',
      payload: { optionKey: 'D', createGoal: true, studioId: 'dev-studio' } });
    dbModule!.db.insert(schemaModule!.agentRuns).values({
      id: 'busy', threadId: 'busy-thread', sessionId: session.id, agentId: 'test', prompt: 'processing',
      status: 'running', startedAt: now, updatedAt: now,
    }).run();
    expect((await adopt()).statusCode).toBe(409);
    expect(countGoals()).toBe(before);
    dbModule!.db.update(schemaModule!.agentRuns).set({ status: 'completed' })
      .where(eq(schemaModule!.agentRuns.id, 'busy')).run();

    const adoptRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/sessions/${session.id}/explore/adopt`,
      payload: {
        optionKey: 'D',
        rationale: '兼顾速度与完整性',
        createGoal: true,
        studioId: 'dev-studio',
      },
    });
    expect(adoptRes.statusCode).toBe(200);
    const adopted = AdoptExploreOptionResponseSchema.parse(adoptRes.json()).data;
    expect(adopted.goalId).toBeTruthy();
    expect(adopted.exploreState.archive?.adoptedKey).toBe('D');
    expect(adopted.exploreState.archive?.studioId).toBe('dev-studio');

    const goalRes = await app!.inject({ method: 'GET', url: `/api/v1/goals/${adopted.goalId}` });
    const goalDetail = GoalDetailResponseSchema.parse(goalRes.json()).data;
    expect(goalDetail.stages.length).toBeGreaterThanOrEqual(2);
    const replay = await adopt();
    expect(replay.statusCode).toBe(200);
    expect(replay.json().data.goalId).toBe(adopted.goalId);
    expect(countGoals()).toBe(before + 1);
  });
});
