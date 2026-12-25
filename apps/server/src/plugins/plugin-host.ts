import { and, desc, eq } from 'drizzle-orm';
import { db, sqlite } from '../db/index.js';
import { pluginRecords } from '../db/schema.js';
import { listTasks } from '../domain/task-service.js';
import { listJobs } from '../domain/job-service.js';
import { getReadingOverview } from '../domain/knowledge-service.js';
import {
  discoverPlugins,
  findPluginByCategory,
  findPluginByIdOrCategory,
  getPluginById,
  listPlugins,
  type PluginManifestV3,
} from './plugin-registry.js';

export {
  discoverPlugins,
  findPluginByCategory,
  findPluginByIdOrCategory,
  getPluginById,
  listPlugins,
  type PluginManifestV3,
};

/**
 * 声明式 Mobile SDUI 卡片契约生成器：
 * 完全由 manifest.json 的 ui.mobile.sdui 驱动，严禁按 pluginId 硬编码分支。
 */
export function buildMobileHubCard(pluginId: string) {
  const plugin = getPluginById(pluginId);
  if (!plugin) throw new Error(`Plugin not found: ${pluginId}`);

  const sdui = plugin.ui?.mobile?.sdui ?? {
    summaryMode: 'tasks' as const,
    extraMetric: 'none' as const,
  };
  const quickActions = sdui.quickAction ? [sdui.quickAction] : [];

  if (sdui.summaryMode === 'records') {
    const whereClause = sdui.recordType
      ? and(eq(pluginRecords.pluginId, plugin.id), eq(pluginRecords.recordType, sdui.recordType))
      : eq(pluginRecords.pluginId, plugin.id);

    const rows = db
      .select({ dataJson: pluginRecords.dataJson })
      .from(pluginRecords)
      .where(whereClause)
      .orderBy(desc(pluginRecords.updatedAt))
      .all();

    return {
      schemaVersion: plugin.ui?.mobile?.schemaVersion ?? '1.0',
      pluginId: plugin.id,
      title: plugin.name,
      categoryDir: plugin.categoryDir,
      blocks: [
        {
          type: 'MetricRow',
          items: [
            { label: sdui.activeLabel ?? '已入库记录', value: `${rows.length} 条` },
            { label: sdui.doneLabel ?? '模式', value: '声明式记录' },
          ],
        },
        {
          type: 'RecordList',
          title: sdui.listTitle ?? '最近记录',
          items: rows.slice(0, 3).map((r) => r.dataJson),
        },
      ],
      quickActions,
    };
  }

  if (sdui.summaryMode === 'knowledge') {
    const overview = getReadingOverview();
    return {
      schemaVersion: plugin.ui?.mobile?.schemaVersion ?? '1.0',
      pluginId: plugin.id,
      title: plugin.name,
      categoryDir: plugin.categoryDir,
      blocks: [
        {
          type: 'MetricRow',
          items: [
            { label: sdui.activeLabel ?? '书库与资料', value: `${overview.totalSources} 本/篇` },
            { label: sdui.doneLabel ?? 'FTS5 知识切片', value: `${overview.totalChunks} 条` },
          ],
        },
        {
          type: 'SourceList',
          title: sdui.listTitle ?? '最近阅读与笔记',
          items: overview.recentSources.slice(0, 3).map((s) => ({
            id: s.id,
            title: s.title,
            sourceType: s.sourceType,
          })),
        },
      ],
      quickActions,
    };
  }

  const allTasks = listTasks();
  const pluginTasks = allTasks.filter(
    (t) =>
      t.ownerPluginId === plugin.id ||
      (!t.ownerPluginId && Boolean(plugin.categoryDir) && t.categoryDir === plugin.categoryDir)
  );
  const activeCount = pluginTasks.filter((t) => t.status === 'doing' || t.status === 'todo').length;
  const doneCount = pluginTasks.filter((t) => t.status === 'done').length;

  const metricItems: Array<{ label: string; value: string }> = [
    { label: sdui.activeLabel ?? '进行中', value: String(activeCount) },
    { label: sdui.doneLabel ?? '已完成', value: String(doneCount) },
  ];

  if (sdui.extraMetric === 'running_jobs') {
    const jobs = listJobs();
    const runningJobs = jobs.filter((j) => j.status === 'running' || j.status === 'queued').length;
    metricItems.push({ label: '异步队列', value: String(runningJobs) });
  } else if (sdui.extraMetric === 'sandbox_count') {
    const row = sqlite
      .prepare(
        "SELECT COUNT(*) as c FROM plugin_records WHERE plugin_id = ? AND record_type = 'sandbox_state'"
      )
      .get(plugin.id) as { c: number };
    metricItems.push({ label: '隔离沙箱', value: String(row.c) });
  }

  return {
    schemaVersion: plugin.ui?.mobile?.schemaVersion ?? '1.0',
    pluginId: plugin.id,
    title: plugin.name,
    categoryDir: plugin.categoryDir,
    blocks: [
      {
        type: 'MetricRow',
        items: metricItems,
      },
      {
        type: 'TaskList',
        title: sdui.listTitle ?? '近期任务',
        items: pluginTasks.slice(0, 3).map((t) => ({
          id: t.id,
          code: t.displayCode,
          title: t.title,
          status: t.status,
        })),
      },
    ],
    quickActions,
  };
}
