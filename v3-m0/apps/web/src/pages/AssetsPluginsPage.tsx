import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Layers, Puzzle, RefreshCw, Database, CheckSquare, Search } from 'lucide-react';
import { api, buildVaultStreamUrl } from '../api/client';
import { useUiStore } from '../stores/ui-store';

const CUTOVER_STEPS = [
  'Step 1 · 备份旧版 v2 task.json / .env 与 v3-m0/data/workbench.db',
  'Step 2 · 将 VAULT_ROOT 指向真实目录，执行 npm run migrate:legacy -- --dry-run 核对后正式迁入',
  'Step 3 · 将 .env 的 VAULT_PROJECTION_MODE 从 v3_only 切为 all 开启全量单向投影',
  'Step 4 · 优雅停用旧版 3890 进程，设置 SERVER_PORT=3890，执行 npm run build:web 并启动 v3 双进程',
  'Step 5 · 依次运行 smoke:m0 ~ smoke:m3 与 eval:m4，并在 Expo 手机 App 将端口切回 3890',
];

export function AssetsPluginsPage() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((s) => s.pushToast);

  const [assetQuery, setAssetQuery] = useState('');
  const [assetCat, setAssetCat] = useState('');
  const [migrationReport, setMigrationReport] = useState<Record<string, any> | null>(null);
  const [checkedSteps, setCheckedSteps] = useState<Record<number, boolean>>({});

  const { data: assets = [] } = useQuery({
    queryKey: ['assets', assetCat, assetQuery],
    queryFn: () => api.listAssets({ category: assetCat || undefined, query: assetQuery || undefined }),
  });

  const { data: plugins = [] } = useQuery({ queryKey: ['plugins'], queryFn: api.listPlugins });
  const { data: health } = useQuery({ queryKey: ['health'], queryFn: api.getHealth });

  const refreshPluginsMut = useMutation({
    mutationFn: api.refreshPlugins,
    onSuccess: (list) => {
      void queryClient.invalidateQueries({ queryKey: ['plugins'] });
      pushToast({ title: `插件宿主已热重载（发现 ${list.length} 个 v3 插件）`, tone: 'pine' });
    },
  });

  const dryRunMigMut = useMutation({
    mutationFn: () => api.runLegacyMigrationScan({ dryRun: true }),
    onSuccess: (rep) => {
      setMigrationReport(rep);
      pushToast({ title: '存量目录预演扫描完成（只读未改文件）', tone: 'pine' });
    },
    onError: (err) => pushToast({ title: '扫描失败', body: (err as Error).message, tone: 'terra' }),
  });

  return (
    <>
      <div className="wp-page-header">
        <div>
          <h1 className="wp-page-title">素材中心、v3 插件注册表 & 3890 切接控制台</h1>
          <div className="wp-page-sub">
            11_素材中心 Range 206 流式预览 · 插件热发现 · 存量无损迁移预演 · 主端口切换检查单
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            className="wp-btn"
            disabled={refreshPluginsMut.isPending}
            onClick={() => refreshPluginsMut.mutate()}
          >
            <RefreshCw size={14} /> 热重载 v3 插件
          </button>
          <button
            className="wp-btn wp-btn-cobalt"
            disabled={dryRunMigMut.isPending}
            onClick={() => dryRunMigMut.mutate()}
          >
            <Database size={14} /> 存量迁移预演 (Dry-Run)
          </button>
        </div>
      </div>

      {/* Assets Center */}
      <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15 }}>
            <Layers size={16} color="var(--terra)" /> 11_素材中心 ({assets.length})
          </strong>
          <div style={{ display: 'flex', gap: 6 }}>
            <select value={assetCat} onChange={(e) => setAssetCat(e.target.value)} style={{ fontSize: 12 }}>
              <option value="">全部分类</option>
              <option value="videos">videos</option>
              <option value="audio">audio</option>
              <option value="images">images</option>
              <option value="documents">documents</option>
              <option value="models_3d">models_3d</option>
              <option value="templates">templates</option>
              <option value="other">other</option>
            </select>
            <div style={{ position: 'relative' }}>
              <input
                placeholder="搜索素材标题或标签..."
                value={assetQuery}
                onChange={(e) => setAssetQuery(e.target.value)}
                style={{ paddingLeft: 28, fontSize: 12 }}
              />
              <Search size={13} style={{ position: 'absolute', left: 9, top: 10, color: 'var(--ink-muted)' }} />
            </div>
          </div>
        </div>

        {assets.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
            暂无已登记素材。任务产物归档或移动端附件上传后会自动汇总至此。
          </div>
        ) : (
          <div className="wp-grid-3">
            {assets.map((ast) => {
              const streamUrl = buildVaultStreamUrl(ast.vaultPath);
              const isImg = /\.(png|jpg|jpeg|webp|gif)$/i.test(ast.vaultPath);
              const isVid = /\.(mp4|webm|mov)$/i.test(ast.vaultPath);
              const isAud = /\.(mp3|wav|m4a)$/i.test(ast.vaultPath);
              return (
                <div key={ast.id} className="wp-card-warm" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <strong style={{ fontSize: 13 }}>{ast.title}</strong>
                    <span className="wp-badge wp-badge-cobalt">{ast.assetCategory}</span>
                  </div>
                  <code style={{ fontSize: 11, color: 'var(--ink-2)', wordBreak: 'break-all' }}>
                    {ast.vaultPath}
                  </code>
                  {isImg ? (
                    <img src={streamUrl} alt={ast.title} style={{ width: '100%', maxHeight: 140, objectFit: 'cover', borderRadius: 8 }} />
                  ) : isVid ? (
                    <video controls src={streamUrl} style={{ width: '100%', borderRadius: 8 }} />
                  ) : isAud ? (
                    <audio controls src={streamUrl} style={{ width: '100%' }} />
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Plugin Registry & Migration Dry-Run */}
      <div className="wp-grid-2">
        <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15 }}>
            <Puzzle size={16} color="var(--cobalt)" /> 已发现 v3 插件 ({plugins.length})
          </strong>
          {plugins.map((p) => (
            <div key={p.id} className="wp-card-warm" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>{p.name}</strong>
                <span className="wp-badge wp-badge-pine">v{p.version}</span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-2)' }}>{p.description}</div>
              <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                分类：{p.categoryDir || '全局'} · 权限：{p.permissions.join(', ')}
              </div>
            </div>
          ))}
        </div>

        <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15 }}>
            <CheckSquare size={16} color="var(--pine)" /> 3891 → 3890 主端口切接检查单
          </strong>
          <div style={{ fontSize: 12, color: 'var(--ink-2)' }}>
            当前运行模式：<code>{health?.webUiMode || 'react-spa'}</code> · 投影模式：
            <code>{health?.vaultProjectionMode || 'v3_only'}</code>
          </div>
          {CUTOVER_STEPS.map((label, idx) => (
            <label
              key={idx}
              className="wp-row"
              style={{
                cursor: 'pointer',
                background: checkedSteps[idx] ? 'var(--pine-soft)' : 'var(--surface)',
                borderColor: checkedSteps[idx] ? 'var(--pine-border)' : 'var(--border)',
              }}
            >
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12.5 }}>
                <input
                  type="checkbox"
                  checked={Boolean(checkedSteps[idx])}
                  onChange={() => setCheckedSteps((s) => ({ ...s, [idx]: !s[idx] }))}
                  style={{ marginTop: 3 }}
                />
                <span>{label}</span>
              </div>
            </label>
          ))}
          {migrationReport ? (
            <pre className="wp-code" style={{ fontSize: 11.5 }}>
              {JSON.stringify(migrationReport, null, 2)}
            </pre>
          ) : null}
        </div>
      </div>
    </>
  );
}
