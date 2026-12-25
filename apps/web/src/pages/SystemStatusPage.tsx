import { useQuery } from '@tanstack/react-query';
import { Activity, RefreshCw } from 'lucide-react';
import { api } from '../api/client';
import { PersonalSchedulePrefsCard } from '../components/PersonalSchedulePrefsCard';
import { WorkspaceLauncherPrefsCard } from '../components/WorkspaceLauncherPrefsCard';
import { HarnessConsolePanel } from '../components/HarnessConsolePanel';
import { QueryError } from '../components/QueryError';
import { SkeletonGroup } from '../design-system';
import { errorMessage } from '../lib/format';
import { useUiStore } from '../stores/ui-store';

export function SystemStatusPage() {
  const sseConnected = useUiStore((state) => state.sseConnected);
  const authRequired = useUiStore((state) => Boolean(state.authToken));
  const { data: health, isPending, isError, error, refetch } = useQuery({
    queryKey: ['health'],
    queryFn: api.getHealth,
    refetchInterval: 15_000,
  });

  return (
    <div className="loop-system-page">
      <header className="loop-page-head">
        <div>
          <span className="loop-eyebrow">Profile & System · Local first</span>
          <h1>个人中心与系统设置</h1>
          <p>配置你的个人可支配时间偏好，并查看 Core、AI Worker 与实时连接状态。</p>
        </div>
        <div className="loop-page-head__actions">
          <button
            type="button"
            className="loop-btn loop-btn--ghost"
            onClick={() => void refetch()}
          >
            <RefreshCw size={15} aria-hidden="true" />
            刷新
          </button>
        </div>
      </header>

      <PersonalSchedulePrefsCard />

      <WorkspaceLauncherPrefsCard />

      <HarnessConsolePanel />

      {isError ? (
        <QueryError message={`健康检查失败：${errorMessage(error)}`} onRetry={() => void refetch()} />
      ) : isPending ? (
        <article className="loop-card loop-section-card">
          <SkeletonGroup rows={5} />
        </article>
      ) : health ? (
        <>
          <section className="loop-metric-grid" aria-label="系统健康摘要">
            <div className="loop-metric">
              <div className="loop-metric__top">
                <span className="loop-metric__label">Core</span>
                <span className={`loop-metric__icon is-${health.ok ? 'ok' : 'err'}`}>
                  <Activity size={16} aria-hidden="true" />
                </span>
              </div>
              <strong className={`loop-metric__value is-${health.ok ? 'ok' : 'err'}`}>
                {health.ok ? '在线' : '离线'}
              </strong>
              <span className="loop-metric__detail">{health.service}</span>
            </div>
            <div className="loop-metric">
              <div className="loop-metric__top">
                <span className="loop-metric__label">AI Worker（可选）</span>
              </div>
              <strong className={`loop-metric__value is-${health.workerOnline ? 'ok' : 'warn'}`}>
                {health.workerOnline ? '在线' : '未启用'}
              </strong>
              <span className="loop-metric__detail">可选 · 外部 AI Coding APP 可独立工作</span>
            </div>
            <div className="loop-metric">
              <div className="loop-metric__top">
                <span className="loop-metric__label">SSE Bridge</span>
              </div>
              <strong className={`loop-metric__value is-${sseConnected ? 'ok' : 'warn'}`}>
                {sseConnected ? '实时' : '重连中'}
              </strong>
              <span className="loop-metric__detail">Bearer 头鉴权 · 无 URL token</span>
            </div>
            <div className="loop-metric">
              <div className="loop-metric__top">
                <span className="loop-metric__label">远程鉴权</span>
              </div>
              <strong className={`loop-metric__value is-${health.authRequired ? 'warn' : 'ok'}`}>
                {health.authRequired ? '已开启' : '本地免密'}
              </strong>
              <span className="loop-metric__detail">
                {authRequired ? '浏览器已保存令牌' : '未保存令牌'}
              </span>
            </div>
          </section>

          <div className="loop-overview__columns">
            <article className="loop-card loop-section-card">
              <header className="loop-section__head">
                <div>
                  <span className="loop-eyebrow">Runtime</span>
                  <h2>运行参数</h2>
                </div>
                <span className="loop-pill loop-pill--info">{health.webUiMode}</span>
              </header>
              <dl className="loop-detail-grid">
                <div>
                  <dt>版本</dt>
                  <dd>{health.version}</dd>
                </div>
                <div>
                  <dt>Web UI 模式</dt>
                  <dd>{health.webUiMode}</dd>
                </div>
                <div>
                  <dt>Vault 投影</dt>
                  <dd>{health.vaultProjectionMode}</dd>
                </div>
                <div>
                  <dt>数据存储</dt>
                  <dd>本地 SQLite WAL</dd>
                </div>
                <div>
                  <dt>插件数量</dt>
                  <dd>{health.pluginsCount}</dd>
                </div>
                <div>
                  <dt>业务分类</dt>
                  <dd>{Object.keys(health.categories).length}</dd>
                </div>
              </dl>
            </article>

            <article className="loop-card loop-section-card">
              <header className="loop-section__head">
                <div>
                  <span className="loop-eyebrow">Categories</span>
                  <h2>业务分类</h2>
                </div>
              </header>
              <ul className="loop-plain-list">
                {Object.entries(health.categories).map(([key, category]) => (
                  <li key={key}>
                    <span>{category.label}</span>
                    <code>{category.prefix}</code>
                  </li>
                ))}
              </ul>
            </article>
          </div>
        </>
      ) : null}
    </div>
  );
}
