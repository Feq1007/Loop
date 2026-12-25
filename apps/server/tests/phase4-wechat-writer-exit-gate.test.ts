import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  CalendarWindowResponseSchema,
  CreateSpokeTaskResponseSchema,
  GoalDetailResponseSchema,
  MobileHubCardResponseSchema,
  PluginListResponseSchema,
  ProposeCandidateMemoryResponseSchema,
  PushSpokeTaskScheduleResponseSchema,
  RegisterSpokeArtifactResponseSchema,
  SpokeWorkspaceResponseSchema,
  TaskListResponseSchema,
  UpdateSpokeStageResponseSchema,
} from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv('workplatform-phase4-exit-');
let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;
let runtimeRegistryModule: typeof import('../src/domain/runtime-registry-service.js') | undefined;

beforeAll(async () => {
  const { buildApp } = await import('../src/app.js');
  dbModule = await import('../src/db/index.js');
  runtimeRegistryModule = await import('../src/domain/runtime-registry-service.js');
  app = await buildApp({ logger: false });
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  dbModule?.sqlite.close();
  env.restore();
});

describe('Phase 4 Exit Gate: wechat-writer zero-core-code plugin', () => {
  it('auto-discovers wechat-writer, registers its agent/skills and runs full 6-stage Hub sync loop', async () => {
    // 1. Plugin discovery (>= 5 plugins including wechat-writer)
    const pluginsRes = await app!.inject({ method: 'GET', url: '/api/v1/plugins' });
    expect(pluginsRes.statusCode).toBe(200);
    const plugins = PluginListResponseSchema.parse(pluginsRes.json()).data;
    expect(plugins.length).toBeGreaterThanOrEqual(5);
    const wechat = plugins.find((p) => p.id === 'wechat-writer');
    expect(wechat).toBeTruthy();
    expect(wechat?.ui?.web?.viewMode).toBe('generic_pipeline');
    expect(wechat?.ui?.web?.slotId).toBeUndefined();

    // 2. Runtime registry discovers plugin agent and 3 skills
    const agents = runtimeRegistryModule!.listRuntimeAgents();
    const editorAgent = agents.find((a) => a.id === 'wechat_editor_agent');
    expect(editorAgent).toBeTruthy();
    expect(editorAgent?.source).toBe('plugin');
    expect(editorAgent?.pluginId).toBe('wechat-writer');

    const skills = runtimeRegistryModule!
      .listRuntimeSkills()
      .filter((s) => s.pluginId === 'wechat-writer');
    expect(skills.map((s) => s.id).sort()).toEqual([
      'wechat-draft-polish',
      'wechat-postmortem',
      'wechat-topic-outline',
    ]);

    // 3. Workspace and declarative mobile hub card work out of the box
    const wsRes = await app!.inject({ method: 'GET', url: '/api/v1/plugins/wechat-writer/workspace' });
    expect(wsRes.statusCode).toBe(200);
    expect(SpokeWorkspaceResponseSchema.parse(wsRes.json()).data.plugin.id).toBe('wechat-writer');

    const cardRes = await app!.inject({
      method: 'GET',
      url: '/api/v1/plugins/wechat-writer/mobile/hub-card',
    });
    expect(cardRes.statusCode).toBe(200);
    const card = MobileHubCardResponseSchema.parse(cardRes.json()).data;
    expect(card.pluginId).toBe('wechat-writer');
    expect(card.title).toBe('公众号制作工坊');

    // 4. Create a Goal and link a new wechat-writer article task to it
    const goalRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/goals',
      payload: {
        title: '12 月公众号稳定输出 4 篇深度长文',
        description: '验证 Spoke 与 Hub 目标/日程/记忆双向回流',
      },
    });
    expect(goalRes.statusCode).toBe(200);
    const goalId = String(goalRes.json().data.goal.id);

    const taskRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/plugins/wechat-writer/tasks',
      payload: {
        title: '本地优先 AI 工作台的工程护栏实践',
        goalNote: '讲透为什么不能直接套静态 Demo',
        goalId,
        estimatedMinutes: 90,
      },
    });
    expect(taskRes.statusCode).toBe(200);
    const created = CreateSpokeTaskResponseSchema.parse(taskRes.json()).data;
    expect(created.task.ownerPluginId).toBe('wechat-writer');
    expect(created.totalStages).toBe(6);

    // 5. Register outline & draft markdown artifacts
    const outlineRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/plugins/wechat-writer/tasks/${created.task.id}/artifacts`,
      payload: {
        title: '结构大纲',
        artifactType: 'outline_markdown',
        fileName: 'outline.md',
        content: '# 大纲\n1. 背景\n2. 护栏\n3. 实测',
        stageId: 'outline',
      },
    });
    expect(outlineRes.statusCode).toBe(200);
    RegisterSpokeArtifactResponseSchema.parse(outlineRes.json());

    const draftRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/plugins/wechat-writer/tasks/${created.task.id}/artifacts`,
      payload: {
        title: '长文初稿',
        artifactType: 'article_markdown',
        fileName: 'draft.md',
        content: '# 本地优先 AI 工作台的工程护栏实践\n正文内容……',
        stageId: 'draft',
      },
    });
    expect(draftRes.statusCode).toBe(200);
    RegisterSpokeArtifactResponseSchema.parse(draftRes.json());

    // 6. Complete all 6 pipeline stages
    const stagePayloads: Array<{
      stageId: string;
      closureType: 'note' | 'file' | 'link';
      summary: string;
      evidenceRef?: string;
    }> = [
      { stageId: 'topic', closureType: 'note', summary: '选定反常识切入角：护栏先于功能' },
      {
        stageId: 'research',
        closureType: 'file',
        summary: '完成历史事故与护栏数据整理',
        evidenceRef: `${created.task.vaultPath}/CONTEXT.md`,
      },
      {
        stageId: 'outline',
        closureType: 'file',
        summary: '大纲已锁定',
        evidenceRef: `${created.task.vaultPath}/outline.md`,
      },
      {
        stageId: 'draft',
        closureType: 'file',
        summary: '终稿完成并去套话',
        evidenceRef: `${created.task.vaultPath}/draft.md`,
      },
      {
        stageId: 'layout_publish',
        closureType: 'link',
        summary: '已在公众平台正式发布',
        evidenceRef: 'https://mp.weixin.qq.com/s/demo',
      },
      { stageId: 'postmortem', closureType: 'note', summary: '完读率符合预期，提炼标题偏好' },
    ];

    for (const s of stagePayloads) {
      const res = await app!.inject({
        method: 'PATCH',
        url: `/api/v1/plugins/wechat-writer/tasks/${created.task.id}/stages/${s.stageId}`,
        payload: {
          done: true,
          closureType: s.closureType,
          summary: s.summary,
          evidenceRef: s.evidenceRef,
        },
      });
      expect(res.statusCode).toBe(200);
      UpdateSpokeStageResponseSchema.parse(res.json());
    }

    // 7. Push to unique calendar with zero conflicts
    const schedRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/plugins/wechat-writer/tasks/${created.task.id}/push-schedule`,
      payload: { stageId: 'draft', durationMinutes: 60 },
    });
    expect(schedRes.statusCode).toBe(200);
    const pushed = PushSpokeTaskScheduleResponseSchema.parse(schedRes.json()).data;
    expect(pushed.conflicts).toEqual([]);

    // 8. Verify Hub sync: tasks, goals, calendar, CONTEXT.md
    const tasksRes = await app!.inject({ method: 'GET', url: '/api/v1/tasks' });
    expect(tasksRes.statusCode).toBe(200);
    const hubTask = TaskListResponseSchema.parse(tasksRes.json()).data.find(
      (t) => t.id === created.task.id
    );
    expect(hubTask?.ownerPluginId).toBe('wechat-writer');
    expect(hubTask?.status).toBe('doing');
    expect(hubTask?.progress).toContain('6/6');

    const goalDetailRes = await app!.inject({ method: 'GET', url: `/api/v1/goals/${goalId}` });
    expect(goalDetailRes.statusCode).toBe(200);
    const goalDetail = GoalDetailResponseSchema.parse(goalDetailRes.json()).data;
    expect(goalDetail.tasks.some((t) => t.id === created.task.id)).toBe(true);

    const calRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/calendar/window?start=${encodeURIComponent(
        new Date(Date.now() - 86_400_000).toISOString()
      )}&end=${encodeURIComponent(new Date(Date.now() + 15 * 86_400_000).toISOString())}`,
    });
    expect(calRes.statusCode).toBe(200);
    const allocs = CalendarWindowResponseSchema.parse(calRes.json()).data;
    expect(allocs.some((a) => a.taskId === created.task.id)).toBe(true);

    const contextPath = path.resolve(env.vaultRoot, created.task.vaultPath, 'CONTEXT.md');
    const contextText = fs.readFileSync(contextPath, 'utf-8');
    expect(contextText).toContain('wechat-writer');
    for (const s of stagePayloads) {
      expect(contextText).toContain(`[x] ${s.stageId}`);
    }

    // 9. Propose wechat-writer scoped memory candidate
    const memRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/memories/candidates',
      payload: {
        scope: 'wechat-writer',
        type: 'procedural',
        content: '技术长文标题优先突出真实工程冲突与可复现验证结果。',
        sourceType: 'plugin_postmortem',
        sourceId: created.task.id,
        confidence: 0.85,
      },
    });
    expect(memRes.statusCode).toBe(200);
    const mem = ProposeCandidateMemoryResponseSchema.parse(memRes.json()).data;
    expect(mem.memory.scope).toBe('wechat-writer');
  });
});
