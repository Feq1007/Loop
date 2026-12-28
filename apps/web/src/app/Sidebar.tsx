import { isInboxFlash, type PluginIconName } from '@workplatform/shared';
import type { CSSProperties, ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, PanelLeftClose, X } from 'lucide-react';
import { api } from '../api/client';
import { resolvePluginHue, resolvePluginIcon } from '../components/spoke-meta';
import { HUB_LOOP_ROUTES, HUB_ROUTE_META, type HubRoute } from './routes';
import { HUB_ROUTE_ICONS } from './hub-icons';
import { endOfLocalWeek, startOfLocalWeek } from '../lib/format';
import { useUiStore } from '../stores/ui-store';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';

interface SidebarProps {
  onNavigate: () => void;
  inert?: boolean;
}

interface NavItemProps {
  route: HubRoute;
  count?: number;
  dot?: boolean;
  warn?: boolean;
  onNavigate: () => void;
}

function NavItem({ route, count, dot, warn, onNavigate }: NavItemProps) {
  const location = useUiStore((state) => state.location);
  const navigateHub = useUiStore((state) => state.navigateHub);
  const meta = HUB_ROUTE_META[route];
  const Icon = HUB_ROUTE_ICONS[route];
  const active = location.kind === 'hub' && location.route === route;

  return (
    <button
      type="button"
      className={`loop-nav__item ${active ? 'is-active' : ''} ${meta.index ? 'has-index' : ''}`}
      style={{ '--hue': meta.hue } as CSSProperties}
      aria-current={active ? 'page' : undefined}
      onClick={() => {
        navigateHub(route);
        onNavigate();
      }}
      data-tip={meta.label}
    >
      {meta.index ? <span className="loop-nav__index">{meta.index}</span> : null}
      <Icon size={17} aria-hidden="true" className="loop-nav__icon" />
      <span className="loop-nav__text">{meta.label}</span>
      {dot ? <span className="loop-nav__dot" aria-hidden="true" /> : null}
      {typeof count === 'number' && count > 0 ? (
        <span className={`loop-nav__count ${warn ? 'warn' : ''}`}>{count > 99 ? '99+' : count}</span>
      ) : null}
    </button>
  );
}

function SidebarCycle() {
  const weekStart = startOfLocalWeek().toISOString();
  const weekEnd = endOfLocalWeek().toISOString();
  const { data: metrics, isError } = useQuery({
    queryKey: ['review-metrics', 'week', weekStart, weekEnd],
    queryFn: () => api.getReviewMetrics({ startDate: weekStart, endDate: weekEnd }),
    staleTime: 30_000,
  });
  const rate = isError ? 0 : metrics?.summary.completionRatePct ?? 0;
  const activeSteps = Math.round((rate / 100) * 6);
  const hues = [
    'var(--c-explore)',
    'var(--c-plan)',
    'var(--c-schedule)',
    'var(--c-execute)',
    'var(--c-review)',
    'var(--c-memory)',
  ];

  return (
    <div
      className="loop-side-cycle"
      data-tip="按本周任务完成率计算，数据来自本地 Core"
      aria-label={`本周闭环 ${rate}%`}
    >
      <div className="loop-side-cycle__head">
        <span>本周闭环</span>
        <b>{isError ? '—' : rate}%</b>
      </div>
      <div className="loop-side-cycle__bar" aria-hidden="true">
        <i style={{ '--w': `${rate}%` } as CSSProperties} />
      </div>
      <div className="loop-side-cycle__steps" aria-hidden="true">
        {hues.map((hue, index) => (
          <i
            key={hue}
            style={{ '--hue': hue } as CSSProperties}
            className={
              index < activeSteps ? 'is-done' : index === activeSteps && rate < 100 ? 'is-now' : ''
            }
          />
        ))}
      </div>
    </div>
  );
}

function Brand({ onNavigate }: { onNavigate: () => void }) {
  const sseConnected = useUiStore((state) => state.sseConnected);
  const navigateHub = useUiStore((state) => state.navigateHub);
  const { data: health } = useQuery({
    queryKey: ['health'],
    queryFn: api.getHealth,
    refetchInterval: 15_000,
  });
  const statusTitle = health
    ? `Core ${health.ok ? '在线' : '离线'} · Worker ${health.workerOnline ? '就绪' : '离线'} · 实时事件 ${sseConnected ? '已连接' : '重连中'}`
    : '正在读取本地 Core 状态';

  return (
    <a
      className="loop-brand"
      href="#/hub/today"
      onClick={(event) => {
        event.preventDefault();
        navigateHub('today');
        onNavigate();
      }}
      aria-label="回到 Loop 今日"
    >
      <span className="loop-brand__mark" aria-hidden="true">
        <svg viewBox="0 0 32 32" width="22" height="22">
          <path
            d="M10 16a6 6 0 1 1 6 6 6 6 0 1 1 6-6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </svg>
        <span className="loop-brand__live" data-tip={statusTitle} data-online={health?.ok ? 'true' : 'false'} />
      </span>
      <span className="loop-brand__text">
        <strong>Loop</strong>
        <small>AI 个人工作台</small>
      </span>
    </a>
  );
}

function pluginIcon(icon?: PluginIconName): ReactNode {
  const Icon = resolvePluginIcon(icon);
  return <Icon size={16} aria-hidden="true" className="loop-nav__icon" />;
}

export function Sidebar({ onNavigate, inert = false }: SidebarProps) {
  const location = useUiStore((state) => state.location);
  const navigateHub = useUiStore((state) => state.navigateHub);
  const navigateSpace = useUiStore((state) => state.navigateSpace);
  const sidebarCollapsed = useUiStore((state) => state.sidebarCollapsed);
  const setSidebarCollapsed = useUiStore((state) => state.setSidebarCollapsed);
  const isHub = location.kind === 'hub';
  const activeSpokeId = !isHub ? location.spaceId : null;
  const { data: plugins = [], isPending } = useQuery({
    queryKey: ['plugins'],
    queryFn: api.listPlugins,
    staleTime: 30_000,
  });
  const { data: tasks = [] } = useQuery({
    queryKey: ['tasks'],
    queryFn: api.listTasks,
    staleTime: 15_000,
  });
  const { data: memories = [] } = useQuery({
    queryKey: ['memories', ''],
    queryFn: () => api.listMemories(''),
    staleTime: 30_000,
  });
  const { data: spokeWorkspace } = useQuery({
    queryKey: ['spoke-workspace', activeSpokeId],
    queryFn: () => api.getSpokeWorkspace(activeSpokeId as string),
    enabled: Boolean(activeSpokeId),
    staleTime: 15_000,
  });

  const pendingSchedule = tasks.filter(
    (task) =>
      !isInboxFlash(task) && !['done', 'canceled'].includes(task.status) && !task.plannedStartAt && !task.dueAt
  ).length;
  const doingCount = tasks.filter((task) => task.status === 'doing').length;
  const inferredMemories = memories.filter(
    (memory) => memory.confirmationStatus === 'inferred'
  ).length;
  const hasIdeas = tasks.some(isInboxFlash);
  const activePlugin = activeSpokeId
    ? plugins.find((plugin) => plugin.id === activeSpokeId) ?? null
    : null;
  const otherPlugins = activeSpokeId
    ? plugins.filter((plugin) => plugin.id !== activeSpokeId)
    : [];
  const stageDefs = spokeWorkspace?.plugin.pipeline?.stages ?? activePlugin?.pipeline?.stages ?? [];
  const spokeHue = resolvePluginHue(spokeWorkspace?.plugin ?? activePlugin);

  return (
    <aside
      className={`loop-sidebar ${isHub ? 'is-hub' : 'is-spoke'}`}
      id="loop-sidebar"
      aria-hidden={inert || sidebarCollapsed ? true : undefined}
      inert={inert || sidebarCollapsed ? true : undefined}
    >
      <button
        type="button"
        className="loop-icon-btn loop-sidebar-close"
        aria-label="关闭导航"
        onClick={onNavigate}
      >
        <X size={18} aria-hidden="true" />
      </button>

      <div className="loop-brand-row">
        <Brand onNavigate={onNavigate} />
        <button
          type="button"
          className="loop-icon-btn sm loop-brand-collapse"
          aria-label="收起左侧导航栏"
          data-tip="收起左侧导航栏"
          onClick={() => setSidebarCollapsed(true)}
        >
          <PanelLeftClose size={15} aria-hidden="true" />
        </button>
      </div>
      <WorkspaceSwitcher onNavigate={onNavigate} />

      {isHub ? (
        <>
          <nav className="loop-nav" aria-label="主控台导航">
            <NavItem route="today" onNavigate={onNavigate} />
            <div className="loop-nav__label">
              <span>工作闭环</span>
              <span className="loop-nav__label-line" aria-hidden="true" />
            </div>
            {HUB_LOOP_ROUTES.map((route) => (
              <NavItem
                key={route}
                route={route}
                onNavigate={onNavigate}
                count={
                  route === 'schedule'
                    ? pendingSchedule
                    : route === 'execute'
                      ? doingCount
                      : route === 'memory'
                        ? inferredMemories
                        : undefined
                }
                dot={route === 'explore' && hasIdeas}
                warn={route === 'execute' && doingCount > 0}
              />
            ))}
            <div className="loop-nav__label">
              <span>资源与复用</span>
              <span className="loop-nav__label-line" aria-hidden="true" />
            </div>
            <NavItem route="resources" onNavigate={onNavigate} />
            <div className="loop-nav__label">
              <span>专业工坊</span>
              <span className="loop-nav__label-line" aria-hidden="true" />
            </div>
            {isPending ? (
              <span className="loop-nav__hint">工坊发现中…</span>
            ) : plugins.length === 0 ? (
              <span className="loop-nav__hint">尚未发现工坊</span>
            ) : (
              plugins.map((plugin) => (
                <button
                  key={plugin.id}
                  type="button"
                  className="loop-nav__item"
                  style={{ '--hue': resolvePluginHue(plugin) } as CSSProperties}
                  data-tip={plugin.description ?? plugin.name}
                  onClick={() => {
                    navigateSpace(plugin.id);
                    onNavigate();
                  }}
                >
                  {pluginIcon(plugin.icon)}
                  <span className="loop-nav__text">{plugin.name}</span>
                </button>
              ))
            )}
          </nav>
          <SidebarCycle />
        </>
      ) : (
        <nav className="loop-nav loop-spoke-side" aria-label="工坊导航">
          <button
            type="button"
            className="loop-nav__item"
            style={{ '--hue': 'var(--accent)' } as CSSProperties}
            onClick={() => {
              navigateHub('today');
              onNavigate();
            }}
          >
            <ArrowLeft size={16} aria-hidden="true" className="loop-nav__icon" />
            <span className="loop-nav__text">返回个人主控台</span>
          </button>

          {stageDefs.length > 0 ? (
            <>
              <div className="loop-nav__label">
                <span>流水线阶段</span>
                <span className="loop-nav__label-line" aria-hidden="true" />
              </div>
              {stageDefs.map((stage, index) => {
                const count = (spokeWorkspace?.tasks ?? []).filter(
                  (item) =>
                    !['done', 'canceled'].includes(item.task.status) &&
                    item.currentStageId === stage.stageId
                ).length;
                return (
                  <div
                    key={stage.stageId}
                    className="loop-nav__item has-index is-static"
                    style={{ '--hue': spokeHue } as CSSProperties}
                    data-tip={stage.description ?? stage.name}
                  >
                    <span className="loop-nav__index">{String(index + 1).padStart(2, '0')}</span>
                    <span className="loop-nav__text">{stage.name}</span>
                    {count > 0 ? <span className="loop-nav__count">{count}</span> : null}
                  </div>
                );
              })}
            </>
          ) : null}

          <div className="loop-nav__label">
            <span>回流主控台</span>
            <span className="loop-nav__label-line" aria-hidden="true" />
          </div>
          {(['goals', 'schedule', 'execute'] as const).map((route) => (
            <NavItem key={route} route={route} onNavigate={onNavigate} />
          ))}

          {otherPlugins.length > 0 ? (
            <>
              <div className="loop-nav__label">
                <span>其他工坊</span>
                <span className="loop-nav__label-line" aria-hidden="true" />
              </div>
              {otherPlugins.map((plugin) => (
                <button
                  key={plugin.id}
                  type="button"
                  className="loop-nav__item"
                  style={{ '--hue': resolvePluginHue(plugin) } as CSSProperties}
                  data-tip={plugin.description ?? plugin.name}
                  onClick={() => {
                    navigateSpace(plugin.id);
                    onNavigate();
                  }}
                >
                  {pluginIcon(plugin.icon)}
                  <span className="loop-nav__text">{plugin.name}</span>
                </button>
              ))}
            </>
          ) : null}
        </nav>
      )}
    </aside>
  );
}
