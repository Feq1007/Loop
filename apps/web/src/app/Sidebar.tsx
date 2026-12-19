import type { CSSProperties } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { api } from '../api/client';
import { HUB_LOOP_ROUTES, HUB_ROUTE_META, type HubRoute } from './routes';
import { HUB_ROUTE_ICONS } from './hub-icons';
import { useUiStore } from '../stores/ui-store';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';

function SidebarStatus() {
  const sseConnected = useUiStore((state) => state.sseConnected);
  const { data: health, isPending, isError } = useQuery({
    queryKey: ['health'],
    queryFn: api.getHealth,
    refetchInterval: 15_000,
  });

  return (
    <div className="loop-sidebar-status">
      <div className="loop-sidebar-status__head">
        <span className="loop-eyebrow">Live status</span>
        <span
          className={`loop-status-dot ${health?.ok ? 'is-online' : health ? 'is-offline' : 'is-idle'}`}
          aria-hidden="true"
        />
      </div>
      <div className="loop-sidebar-status__row">
        <span>Core</span>
        <strong>
          {isPending ? '连接中…' : isError ? '离线' : health?.ok ? health.version : '离线'}
        </strong>
      </div>
      <div className="loop-sidebar-status__row">
        <span>AI Worker</span>
        <strong>{isPending ? '…' : health?.workerOnline ? '就绪' : '离线'}</strong>
      </div>
      <div className="loop-sidebar-status__row">
        <span>实时事件</span>
        <strong>{sseConnected ? '已连接' : '重连中'}</strong>
      </div>
    </div>
  );
}

function NavItem({ route }: { route: HubRoute }) {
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
      onClick={() => navigateHub(route)}
      title={meta.label}
    >
      {meta.index ? <span className="loop-nav__index">{meta.index}</span> : null}
      <Icon size={16} aria-hidden="true" className="loop-nav__icon" />
      <span className="loop-nav__text">{meta.label}</span>
      <span className="loop-nav__dot" aria-hidden="true" />
    </button>
  );
}

export function Sidebar() {
  const location = useUiStore((state) => state.location);
  const navigateHub = useUiStore((state) => state.navigateHub);
  const isHub = location.kind === 'hub';

  return (
    <aside className="loop-sidebar">
      <a
        className="loop-brand"
        href="#/hub/today"
        onClick={(event) => {
          event.preventDefault();
          navigateHub('today');
        }}
        aria-label="回到 Loop 今日"
      >
        <span className="loop-brand__mark" aria-hidden="true">
          <svg viewBox="0 0 32 32" width="20" height="20">
            <path
              d="M10 16a6 6 0 1 1 6 6 6 6 0 1 1 6-6"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
          </svg>
        </span>
        <span className="loop-brand__text">
          <strong>Loop</strong>
          <small>AI 个人工作台</small>
        </span>
      </a>

      <WorkspaceSwitcher />

      {isHub ? (
        <>
          <nav className="loop-nav" aria-label="主控台导航">
            <NavItem route="today" />
            <div className="loop-nav__label">
              <span>工作闭环</span>
              <span className="loop-nav__label-line" aria-hidden="true" />
            </div>
            {HUB_LOOP_ROUTES.map((route) => (
              <NavItem key={route} route={route} />
            ))}
          </nav>
          <div className="loop-sidebar__push" />
          <nav className="loop-nav loop-nav--utility" aria-label="系统导航">
            <NavItem route="system" />
          </nav>
        </>
      ) : (
        <div className="loop-spoke-side">
          <button
            type="button"
            className="loop-btn loop-btn--ghost"
            onClick={() => navigateHub('today')}
            aria-label="返回个人主控台"
            title="返回个人主控台"
          >
            <ArrowLeft size={15} aria-hidden="true" />
            <span className="loop-spoke-back__label">返回个人主控台</span>
          </button>
          <div className="loop-inline-note">
            <span>
              工坊流水线、产出物与日历回流将在 Phase 4 接入；当前页面只展示真实插件
              manifest。
            </span>
          </div>
        </div>
      )}

      <SidebarStatus />
    </aside>
  );
}
