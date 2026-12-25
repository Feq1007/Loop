import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  CreateSpokeTaskResponseSchema,
  MobileHubCardResponseSchema,
  PluginManifestSchema,
  PushSpokeTaskScheduleResponseSchema,
  RegisterSpokeArtifactResponseSchema,
  SpokeWorkspaceResponseSchema,
  TriggerSpokeStageAiResponseSchema,
  UpdateSpokeStageResponseSchema,
  dateKeyInTimeZone,
} from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv('workplatform-phase4-');
let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;
let configModule: typeof import('../src/config.js') | undefined;
let registryModule: typeof import('../src/plugins/plugin-registry.js') | undefined;
let schedulerModule: typeof import('../src/domain/scheduler-service.js') | undefined;

beforeAll(async () => {
  const { buildApp } = await import('../src/app.js');
  dbModule = await import('../src/db/index.js');
  configModule = await import('../src/config.js');
  registryModule = await import('../src/plugins/plugin-registry.js');
  schedulerModule = await import('../src/domain/scheduler-service.js');
  app = await buildApp({ logger: false });
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  dbModule?.sqlite.close();
  env.restore();
});

function parseHHMM(value: string): number {
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}

describe('Phase 4 slice 4.1: Spoke plugin manifest & pipeline engine', () => {
  it('validates all four repository manifests against upgraded strict schema', () => {
    const pluginsRoot = configModule!.config.pluginsRoot;
    const expected = ['video-studio', 'dev-studio', 'wealth-ledger', 'reading'];
    for (const id of expected) {
      const manifestPath = path.join(pluginsRoot, id, 'manifest.json');
      const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
      const parsed = PluginManifestSchema.parse(raw);
      expect(parsed.id).toBe(id);
      expect(parsed.icon).toBeTruthy();
      expect(parsed.hueToken).toBeTruthy();
      expect(parsed.pipeline?.stages.length).toBeGreaterThanOrEqual(3);
      expect(parsed.ui?.mobile?.sdui).toBeTruthy();
    }
  });

  it('rejects hardcoded colors, unsafe external URLs, duplicate stageIds and ghost fields', () => {
    expect(() =>
      PluginManifestSchema.parse({
        id: 'bad-color',
        name: 'Bad Color',
        hueToken: '#ff0000',
      })
    ).toThrow();

    expect(() =>
      PluginManifestSchema.parse({
        id: 'bad-http',
        name: 'Bad HTTP',
        pipeline: {
          stages: [{ stageId: 's1', name: 'S1' }],
          externalEntries: [{ id: 'e1', label: 'HTTP', kind: 'url', target: 'http://example.com' }],
        },
      })
    ).toThrow();

    expect(() =>
      PluginManifestSchema.parse({
        id: 'bad-js',
        name: 'Bad JS',
        pipeline: {
          stages: [{ stageId: 's1', name: 'S1' }],
          externalEntries: [{ id: 'e1', label: 'JS', kind: 'url', target: 'javascript:alert(1)' }],
        },
      })
    ).toThrow();

    expect(() =>
      PluginManifestSchema.parse({
        id: 'dup-stage',
        name: 'Dup Stage',
        pipeline: {
          stages: [
            { stageId: 'same', name: 'First' },
            { stageId: 'same', name: 'Second' },
          ],
        },
      })
    ).toThrow();

    expect(() =>
      PluginManifestSchema.parse({
        id: 'ghost-field',
        name: 'Ghost',
        unknownField: true,
      })
    ).toThrow();
  });

  it('builds declarative mobile hub cards for all four plugins without hardcoded branches', async () => {
    for (const id of ['video-studio', 'dev-studio', 'wealth-ledger', 'reading']) {
      const res = await app!.inject({
        method: 'GET',
        url: `/api/v1/plugins/${id}/mobile/hub-card`,
      });
      expect(res.statusCode).toBe(200);
      const card = MobileHubCardResponseSchema.parse(res.json()).data;
      expect(card.pluginId).toBe(id);
      expect(card.blocks.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('runs full Spoke pipeline loop and syncs core task, CONTEXT.md and unique calendar', async () => {
    const createdRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/plugins/video-studio/tasks',
      payload: {
        title: 'Phase 4 流水线联调视频',
        goalNote: '验证步骤回流与排期联动',
        estimatedMinutes: 60,
        priority: 3,
      },
    });
    expect(createdRes.statusCode).toBe(200);
    const created = CreateSpokeTaskResponseSchema.parse(createdRes.json()).data;
    expect(created.task.ownerPluginId).toBe('video-studio');
    expect(created.totalStages).toBe(6);

    // Negative: invalid link URL rejected
    const badLinkRes = await app!.inject({
      method: 'PATCH',
      url: `/api/v1/plugins/video-studio/tasks/${created.task.id}/stages/publish`,
      payload: {
        done: true,
        closureType: 'link',
        evidenceRef: 'javascript:alert(1)',
        summary: 'bad link',
      },
    });
    expect(badLinkRes.statusCode).toBe(400);

    // Valid link stage completion updates core task progress/status and CONTEXT.md
    const stageRes = await app!.inject({
      method: 'PATCH',
      url: `/api/v1/plugins/video-studio/tasks/${created.task.id}/stages/publish`,
      payload: {
        done: true,
        closureType: 'link',
        evidenceRef: 'https://example.com/video-v1',
        summary: '成片已发布并复盘',
        expectedVersion: created.recordVersion,
      },
    });
    expect(stageRes.statusCode).toBe(200);
    const updated = UpdateSpokeStageResponseSchema.parse(stageRes.json()).data;
    expect(updated.completedStages).toBe(1);
    expect(updated.task.status).toBe('doing');
    expect(updated.task.progress).toContain('1/6');

    // Optimistic lock conflict returns 409
    const staleRes = await app!.inject({
      method: 'PATCH',
      url: `/api/v1/plugins/video-studio/tasks/${created.task.id}/stages/topic`,
      payload: {
        done: true,
        closureType: 'note',
        summary: 'stale write',
        expectedVersion: created.recordVersion,
      },
    });
    expect(staleRes.statusCode).toBe(409);

    const contextPath = path.resolve(env.vaultRoot, created.task.vaultPath, 'CONTEXT.md');
    expect(fs.existsSync(contextPath)).toBe(true);
    const contextText = fs.readFileSync(contextPath, 'utf-8');
    expect(contextText).toContain('## Spoke Pipeline');
    expect(contextText).toContain('[x] publish');

    // Negative: path traversal rejected
    const badArtRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/plugins/video-studio/tasks/${created.task.id}/artifacts`,
      payload: {
        title: 'Bad Artifact',
        vaultPath: '../../etc/passwd',
      },
    });
    expect(badArtRes.statusCode).toBe(400);

    // Register markdown artifact
    const artRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/plugins/video-studio/tasks/${created.task.id}/artifacts`,
      payload: {
        title: '首版口播脚本',
        artifactType: 'script_markdown',
        fileName: 'script_v1.md',
        content: '# 口播脚本\n欢迎观看本期视频。',
        stageId: 'script',
      },
    });
    expect(artRes.statusCode).toBe(200);
    const artBody = RegisterSpokeArtifactResponseSchema.parse(artRes.json()).data;
    expect(artBody.artifact.title).toBe('首版口播脚本');
    expect(artBody.item.artifacts.length).toBe(1);

    // Auto push to unique calendar respects personal schedule preferences
    const pushRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/plugins/video-studio/tasks/${created.task.id}/push-schedule`,
      payload: {
        stageId: 'script',
        durationMinutes: 45,
      },
    });
    expect(pushRes.statusCode).toBe(200);
    const pushed = PushSpokeTaskScheduleResponseSchema.parse(pushRes.json()).data;
    expect(pushed.conflicts.length).toBe(0);

    const prefs = schedulerModule!.getPersonalSchedulePrefs();
    const tz = configModule!.config.appTimezone;
    const startDate = new Date(pushed.allocation.startAt);
    const dayKey = dateKeyInTimeZone(startDate, tz);
    const [y, m, d] = dayKey.split('-').map(Number);
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const allowedSlots = dow === 0 || dow === 6 ? prefs.weekendSlots : prefs.weekdaySlots;
    const localParts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(startDate);
    const hm =
      Number(localParts.find((p) => p.type === 'hour')?.value ?? '0') * 60 +
      Number(localParts.find((p) => p.type === 'minute')?.value ?? '0');
    const fitsInSlot = allowedSlots.some(
      (slot) => hm >= parseHHMM(slot.start) && hm + 45 <= parseHHMM(slot.end)
    );
    expect(fitsInSlot).toBe(true);

    // AI prep creates linked session with stage agentId
    const aiRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/plugins/video-studio/tasks/${created.task.id}/ai-prep`,
      payload: {
        stageId: 'topic',
        prompt: '帮我准备 3 个切入角度',
        runTurn: false,
      },
    });
    expect(aiRes.statusCode).toBe(200);
    const aiBody = TriggerSpokeStageAiResponseSchema.parse(aiRes.json()).data;
    expect(aiBody.agentId).toBe('brainstorm_agent');
    expect(aiBody.skillId).toBe('idea-brainstorm');
    expect(aiBody.sessionId).toBeTruthy();

    // Workspace reflects updated metrics
    const wsRes = await app!.inject({
      method: 'GET',
      url: '/api/v1/plugins/video-studio/workspace',
    });
    expect(wsRes.statusCode).toBe(200);
    const ws = SpokeWorkspaceResponseSchema.parse(wsRes.json()).data;
    expect(ws.metrics.totalTasks).toBeGreaterThanOrEqual(1);
    expect(ws.metrics.scheduledTasks).toBeGreaterThanOrEqual(1);
    expect(ws.metrics.totalArtifacts).toBeGreaterThanOrEqual(1);
  });

  it('supports a brand new declarative plugin with zero core code changes', async () => {
    const tempPluginsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-demo-plugin-'));
    const pluginDir = path.join(tempPluginsRoot, 'demo-writer');
    fs.mkdirSync(pluginDir, { recursive: true });
    fs.writeFileSync(
      path.join(pluginDir, 'manifest.json'),
      JSON.stringify({
        id: 'demo-writer',
        name: '公众号写作工坊（临时）',
        version: '1.0.0',
        apiVersion: '3.0',
        categoryDir: '09_其他',
        icon: 'pen',
        hueToken: '--c-review',
        permissions: ['tasks:read', 'tasks:update_progress'],
        pipeline: {
          allowAdHocTasks: true,
          stages: [
            { stageId: 'outline', name: '拟定大纲', defaultClosureType: 'note', estimatedMinutes: 30 },
            { stageId: 'draft', name: '初稿写作', defaultClosureType: 'check', estimatedMinutes: 60 },
          ],
        },
        ui: {
          web: { viewMode: 'generic_pipeline' },
          mobile: {
            schemaVersion: '1.0',
            sdui: {
              summaryMode: 'tasks',
              activeLabel: '写作中',
              doneLabel: '已发文',
              listTitle: '近期文章',
              extraMetric: 'none',
            },
          },
        },
      }),
      'utf-8'
    );

    const originalRoot = configModule!.config.pluginsRoot;
    try {
      (configModule!.config as { pluginsRoot: string }).pluginsRoot = tempPluginsRoot;
      registryModule!.discoverPlugins();

      const wsRes = await app!.inject({
        method: 'GET',
        url: '/api/v1/plugins/demo-writer/workspace',
      });
      expect(wsRes.statusCode).toBe(200);
      expect(SpokeWorkspaceResponseSchema.parse(wsRes.json()).data.plugin.id).toBe('demo-writer');

      const taskRes = await app!.inject({
        method: 'POST',
        url: '/api/v1/plugins/demo-writer/tasks',
        payload: { title: '零代码插件验证文章' },
      });
      expect(taskRes.statusCode).toBe(200);
      const taskItem = CreateSpokeTaskResponseSchema.parse(taskRes.json()).data;
      expect(taskItem.task.ownerPluginId).toBe('demo-writer');
      expect(taskItem.task.categoryDir).toBe('09_其他');

      const stageRes = await app!.inject({
        method: 'PATCH',
        url: `/api/v1/plugins/demo-writer/tasks/${taskItem.task.id}/stages/draft`,
        payload: { done: true, closureType: 'check' },
      });
      expect(stageRes.statusCode).toBe(200);
      expect(UpdateSpokeStageResponseSchema.parse(stageRes.json()).data.completedStages).toBe(1);

      const schedRes = await app!.inject({
        method: 'POST',
        url: `/api/v1/plugins/demo-writer/tasks/${taskItem.task.id}/push-schedule`,
        payload: { stageId: 'outline' },
      });
      expect(schedRes.statusCode).toBe(200);
      expect(PushSpokeTaskScheduleResponseSchema.parse(schedRes.json()).data.conflicts).toEqual([]);

      const cardRes = await app!.inject({
        method: 'GET',
        url: '/api/v1/plugins/demo-writer/mobile/hub-card',
      });
      expect(cardRes.statusCode).toBe(200);
      const card = MobileHubCardResponseSchema.parse(cardRes.json()).data;
      expect(card.pluginId).toBe('demo-writer');
      expect(card.blocks[0]).toMatchObject({ type: 'MetricRow' });
    } finally {
      (configModule!.config as { pluginsRoot: string }).pluginsRoot = originalRoot;
      registryModule!.discoverPlugins();
      fs.rmSync(tempPluginsRoot, { recursive: true, force: true });
    }
  });
});
