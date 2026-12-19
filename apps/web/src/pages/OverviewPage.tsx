import type { CSSProperties, ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Bot, Search, Server, ShieldAlert, Sparkles } from 'lucide-react';
import { api } from '../api/client';
import { HUB_ROUTE_ICONS } from '../app/hub-icons';
import { HUB_LOOP_ROUTES, HUB_ROUTE_META } from '../app/routes';
import { QueryError } from '../components/QueryError';
import { Skeleton, SkeletonGroup } from '../design-system';
import { errorMessage, formatDateTime, formatToday } from '../lib/format';
import { useUiStore } from '../stores/ui-store';

type Tone = 'ok' | 'warn' | 'err' | 'idle';

interface MetricCardProps {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  tone: Tone;
  icon: ReactNode;
  loading?: boolean;
}

function MetricCard({ label, value, detail, tone, icon, loading }: MetricCardProps) {
  return (
    <div className="loop-metric">
      <div className="loop-metric__top">
        <span className="loop-metric__label">{label}</span>
        <span className={`loop-metric__icon is-${tone}`}>{icon}</span>
      </div>
      {loading ? (
        <Skeleton width="52%" height={24} />
      ) : (
        <strong className={`loop-metric__value is-${tone}`}>{value}</strong>
      )}
      {detail ? <span className="loop-metric__detail">{detail}</span> : null}
    </div>
  );
}

export function OverviewPage() {
  const navigateHub = useUiStore((state) => state.navigateHub);
  const navigateSpace = useUiStore((state) => state.navigateSpace);
  const setPaletteOpen = useUiStore((state) => state.setPaletteOpen);

  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: api.getHealth,
    refetchInterval: 15_000,
  });
  const pluginsQuery = useQuery({
    queryKey: ['plugins'],
    queryFn: api.listPlugins,
    staleTime: 30_000,
  });
  const proposalsQuery = useQuery({
    queryKey: ['proposals', 'pending'],
    queryFn: () => api.listPendingProposals(12),
    refetchInterval: 30_000,
  });

  const health = healthQuery.data;
  const plugins = pluginsQuery.data ?? [];
  const proposals = proposalsQuery.data ?? [];

  const coreTone: Tone = healthQuery.isError ? 'err' : health?.ok ? 'ok' : healthQuery.isPending ? 'idle' : 'err';
  const workerTone: Tone = healthQuery.isError
    ? 'err'
    : health?.workerOnline
      ? 'ok'
      : healthQuery.isPending
        ? 'idle'
        : 'err';

  return (
    <div className="loop-overview">
      <header className="loop-page-head">
        <div>
          <span className="loop-eyebrow">{formatToday()} · Personal Hub</span>
          <h1>从真实状态出发，决定今天先做什么。</h1>
          <p>
            系统状态、待决策提案与专业工坊发现均来自本地 Core。
            没有演示数据，也没有静默回退。
          </p>
        </div>
        <div className="loop-page-head__actions">
          <button
            type="button"
            className="loop-btn loop-btn--primary"
            onClick={() => setPaletteOpen(true)}
          >
            <Search size={15} aria-hidden="true" />
            搜索与跳转
          </button>
        </div>
      </header>

      {healthQuery.isError ? (
        <QueryError
          message={`Core 状态读取失败：${errorMessage(healthQuery.error)}`}
          onRetry={() => void healthQuery.refetch()}
        />
      ) : null}

      <section className="loop-metric-grid" aria-label="系统状态">
        <MetricCard
          label="Core"
          value={health?.ok ? '在线' : '离线'}
          detail={health ? `${health.service} · v${health.version}` : '本地 Fastify Core'}
          tone={coreTone}
          icon={<Server size={16} aria-hidden="true" />}
          loading={healthQuery.isPending}
        />
        <MetricCard
          label="AI Worker"
          value={health?.workerOnline ? '就绪' : '离线'}
          detail="统一 LangGraph Runtime 与内容解析"
          tone={workerTone}
          icon={<Bot size={16} aria-hidden="true" />}
          loading={healthQuery.isPending}
        />
        <MetricCard
          label="待决策提案"
          value={proposalsQuery.isError ? '—' : proposals.length}
          detail={proposalsQuery.isError ? '读取失败' : '来自 /api/v1/proposals'}
          tone={proposalsQuery.isError ? 'err' : proposals.length > 0 ? 'warn' : 'ok'}
          icon={<ShieldAlert size={16} aria-hidden="true" />}
          loading={proposalsQuery.isPending}
        />
        <MetricCard
          label="专业工坊"
          value={pluginsQuery.isError ? '—' : plugins.length}
          detail={pluginsQuery.isError ? '发现失败' : '来自 plugins/*/manifest.json'}
          tone={pluginsQuery.isError ? 'err' : plugins.length > 0 ? 'ok' : 'idle'}
          icon={<Sparkles size={16} aria-hidden="true" />}
          loading={pluginsQuery.isPending}
        />
      </section>

      <section className="loop-section" aria-labelledby="overview-loops-title">
        <header className="loop-section__head">
          <div>
            <span className="loop-eyebrow">Hub loops</span>
            <h2 id="overview-loops-title">六大工作闭环</h2>
          </div>
          <span className="loop-muted">Phase 3 将逐页接入真实数据</span>
        </header>
        <div className="loop-module-grid">
          {HUB_LOOP_ROUTES.map((route) => {
            const meta = HUB_ROUTE_META[route];
            const Icon = HUB_ROUTE_ICONS[route];
            return (
              <button
                key={route}
                type="button"
                className="loop-module-card"
                style={{ '--hue': meta.hue } as CSSProperties}
                onClick={() => navigateHub(route)}
              >
                <span className="loop-module-card__top">
                  <span className="loop-module-card__index">{meta.index}</span>
                  <Icon size={18} aria-hidden="true" className="loop-module-card__icon" />
                </span>
                <span className="loop-module-card__body">
                  <strong>{meta.label}</strong>
                  <small>{meta.description}</small>
                </span>
                <ArrowUpRight size={15} aria-hidden="true" className="loop-module-card__arrow" />
              </button>
            );
          })}
        </div>
      </section>

      <div className="loop-overview__columns">
        <section className="loop-card loop-section-card" aria-labelledby="overview-plugins-title">
          <header className="loop-section__head">
            <div>
              <span className="loop-eyebrow">Spoke</span>
              <h2 id="overview-plugins-title">专业工坊</h2>
            </div>
            <span className="loop-pill loop-pill--info">{plugins.length}</span>
          </header>
          {pluginsQuery.isError ? (
            <QueryError
              message={`工坊发现失败：${errorMessage(pluginsQuery.error)}`}
              onRetry={() => void pluginsQuery.refetch()}
            />
          ) : pluginsQuery.isPending ? (
            <SkeletonGroup rows={4} />
          ) : plugins.length === 0 ? (
            <p className="loop-empty">当前没有发现工坊。请检查 plugins 目录中的 manifest。</p>
          ) : (
            <div className="loop-plugin-grid">
              {plugins.map((plugin) => (
                <button
                  key={plugin.id}
                  type="button"
                  className="loop-plugin-card"
                  onClick={() => navigateSpace(plugin.id)}
                >
                  <span className="loop-plugin-card__head">
                    <span className="loop-tag loop-tag--hue">{plugin.id}</span>
                    <span className="loop-muted">v{plugin.version}</span>
                  </span>
                  <strong>{plugin.name}</strong>
                  <p>{plugin.description ?? 'Spoke 专业工坊'}</p>
                  <span className="loop-plugin-card__cta">
                    进入工坊
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="loop-card loop-section-card" aria-labelledby="overview-proposals-title">
          <header className="loop-section__head">
            <div>
              <span className="loop-eyebrow">Decisions</span>
              <h2 id="overview-proposals-title">待决策</h2>
            </div>
            <span className={`loop-pill ${proposals.length > 0 ? 'loop-pill--warn' : 'loop-pill--ok'}`}>
              {proposals.length}
            </span>
          </header>
          {proposalsQuery.isError ? (
            <QueryError
              message={`待决策读取失败：${errorMessage(proposalsQuery.error)}`}
              onRetry={() => void proposalsQuery.refetch()}
            />
          ) : proposalsQuery.isPending ? (
            <SkeletonGroup rows={4} />
          ) : proposals.length === 0 ? (
            <p className="loop-empty">当前没有待决策提案。</p>
          ) : (
            <div className="loop-proposal-list">
              {proposals.map((proposal) => (
                <article key={proposal.id} className="loop-proposal-row">
                  <div className="loop-proposal-row__top">
                    <strong>{proposal.operation}</strong>
                    <span
                      className={`loop-pill ${proposal.riskLevel === 'R3' ? 'loop-pill--err' : proposal.riskLevel === 'R2' ? 'loop-pill--warn' : 'loop-pill--info'}`}
                    >
                      {proposal.riskLevel}
                    </span>
                  </div>
                  <p>{proposal.rationale}</p>
                  <small>{formatDateTime(proposal.createdAt)}</small>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
