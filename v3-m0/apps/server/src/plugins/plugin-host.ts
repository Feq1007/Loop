import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { config, isInsideDir } from '../config.js';
import { sqlite } from '../db/index.js';
import { listTasks } from '../domain/task-service.js';
import { listJobs } from '../domain/job-service.js';
import { getReadingOverview } from '../domain/knowledge-service.js';

const ManifestSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  version: z.string().default('3.0.0'),
  apiVersion: z.string().default('3.0'),
  categoryDir: z.string().optional(),
  description: z.string().optional(),
  permissions: z.array(z.string()).default([]),
  dataScope: z.string().optional(),
  ui: z
    .object({
      web: z
        .object({
          hub: z.string().nullable().optional(),
          taskWorkspace: z.string().nullable().optional(),
          personalTab: z.string().nullable().optional(),
          standalone: z.boolean().optional(),
        })
        .optional(),
      mobile: z
        .object({
          schemaVersion: z.string().default('1.0'),
          hubCardEndpoint: z.string().optional(),
          taskSummaryEndpoint: z.string().optional(),
        })
        .optional(),
    })
    .optional(),
  events: z.record(z.unknown()).optional(),
  ai: z
    .object({
      agents: z.array(z.string()).optional(),
      skills: z.array(z.string()).optional(),
      tools: z.array(z.any()).optional(),
    })
    .optional(),
});

export type PluginManifestV3 = z.infer<typeof ManifestSchema> & {
  pluginDir: string;
};

let registry = new Map<string, PluginManifestV3>();

/**
 * 零侵入插件自动发现与热重载（消除主壳硬编码与遮蔽顺序问题）
 */
export function discoverPlugins(): PluginManifestV3[] {
  const next = new Map<string, PluginManifestV3>();
  if (!fs.existsSync(config.pluginsRoot)) {
    registry = next;
    return [];
  }

  for (const entry of fs.readdirSync(config.pluginsRoot, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name.startsWith('_')) continue;
    const pDir = path.join(config.pluginsRoot, entry.name);
    if (!isInsideDir(config.pluginsRoot, pDir)) continue;
    const manifestPath = path.join(pDir, 'manifest.json');
    if (!fs.existsSync(manifestPath)) continue;

    try {
      const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
      const parsed = ManifestSchema.parse(raw);
      next.set(parsed.id, { ...parsed, pluginDir: pDir });
    } catch (err) {
      console.error(`[PluginHost] Invalid manifest at ${manifestPath}:`, (err as Error).message);
    }
  }

  registry = next;
  return Array.from(registry.values());
}

export function listPlugins(): Array<Omit<PluginManifestV3, 'pluginDir'>> {
  if (registry.size === 0) discoverPlugins();
  return Array.from(registry.values()).map(({ pluginDir: _d, ...rest }) => rest);
}

export function findPluginByCategory(categoryDir: string): Omit<PluginManifestV3, 'pluginDir'> | null {
  if (registry.size === 0) discoverPlugins();
  for (const p of registry.values()) {
    if (p.categoryDir === categoryDir) {
      const { pluginDir: _d, ...rest } = p;
      return rest;
    }
  }
  return null;
}

/**
 * Mobile SDUI 声明式卡片契约生成器
 * 插件无需编写原生 App 代码，即可向移动端输出标准化 MetricRow / Checklist / Action 卡片
 */
export function buildMobileHubCard(pluginId: string) {
  if (registry.size === 0) discoverPlugins();
  const plugin = registry.get(pluginId);
  if (!plugin) throw new Error(`Plugin not found: ${pluginId}`);

  if (pluginId === 'video-studio') {
    const vidTasks = listTasks({ categoryDir: '03_视频制作' });
    const activeCount = vidTasks.filter((t) => t.status === 'doing' || t.status === 'todo').length;
    const doneCount = vidTasks.filter((t) => t.status === 'done').length;
    const jobs = listJobs();
    const runningJobs = jobs.filter((j) => j.status === 'running' || j.status === 'queued').length;

    return {
      schemaVersion: '1.0',
      pluginId,
      title: plugin.name,
      categoryDir: plugin.categoryDir,
      blocks: [
        {
          type: 'MetricRow',
          items: [
            { label: '制作中', value: String(activeCount) },
            { label: '已闭环', value: String(doneCount) },
            { label: '拉片队列', value: String(runningJobs) },
          ],
        },
        {
          type: 'TaskList',
          title: '近期视频项目',
          items: vidTasks.slice(0, 3).map((t) => ({
            id: t.id,
            code: t.displayCode,
            title: t.title,
            status: t.status,
          })),
        },
      ],
      quickActions: [
        { id: 'new_video_idea', label: '+ 语音记视频灵感', route: '/capture?category=03_视频制作' },
      ],
    };
  }

  if (pluginId === 'wealth-ledger') {
    const row = sqlite
      .prepare("SELECT COUNT(*) as c FROM plugin_records WHERE plugin_id = 'wealth-ledger'")
      .get() as { c: number };
    const recent = sqlite
      .prepare(
        "SELECT data_json FROM plugin_records WHERE plugin_id = 'wealth-ledger' ORDER BY updated_at DESC LIMIT 3"
      )
      .all() as Array<{ data_json: string }>;

    return {
      schemaVersion: '1.0',
      pluginId,
      title: plugin.name,
      categoryDir: plugin.categoryDir,
      blocks: [
        {
          type: 'MetricRow',
          items: [
            { label: '已入库流水', value: `${row.c} 笔` },
            { label: 'AI 分类模式', value: '本地规则+小模型' },
          ],
        },
        {
          type: 'RecordList',
          title: '最近账单记录',
          items: recent.map((r) => JSON.parse(r.data_json)),
        },
      ],
      quickActions: [
        { id: 'quick_expense', label: '+ 语音/文本速记一笔', route: '/plugins/wealth-ledger/quick-add' },
      ],
    };
  }

  if (pluginId === 'reading') {
    const overview = getReadingOverview();
    return {
      schemaVersion: '1.0',
      pluginId,
      title: plugin.name,
      categoryDir: plugin.categoryDir,
      blocks: [
        {
          type: 'MetricRow',
          items: [
            { label: '书库与资料', value: `${overview.totalSources} 本/篇` },
            { label: 'FTS5 知识切片', value: `${overview.totalChunks} 条` },
          ],
        },
        {
          type: 'SourceList',
          title: '最近阅读与笔记',
          items: overview.recentSources.slice(0, 3).map((s) => ({
            id: s.id,
            title: s.title,
            sourceType: s.sourceType,
          })),
        },
      ],
      quickActions: [
        { id: 'search_knowledge', label: '检索书摘与笔记', route: '/knowledge/search' },
      ],
    };
  }

  if (pluginId === 'dev-studio') {
    const devTasks = listTasks({ categoryDir: '05_开发计划' });
    const activeCount = devTasks.filter((t) => t.status === 'doing' || t.status === 'todo').length;
    const doneCount = devTasks.filter((t) => t.status === 'done').length;
    const sandboxes = sqlite
      .prepare("SELECT COUNT(*) as c FROM plugin_records WHERE plugin_id = 'dev-studio' AND record_type = 'sandbox_state'")
      .get() as { c: number };

    return {
      schemaVersion: '1.0',
      pluginId,
      title: plugin.name,
      categoryDir: plugin.categoryDir,
      blocks: [
        {
          type: 'MetricRow',
          items: [
            { label: '开发中', value: String(activeCount) },
            { label: '已合入闭环', value: String(doneCount) },
            { label: '隔离沙箱', value: String(sandboxes.c) },
          ],
        },
        {
          type: 'TaskList',
          title: '近期开发任务',
          items: devTasks.slice(0, 3).map((t) => ({
            id: t.id,
            code: t.displayCode,
            title: t.title,
            status: t.status,
          })),
        },
      ],
      quickActions: [
        { id: 'new_dev_task', label: '+ 新建开发任务', route: '/category/05_开发计划' },
      ],
    };
  }

  return {
    schemaVersion: '1.0',
    pluginId,
    title: plugin.name,
    blocks: [{ type: 'MarkdownView', content: plugin.description || '标准 v3 插件' }],
    quickActions: [],
  };
}
