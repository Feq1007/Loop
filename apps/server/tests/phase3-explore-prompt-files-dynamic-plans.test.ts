import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  ExploreStateResponseSchema,
  SessionSpaceResponseSchema,
  TaskResponseSchema,
} from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv();
let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;
let configModule: typeof import('../src/config.js') | undefined;

beforeAll(async () => {
  const { buildApp } = await import('../src/app.js');
  dbModule = await import('../src/db/index.js');
  configModule = await import('../src/config.js');
  app = await buildApp({ logger: false });
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  dbModule?.sqlite.close();
  env.restore();
});

describe('REQ-20261222-02 explore prompt, folder preview and dynamic plans', () => {
  it('lists linked task vault files in session space and serves safe markdown preview', async () => {
    const taskRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      payload: { categoryDir: '01_idea记录', title: '工具台探索样本' },
    });
    const task = TaskResponseSchema.parse(taskRes.json()).data;
    const notesDir = path.resolve(configModule!.config.vaultRoot, task.vaultPath, 'notes');
    fs.mkdirSync(notesDir, { recursive: true });
    const noteRel = `${task.vaultPath}/notes/需求探索_对话记录.md`.replace(/\\/g, '/');
    fs.writeFileSync(
      path.resolve(configModule!.config.vaultRoot, noteRel),
      '# 探索笔记\n\n- 关键线索：`10_工具目录`\n',
      'utf-8'
    );

    const sessRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/sessions',
      payload: { agentProfile: 'explore', taskId: task.id, title: '工具台探索' },
    });
    const sessionId = sessRes.json().data.id as string;

    const spaceRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/sessions/${sessionId}/space`,
    });
    expect(spaceRes.statusCode).toBe(200);
    const space = SessionSpaceResponseSchema.parse(spaceRes.json()).data;
    expect(space.files).toContain(noteRel);

    const previewRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/sessions/${sessionId}/space/file?path=${encodeURIComponent(noteRel)}`,
    });
    expect(previewRes.statusCode).toBe(200);
    expect(previewRes.json().data.content).toContain('10_工具目录');
  });

  it('generates context-grounded variable-length plans and allows editing steps flexibly', async () => {
    const sessRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/sessions',
      payload: { agentProfile: 'explore', title: '个人工具台搭建' },
    });
    const sessionId = sessRes.json().data.id as string;

    const { appendSessionMessage } = await import('../src/domain/session-service.js');
    appendSessionMessage({
      sessionId,
      role: 'user',
      content: '1. 盘点已有工具并保留删除确认红线\n2. 设计统一工具注册格式\n3. 提供搜索与查询接口\n4. 让 AI 直接调用工具',
    });

    const synthRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/sessions/${sessionId}/explore/synthesize`,
      payload: { mode: 'all' },
    });
    expect(synthRes.statusCode).toBe(200);
    const state = ExploreStateResponseSchema.parse(synthRes.json()).data;
    expect(state.options.length).toBeGreaterThanOrEqual(3);
    const optA = state.options.find((o) => o.key === 'A')!;
    const optB = state.options.find((o) => o.key === 'B')!;
    const optC = state.options.find((o) => o.key === 'C')!;
    expect(optA.steps.length).toBeLessThan(optB.steps.length);
    expect(optB.steps.length).toBeLessThanOrEqual(optC.steps.length);
    expect(optB.steps.some((s) => s.title.includes('注册格式') || s.title.includes('盘点'))).toBe(true);

    // 自由删减并追加自定义步骤
    const patchedOptions = state.options.map((opt) =>
      opt.key === 'A'
        ? {
            ...opt,
            steps: [
              { title: '仅做最小查询接口', desc: '返回名称和用法', time: '1 天' },
            ],
          }
        : opt
    );
    const patchRes = await app!.inject({
      method: 'PATCH',
      url: `/api/v1/sessions/${sessionId}/explore-state`,
      payload: { options: patchedOptions },
    });
    expect(patchRes.statusCode).toBe(200);
    const updated = ExploreStateResponseSchema.parse(patchRes.json()).data;
    expect(updated.options.find((o) => o.key === 'A')!.steps).toHaveLength(1);
  });

  it('ships updated idea_mentor_agent prompt and skill enforcing explore-before-plan rules', () => {
    const repoRoot = path.resolve(import.meta.dirname, '../../..');
    const agentYaml = fs.readFileSync(
      path.join(repoRoot, 'runtime/agents/idea_mentor_agent.yaml'),
      'utf-8'
    );
    const skillMd = fs.readFileSync(
      path.join(repoRoot, 'runtime/skills/idea-discovery-mentor.md'),
      'utf-8'
    );
    expect(agentYaml).toContain('严禁抢跑拆解或私自排期');
    expect(agentYaml).toContain('信息已经足够，可以开始规划方案');
    expect(skillMd).toContain('禁止抢跑出计划');
    expect(skillMd).toContain('需求探索_对话记录.md');
  });
});
