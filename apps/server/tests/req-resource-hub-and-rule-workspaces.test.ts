import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  ArchiveFileToHubAssetsResponseSchema,
  CreateWorkspaceByRuleResponseSchema,
  HubAssetBrowseResponseSchema,
  HubAssetItemResponseSchema,
  HubAssetTextPreviewResponseSchema,
  HubSkillsListResponseSchema,
  HubToolItemResponseSchema,
  HubToolsListResponseSchema,
  MarkdownContentResponseSchema,
  WorkspaceCategoryRuleListResponseSchema,
  WorkspaceLauncherPrefsResponseSchema,
} from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv('workplatform-resource-hub-');
const wsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'workplatform-rule-ws-'));
const hubRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'workplatform-res-hub-'));

let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;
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
  fs.rmSync(wsRoot, { recursive: true, force: true });
  fs.rmSync(hubRoot, { recursive: true, force: true });
  env.restore();
});

describe('REQ-20261228-01: resource hub (tools/assets/skills) and rule-based workspace creation', () => {
  it('supports rule-based workspace creation, sequential codes, idea migration, and MCP create_by_rule', async () => {
    // Configure separate workspaceRoot and resourceHubRoot
    const prefsRes = await app!.inject({
      method: 'PUT',
      url: '/api/v1/launcher/prefs',
      payload: {
        workspaceRoot: wsRoot,
        resourceHubRoot: hubRoot,
        defaultLauncher: 'explorer',
        mcpWriteMode: 'interactive_direct',
      },
    });
    expect(prefsRes.statusCode).toBe(200);
    const prefs = WorkspaceLauncherPrefsResponseSchema.parse(prefsRes.json()).data;
    expect(prefs.effectiveWorkspaceRoot).toBe(path.resolve(wsRoot));
    expect(prefs.effectiveResourceHubRoot).toBe(path.resolve(hubRoot));

    // 1. Rules list returns all 9 standard category rules
    const rulesRes = await app!.inject({ method: 'GET', url: '/api/v1/workspaces/rules' });
    expect(rulesRes.statusCode).toBe(200);
    const rules = WorkspaceCategoryRuleListResponseSchema.parse(rulesRes.json()).data;
    expect(rules).toHaveLength(9);
    expect(rules.map((r) => r.dir)).toContain('05_开发计划');

    // 2. Create first rule-based workspace with autoLaunch and scrubbed env check
    capturedCalls.length = 0;
    const create1 = await app!.inject({
      method: 'POST',
      url: '/api/v1/workspaces/create-by-rule',
      payload: {
        categoryDir: '05_开发计划',
        title: '字幕批处理引擎',
        parentDir: '工具研发',
        goalNote: '打造本地字幕自动切分脚本',
        tags: ['脚本', '效率'],
        createGoal: true,
        launcher: 'explorer',
        autoLaunch: true,
      },
    });
    expect(create1.statusCode).toBe(200);
    const r1 = CreateWorkspaceByRuleResponseSchema.parse(create1.json()).data;
    expect(r1.displayCode).toMatch(/^DEV-\d{6}-01$/);
    expect(r1.goalId).toBeTruthy();
    expect(r1.launched).toBe(true);
    expect(r1.createdSubfolders).toEqual(['01_需求与设计', '02_源码', '03_测试与文档', '04_发布产物']);
    expect(fs.existsSync(path.join(r1.dirPath, '02_源码'))).toBe(true);
    expect(fs.existsSync(path.join(r1.dirPath, 'README.md'))).toBe(true);
    expect(fs.existsSync(path.join(r1.dirPath, 'CONTEXT.md'))).toBe(true);
    const mcpJson = fs.readFileSync(path.join(r1.dirPath, '.mcp.json'), 'utf8');
    expect(mcpJson).not.toContain(configModule!.config.internalSecret);
    expect(capturedCalls).toHaveLength(1);
    expect(capturedCalls[0].env.WORKPLATFORM_INTERNAL_SECRET).toBeUndefined();

    // 3. Create second workspace in same category -> sequential code increments to 02
    const create2 = await app!.inject({
      method: 'POST',
      url: '/api/v1/workspaces/create-by-rule',
      payload: {
        categoryDir: '05_开发计划',
        title: '视频自动切片工具',
        autoLaunch: false,
      },
    });
    expect(create2.statusCode).toBe(200);
    const r2 = CreateWorkspaceByRuleResponseSchema.parse(create2.json()).data;
    expect(r2.displayCode).toMatch(/^DEV-\d{6}-02$/);

    // 4. Create via MCP workbench.workspaces.create_by_rule
    const mcpRes = await app!.inject({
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
          name: 'workbench.workspaces.create_by_rule',
          arguments: {
            categoryDir: '03_视频制作',
            title: 'AI工具对比实测',
            autoLaunch: false,
            idempotencyKey: 'mcp_rule_ws_1',
          },
        },
      },
    });
    expect(mcpRes.statusCode).toBe(200);
    const mcpBody = mcpRes.json() as { result: { content: Array<{ text: string }> } };
    const parsedMcp = JSON.parse(mcpBody.result.content[0].text) as {
      displayCode: string;
      dirPath: string;
    };
    expect(parsedMcp.displayCode).toMatch(/^VID-\d{6}-01$/);
    expect(fs.existsSync(path.join(parsedMcp.dirPath, '01_文案脚本'))).toBe(true);

    // 5. Negative test: invalid categoryDir and parentDir traversal rejected
    const badCat = await app!.inject({
      method: 'POST',
      url: '/api/v1/workspaces/create-by-rule',
      payload: { categoryDir: '../evil', title: 'bad' },
    });
    expect(badCat.statusCode).toBe(400);

    const badParent = await app!.inject({
      method: 'POST',
      url: '/api/v1/workspaces/create-by-rule',
      payload: { categoryDir: '05_开发计划', title: 'bad', parentDir: '../../outside' },
    });
    expect(badParent.statusCode).toBe(400);
  });

  it('serves tools center, materials center with Range 206 & text preview + archiving, and skills center', async () => {
    // Seed 10_工具目录 (tool + software-catalog.json)
    const toolsDir = path.join(hubRoot, '10_工具目录');
    fs.mkdirSync(path.join(toolsDir, 'ffmpeg-local'), { recursive: true });
    fs.writeFileSync(
      path.join(toolsDir, 'ffmpeg-local', 'tool.json'),
      JSON.stringify({
        id: 'ffmpeg-local',
        name: 'FFmpeg 本地版',
        version: '7.1',
        installType: 'portable-local',
        description: '音视频转码与抽帧',
        launchCmd: 'ffmpeg -version',
        tags: ['视频', '转码'],
      }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(toolsDir, 'software-catalog.json'),
      JSON.stringify({
        items: [{ id: 'blender', name: 'Blender', installType: 'installed', description: '3D 建模' }],
      }),
      'utf8'
    );

    const toolsRes = await app!.inject({ method: 'GET', url: '/api/v1/resources/tools' });
    expect(toolsRes.statusCode).toBe(200);
    const toolsData = HubToolsListResponseSchema.parse(toolsRes.json()).data;
    expect(toolsData.tools.map((t) => t.id)).toEqual(expect.arrayContaining(['ffmpeg-local', 'blender']));

    const createToolRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/resources/tools',
      payload: {
        name: 'Subtitle CLI',
        description: '字幕处理',
        launchCmd: 'node sub.mjs',
        mcpEntry: 'mcp.mjs',
      },
    });
    expect(createToolRes.statusCode).toBe(200);
    const createdTool = HubToolItemResponseSchema.parse(createToolRes.json()).data;
    expect(createdTool.mcpConfig).toBeTruthy();

    const toolReadmeRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/resources/tools/${createdTool.id}/readme`,
    });
    expect(toolReadmeRes.statusCode).toBe(200);
    expect(MarkdownContentResponseSchema.parse(toolReadmeRes.json()).data.content).toContain('Subtitle CLI');

    // Seed 11_素材中心 with image, markdown, html, and archive a workspace output file
    const assetsDir = path.join(hubRoot, '11_素材中心');
    fs.mkdirSync(path.join(assetsDir, '03_图像与贴图'), { recursive: true });
    fs.mkdirSync(path.join(assetsDir, '07_自创素材'), { recursive: true });
    const imgBytes = Buffer.from('0123456789ABCDEFGHIJ', 'utf8');
    fs.writeFileSync(path.join(assetsDir, '03_图像与贴图', 'cover.png'), imgBytes);
    fs.writeFileSync(path.join(assetsDir, '07_自创素材', 'prompt-template.md'), '# 标题\n\n- 条目 1', 'utf8');
    fs.writeFileSync(path.join(assetsDir, '07_自创素材', 'demo.html'), '<h1>hi</h1>', 'utf8');

    // Browse flat + filter
    const browseRes = await app!.inject({
      method: 'GET',
      url: '/api/v1/resources/assets/browse?mode=flat',
    });
    expect(browseRes.statusCode).toBe(200);
    const browsed = HubAssetBrowseResponseSchema.parse(browseRes.json()).data;
    expect(browsed.files.some((f) => f.relPath === '03_图像与贴图/cover.png')).toBe(true);
    expect(browsed.files.some((f) => f.relPath === '07_自创素材/prompt-template.md')).toBe(true);

    // Range 206 streaming preview
    const rangeRes = await app!.inject({
      method: 'GET',
      url: '/api/v1/resources/assets/stream?relPath=03_%E5%9B%BE%E5%83%8F%E4%B8%8E%E8%B4%B4%E5%9B%BE/cover.png',
      headers: { range: 'bytes=0-9' },
    });
    expect(rangeRes.statusCode).toBe(206);
    expect(rangeRes.headers['content-range']).toBe('bytes 0-9/20');
    expect(rangeRes.body).toBe('0123456789');

    // HTML stream includes CSP sandbox
    const htmlStream = await app!.inject({
      method: 'GET',
      url: '/api/v1/resources/assets/stream?relPath=07_%E8%87%AA%E5%88%9B%E7%B4%A0%E6%9D%90/demo.html',
    });
    expect(htmlStream.statusCode).toBe(200);
    expect(htmlStream.headers['content-security-policy']).toContain('sandbox');

    // Text preview
    const textRes = await app!.inject({
      method: 'GET',
      url: '/api/v1/resources/assets/text-preview?relPath=07_%E8%87%AA%E5%88%9B%E7%B4%A0%E6%9D%90/prompt-template.md',
    });
    expect(textRes.statusCode).toBe(200);
    const textData = HubAssetTextPreviewResponseSchema.parse(textRes.json()).data;
    expect(textData.mediaType).toBe('markdown');
    expect(textData.content).toContain('# 标题');

    // Update metadata (favorite + tags)
    const metaRes = await app!.inject({
      method: 'PATCH',
      url: '/api/v1/resources/assets/meta',
      payload: {
        relPath: '07_自创素材/prompt-template.md',
        title: '高复用 Prompt 模板',
        tags: ['Prompt', '高频'],
        favorite: true,
      },
    });
    expect(metaRes.statusCode).toBe(200);
    const updatedAsset = HubAssetItemResponseSchema.parse(metaRes.json()).data;
    expect(updatedAsset.favorite).toBe(true);
    expect(updatedAsset.tags).toEqual(['Prompt', '高频']);

    // Archive a workspace output file into 11_素材中心
    const taskOutput = path.join(wsRoot, 'deliverable.md');
    fs.writeFileSync(taskOutput, '# 可复用交付脚本说明', 'utf8');
    const archiveRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/resources/assets/archive-file',
      payload: {
        sourcePath: taskOutput,
        assetCategoryDir: '07_自创素材',
        title: '交付脚本文档',
        tags: ['归档测试'],
      },
    });
    expect(archiveRes.statusCode).toBe(200);
    const archived = ArchiveFileToHubAssetsResponseSchema.parse(archiveRes.json()).data;
    expect(fs.existsSync(archived.absPath)).toBe(true);

    // Negative security tests: path traversal & out-of-root archive rejected
    const traversal = await app!.inject({
      method: 'GET',
      url: '/api/v1/resources/assets/text-preview?relPath=../../package.json',
    });
    expect(traversal.statusCode).toBe(400);

    const outsideFile = path.join(os.tmpdir(), `outside-secret-${Date.now()}.txt`);
    fs.writeFileSync(outsideFile, 'nope', 'utf8');
    try {
      const badArchive = await app!.inject({
        method: 'POST',
        url: '/api/v1/resources/assets/archive-file',
        payload: { sourcePath: outsideFile, assetCategoryDir: '07_自创素材' },
      });
      expect(badArchive.statusCode).toBe(403);
    } finally {
      fs.rmSync(outsideFile, { force: true });
    }

    // Seed 12_技能中心 (skills-index.json + extra directory)
    const skillsRoot = path.join(hubRoot, '12_技能中心');
    const skillsListDir = path.join(skillsRoot, 'skills');
    fs.mkdirSync(path.join(skillsListDir, 'blender-director'), { recursive: true });
    fs.mkdirSync(path.join(skillsListDir, 'local-helper'), { recursive: true });
    fs.writeFileSync(path.join(skillsListDir, 'blender-director', 'SKILL.md'), '# Blender Director\n\n用于镜头编排', 'utf8');
    fs.writeFileSync(path.join(skillsListDir, 'local-helper', 'SKILL.md'), '---\ndescription: 本地效率助手\n---\n# Helper', 'utf8');
    fs.writeFileSync(
      path.join(skillsRoot, 'skills-index.json'),
      JSON.stringify({
        hubPath: skillsListDir,
        skills: [
          {
            name: 'blender-director',
            primaryFrom: '3.skills-hub',
            allSources: ['3.skills-hub'],
            hasSkillMd: true,
            description: 'Blender 导演技能',
            fromGithub: true,
            githubKind: 'github-pack',
            githubUrl: 'https://github.com/example/blender-skills',
            scenes: ['3D/Blender', '视频制作'],
          },
        ],
      }),
      'utf8'
    );

    const skillsRes = await app!.inject({ method: 'GET', url: '/api/v1/resources/skills' });
    expect(skillsRes.statusCode).toBe(200);
    const skillsData = HubSkillsListResponseSchema.parse(skillsRes.json()).data;
    expect(skillsData.skills.map((s) => s.name)).toEqual(
      expect.arrayContaining(['blender-director', 'local-helper'])
    );
    expect(skillsData.sceneCounts['3D/Blender']).toBe(1);

    const skillMdRes = await app!.inject({
      method: 'GET',
      url: '/api/v1/resources/skills/blender-director/readme',
    });
    expect(skillMdRes.statusCode).toBe(200);
    expect(MarkdownContentResponseSchema.parse(skillMdRes.json()).data.content).toContain('Blender Director');
  });
});
