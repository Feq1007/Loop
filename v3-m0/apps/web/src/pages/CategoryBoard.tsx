import React, { Suspense, lazy, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, ArrowUpRight, LayoutGrid, Puzzle } from 'lucide-react';
import { api } from '../api/client';
import { useUiStore } from '../stores/ui-store';
import { SduiFallbackCard } from '../components/SduiFallbackCard';

// React.lazy 按需代码分割的 4 大 v3 插件专属 Hub
const VideoStudioHub = lazy(() => import('../plugins/video-studio/VideoStudioHub'));
const WealthLedgerHub = lazy(() => import('../plugins/wealth-ledger/WealthLedgerHub'));
const ReadingHub = lazy(() => import('../plugins/reading/ReadingHub'));
const DevStudioHub = lazy(() => import('../plugins/dev-studio/DevStudioHub'));

const PLUGIN_HUB_REGISTRY: Record<string, React.LazyExoticComponent<React.ComponentType>> = {
  'video-studio': VideoStudioHub,
  'wealth-ledger': WealthLedgerHub,
  reading: ReadingHub,
  'dev-studio': DevStudioHub,
};

const STATUS_COLS = [
  { key: 'inbox', label: '收集箱 (Inbox)' },
  { key: 'todo', label: '待启动 (Todo)' },
  { key: 'doing', label: '进行中 (Doing)' },
  { key: 'done', label: '已闭环 (Done)' },
];

export function CategoryBoard() {
  const queryClient = useQueryClient();
  const categoryDir = useUiStore((s) => s.activeCategoryDir);
  const navigateTask = useUiStore((s) => s.navigateTask);
  const navigateWealthTask = useUiStore((s) => s.navigateWealthTask);
  const pushToast = useUiStore((s) => s.pushToast);

  const [viewMode, setViewMode] = useState<'plugin' | 'board'>('plugin');
  const [newTitle, setNewTitle] = useState('');
  const [newGoal, setNewGoal] = useState('');
  const [newRefUrl, setNewRefUrl] = useState('');
  const [promoteTargets, setPromoteTargets] = useState<Record<string, string>>({});

  const { data: health } = useQuery({ queryKey: ['health'], queryFn: api.getHealth });
  const { data: plugins = [] } = useQuery({ queryKey: ['plugins'], queryFn: api.listPlugins });
  const { data: tasks = [] } = useQuery({
    queryKey: ['tasks', categoryDir],
    queryFn: () => api.listTasks({ categoryDir }),
  });

  // 严格先查插件注册表，消除硬编码遮蔽
  const matchedPlugin = plugins.find((p) => p.categoryDir === categoryDir) || null;
  const LazyPluginHub = matchedPlugin ? PLUGIN_HUB_REGISTRY[matchedPlugin.id] : undefined;

  const { data: sduiCard } = useQuery({
    queryKey: ['plugin-sdui', matchedPlugin?.id],
    queryFn: () => api.getPluginHubCard(matchedPlugin!.id),
    enabled: Boolean(matchedPlugin && !LazyPluginHub),
  });

  const createMut = useMutation({
    mutationFn: () =>
      api.createTask({
        categoryDir,
        title: newTitle.trim(),
        goalNote: newGoal.trim() || undefined,
        referenceUrl: newRefUrl.trim() || undefined,
      }),
    onSuccess: (t) => {
      setNewTitle('');
      setNewGoal('');
      setNewRefUrl('');
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      pushToast({ title: `已创建 ${t.displayCode}`, body: t.title, tone: 'pine' });
    },
    onError: (err) => pushToast({ title: '创建失败', body: (err as Error).message, tone: 'terra' }),
  });

  const promoteMut = useMutation({
    mutationFn: ({
      id,
      targetCategoryDir,
      expectedVersion,
    }: {
      id: string;
      targetCategoryDir: string;
      expectedVersion: number;
    }) => api.promoteTask(id, { targetCategoryDir, expectedVersion }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      pushToast({
        title: `已转化并自动点火：${res.promotedTask.displayCode}`,
        body: `进入 ${res.promotedTask.categoryDir}`,
        tone: 'pine',
      });
      if (res.promotedTask.categoryDir === '08_财富记录') {
        navigateWealthTask(res.promotedTask.id);
      } else {
        navigateTask(res.promotedTask.id);
      }
    },
    onError: (err) => pushToast({ title: '转化失败', body: (err as Error).message, tone: 'terra' }),
  });

  const catLabel = health?.categories?.[categoryDir]?.label || categoryDir;
  const showPlugin = Boolean(matchedPlugin) && viewMode === 'plugin';

  return (
    <>
      <div className="wp-page-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <h1 className="wp-page-title">{catLabel}</h1>
            <span className="wp-badge wp-badge-muted">{categoryDir}</span>
            {matchedPlugin ? (
              <span className="wp-badge wp-badge-terra">v3 插件：{matchedPlugin.id}</span>
            ) : null}
          </div>
          <div className="wp-page-sub">
            {matchedPlugin?.description || '标准分类任务看板 · 支持强闭环验收与 Vault 投影'}
          </div>
        </div>

        {matchedPlugin ? (
          <div className="wp-tabs">
            <button
              className={`wp-tab ${viewMode === 'plugin' ? 'active' : ''}`}
              onClick={() => setViewMode('plugin')}
            >
              <Puzzle size={13} style={{ marginRight: 5, verticalAlign: -2 }} />
              插件专属工作台
            </button>
            <button
              className={`wp-tab ${viewMode === 'board' ? 'active' : ''}`}
              onClick={() => setViewMode('board')}
            >
              <LayoutGrid size={13} style={{ marginRight: 5, verticalAlign: -2 }} />
              通用任务看板 ({tasks.length})
            </button>
          </div>
        ) : null}
      </div>

      {showPlugin ? (
        LazyPluginHub ? (
          <Suspense
            fallback={
              <div className="wp-card" style={{ color: 'var(--ink-muted)' }}>
                正在按需懒加载 {matchedPlugin!.name} 模块...
              </div>
            }
          >
            <LazyPluginHub />
          </Suspense>
        ) : sduiCard ? (
          <SduiFallbackCard card={sduiCard} onOpenTask={navigateTask} />
        ) : null
      ) : (
        <>
          {/* Quick Create Form */}
          <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                style={{ flex: 2, minWidth: 200 }}
                placeholder={`在 ${catLabel} 新建任务标题...`}
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
              />
              <input
                style={{ flex: 2, minWidth: 180 }}
                placeholder="目标说明（可选）"
                value={newGoal}
                onChange={(e) => setNewGoal(e.target.value)}
              />
              <input
                style={{ flex: 1, minWidth: 160 }}
                placeholder="参考链接 URL（可选）"
                value={newRefUrl}
                onChange={(e) => setNewRefUrl(e.target.value)}
              />
              <button
                className="wp-btn wp-btn-primary"
                disabled={!newTitle.trim() || createMut.isPending}
                onClick={() => createMut.mutate()}
              >
                <Plus size={14} /> 新建任务
              </button>
            </div>
          </div>

          {/* 4-column Status Board */}
          <div className="wp-grid-2">
            {STATUS_COLS.map((col) => {
              const items = tasks.filter((t) => t.status === col.key);
              if (col.key === 'inbox' && categoryDir !== '01_idea记录' && items.length === 0) {
                return null;
              }
              return (
                <div key={col.key} className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 14 }}>{col.label}</strong>
                    <span className="wp-badge wp-badge-muted">{items.length}</span>
                  </div>
                  {items.length === 0 ? (
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)', padding: '8px 0' }}>暂无任务</div>
                  ) : (
                    items.map((t) => (
                      <div key={t.id} className="wp-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                        <div
                          style={{ display: 'flex', justifyContent: 'space-between', gap: 8, cursor: 'pointer' }}
                          onClick={() => navigateTask(t.id)}
                        >
                          <div>
                            <span className="wp-badge wp-badge-muted" style={{ marginRight: 6 }}>
                              {t.displayCode}
                            </span>
                            <strong style={{ fontSize: 13 }}>{t.title}</strong>
                          </div>
                          <span className="wp-badge wp-badge-cobalt">P{t.priority}</span>
                        </div>
                        {t.goalNote ? (
                          <div style={{ fontSize: 12, color: 'var(--ink-2)' }}>{t.goalNote.slice(0, 100)}</div>
                        ) : null}
                        {categoryDir === '01_idea记录' && !t.promotedToTaskId && t.status !== 'done' ? (
                          <div style={{ display: 'flex', gap: 6, marginTop: 2 }}>
                            <select
                              value={promoteTargets[t.id] || t.recommendedCategoryDir || '08_财富记录'}
                              onChange={(e) =>
                                setPromoteTargets((prev) => ({ ...prev, [t.id]: e.target.value }))
                              }
                              style={{ flex: 1, fontSize: 11.5, padding: '4px 6px' }}
                            >
                              <option value="08_财富记录">转为 08_财富记录 (周期账单同步)</option>
                              <option value="03_视频制作">转为 03_视频制作 (自动拉片/选题)</option>
                              <option value="05_开发计划">转为 05_开发计划 (自动建沙箱)</option>
                              <option value="02_阅读计划">转为 02_阅读计划</option>
                              <option value="06_个人成长">转为 06_个人成长</option>
                              <option value="09_其他">转为 09_其他</option>
                            </select>
                            <button
                              className="wp-btn wp-btn-pine wp-btn-sm"
                              disabled={promoteMut.isPending}
                              onClick={() =>
                                promoteMut.mutate({
                                  id: t.id,
                                  targetCategoryDir:
                                    promoteTargets[t.id] || t.recommendedCategoryDir || '08_财富记录',
                                  expectedVersion: t.version,
                                })
                              }
                            >
                              <ArrowUpRight size={13} /> 转为任务
                            </button>
                          </div>
                        ) : null}
                      </div>
                    ))
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
