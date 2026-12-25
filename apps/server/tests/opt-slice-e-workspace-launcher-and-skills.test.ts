import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  CrystallizeGoalResponseSchema,
  DetectedLauncherListResponseSchema,
  LaunchWorkspaceResponseSchema,
  WorkspaceLauncherPrefsResponseSchema,
} from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv('workplatform-opt-slice-e-');
const customRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'workplatform-ws-root-'));

let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;
let schemaModule: typeof import('../src/db/schema.js') | undefined;
let configModule: typeof import('../src/config.js') | undefined;
let launcherService: typeof import('../src/domain/workspace-launcher-service.js') | undefined;

const capturedCalls: Array<{
  launcher: string;
  executable: string;
  args: string[];
  cwd: string;
  env: Record<string, string | undefined>;
}> = [];

beforeAll(async () => {
  const { buildApp } = await import('../src/app.js');
  dbModule = await import('../src/db/index.js');
  schemaModule = await import('../src/db/schema.js');
  configModule = await import('../src/config.js');
  launcherService = await import('../src/domain/workspace-launcher-service.js');

  launcherService.setLauncherExecutorForTest((call) => {
    capturedCalls.push(call);
    return { launched: true, message: `mock launched ${call.launcher}` };
  });

  app = await buildApp({ logger: false });
  await app.ready();
});

afterAll(async () => {
  launcherService?.setLauncherExecutorForTest(null);
  await app?.close();
  dbModule?.sqlite.close();
  fs.rmSync(customRoot, { recursive: true, force: true });
  env.restore();
});

describe('Slice 1: external skill launcher, dedicated goal directories & interactive MCP', () => {
  it('prepares explore workspace, checks schedule, crystallizes goal with migrated materials, and supports dual MCP write modes', async () => {
    const { eq } = await import('drizzle-orm');

    // 1. Detect launchers & persist custom workspaceRoot + interactive_direct mode
    const appsRes = await app!.inject({ method: 'GET', url: '/api/v1/launcher/apps' });
    expect(appsRes.statusCode).toBe(200);
    const apps = DetectedLauncherListResponseSchema.parse(appsRes.json()).data;
    expect(apps.some((a) => a.id === 'explorer' && a.available)).toBe(true);

    const prefsRes = await app!.inject({
      method: 'PUT',
      url: '/api/v1/launcher/prefs',
      payload: {
        workspaceRoot: customRoot,
        defaultLauncher: 'explorer',
        mcpWriteMode: 'interactive_direct',
      },
    });
    expect(prefsRes.statusCode).toBe(200);
    const prefs = WorkspaceLauncherPrefsResponseSchema.parse(prefsRes.json()).data;
    expect(prefs.effectiveWorkspaceRoot).toBe(path.resolve(customRoot));

    // 2. Prepare temp explore workspace for a new flash idea
    capturedCalls.length = 0;
    const prepRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/explore/prepare',
      payload: {
        title: '打造个人知识视频工作流',
        note: '先调研脚本结构与剪辑自动化方案',
        referenceUrl: 'https://example.com/ref-article',
        tags: ['视频', '探索'],
        launcher: 'explorer',
        autoLaunch: true,
      },
    });
    expect(prepRes.statusCode).toBe(200);
    const prepared = LaunchWorkspaceResponseSchema.parse(prepRes.json()).data;
    expect(prepared.launched).toBe(true);
    expect(prepared.relativePath.startsWith('_explore_tmp/')).toBe(true);
    expect(fs.existsSync(prepared.promptFilePath)).toBe(true);
    expect(fs.existsSync(prepared.skillPath)).toBe(true);
    expect(fs.existsSync(path.join(prepared.dirPath, 'AGENTS.md'))).toBe(true);
    expect(fs.existsSync(path.join(prepared.dirPath, '.mcp.json'))).toBe(true);

    // Ensure zero secret leakage in generated .mcp.json or spawned env
    const mcpJsonText = fs.readFileSync(path.join(prepared.dirPath, '.mcp.json'), 'utf8');
    expect(mcpJsonText).not.toContain(configModule!.config.internalSecret);
    expect(capturedCalls.length).toBe(1);
    expect(capturedCalls[0].env.WORKPLATFORM_INTERNAL_SECRET).toBeUndefined();
    expect(capturedCalls[0].env.WORKPLATFORM_CAP_TOKEN_SECRET).toBeUndefined();
    expect(capturedCalls[0].env.DEEPSEEK_API_KEY).toBeUndefined();

    // 3. User/external AI drops research notes & materials in temp explore dir
    fs.writeFileSync(path.join(prepared.dirPath, 'materials', 'research.md'), '# 调研摘要\n内容OK', 'utf8');
    fs.writeFileSync(path.join(prepared.dirPath, 'notes', 'plan.md'), '# 方案笔记\n两阶段推进', 'utf8');

    // 4. Call MCP workbench.schedule.check via internal secret + external-interactive header
    const schedRes = await app!.inject({
      method: 'POST',
      url: '/mcp',
      headers: {
        'x-internal-secret': configModule!.config.internalSecret,
        'x-mcp-client': 'external-interactive',
      },
      payload: {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'workbench.schedule.check',
          arguments: {},
        },
      },
    });
    expect(schedRes.statusCode).toBe(200);
    const schedPayload = JSON.parse(schedRes.json().result.content[0].text);
    expect(schedPayload.prefs.dailyFocusMinutes).toBeGreaterThan(0);

    // 5. Call MCP workbench.goals.crystallize_from_explore in default interactive_direct mode
    const crystRes = await app!.inject({
      method: 'POST',
      url: '/mcp',
      headers: {
        'x-internal-secret': configModule!.config.internalSecret,
        'x-mcp-client': 'external-interactive',
      },
      payload: {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'workbench.goals.crystallize_from_explore',
          arguments: {
            ideaTaskId: prepared.ideaTaskId,
            exploreDir: prepared.dirPath,
            title: '个人知识视频自动化',
            description: '完成第一期可复用流程',
            priority: 3,
            stages: [{ title: '阶段一：脚本模板', outcome: '确定 3 分钟口播脚本结构' }],
            tasks: [
              {
                title: '整理参考链接与大纲',
                categoryDir: '03_视频制作',
                stageIndex: 0,
                estimatedMinutes: 45,
                closureType: 'note',
              },
              {
                title: '录制样片测试',
                categoryDir: '03_视频制作',
                stageIndex: 0,
                estimatedMinutes: 60,
                closureType: 'file',
                dependsOnIndices: [0],
              },
            ],
            autoSchedule: true,
            lockSchedule: false,
            memoriesToPropose: [{ scope: 'video-studio', type: 'semantic', content: '偏好 3 分钟内节奏紧凑的视频结构' }],
            idempotencyKey: 'slice-e-cryst-1',
          },
        },
      },
    });
    expect(crystRes.statusCode).toBe(200);
    const crystRaw = JSON.parse(crystRes.json().result.content[0].text);
    const cryst = CrystallizeGoalResponseSchema.parse({ data: crystRaw }).data;

    expect(cryst.relativeWorkspacePath.startsWith('goals/')).toBe(true);
    expect(cryst.createdTaskIds).toHaveLength(2);
    expect(cryst.migratedFiles).toContain('research.md');
    expect(cryst.migratedFiles).toContain('notes/plan.md');
    expect(cryst.migratedFiles).toContain('EXPLORE_BRIEF.md');
    expect(fs.existsSync(path.join(cryst.workspacePath, 'GOAL.md'))).toBe(true);
    expect(fs.existsSync(path.join(cryst.workspacePath, 'materials', 'research.md'))).toBe(true);
    expect(fs.existsSync(path.join(cryst.workspacePath, 'materials', 'notes', 'plan.md'))).toBe(true);
    expect(fs.existsSync(path.join(cryst.workspacePath, 'materials', 'EXPLORE_BRIEF.md'))).toBe(true);

    // Original idea task marked done with linkedGoalId
    const ideaRow = dbModule!.db
      .select()
      .from(schemaModule!.tasks)
      .where(eq(schemaModule!.tasks.id, prepared.ideaTaskId!))
      .get();
    expect(ideaRow?.status).toBe('done');
    expect(ideaRow?.metaJson?.linkedGoalId).toBe(cryst.goalId);

    // 6. Launch goal workspace directly & launch by child task (resolves parent goal dir + CURRENT_FOCUS.md)
    capturedCalls.length = 0;
    const openGoalRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/launcher/open',
      payload: { targetType: 'goal', targetId: cryst.goalId, launcher: 'explorer', newSession: false },
    });
    expect(openGoalRes.statusCode).toBe(200);
    expect(LaunchWorkspaceResponseSchema.parse(openGoalRes.json()).data.dirPath).toBe(cryst.workspacePath);

    const openTaskRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/launcher/open',
      payload: { targetType: 'task', targetId: cryst.createdTaskIds[0], launcher: 'explorer', newSession: true },
    });
    expect(openTaskRes.statusCode).toBe(200);
    const taskLaunch = LaunchWorkspaceResponseSchema.parse(openTaskRes.json()).data;
    expect(taskLaunch.dirPath).toBe(cryst.workspacePath);
    expect(fs.existsSync(path.join(cryst.workspacePath, 'CURRENT_FOCUS.md'))).toBe(true);

    // 7. Switch to proposal_gate -> external-interactive write tool creates a pending proposal instead of executing
    await app!.inject({
      method: 'PUT',
      url: '/api/v1/launcher/prefs',
      payload: { mcpWriteMode: 'proposal_gate' },
    });
    const gatedRes = await app!.inject({
      method: 'POST',
      url: '/mcp',
      headers: {
        'x-internal-secret': configModule!.config.internalSecret,
        'x-mcp-client': 'external-interactive',
      },
      payload: {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'workbench.tasks.create_idea',
          arguments: { title: '不应直接落库', idempotencyKey: 'gated-test-1' },
        },
      },
    });
    expect(gatedRes.statusCode).toBe(200);
    const gatedPayload = JSON.parse(gatedRes.json().result.content[0].text);
    expect(gatedPayload.mode).toBe('proposal_intercepted');
    expect(gatedPayload.status).toBe('pending_approval');
  });
});
