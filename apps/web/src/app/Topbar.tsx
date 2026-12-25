import { isInboxFlash } from '@workplatform/shared';
import { useQuery } from '@tanstack/react-query';
import { Clock, Menu, Moon, PanelLeftClose, PanelLeftOpen, Plus, Search, Sparkles, Sun, Zap } from 'lucide-react';
import { api } from '../api/client';
import { useUiStore } from '../stores/ui-store';
import { AppearanceMenu } from './AppearanceMenu';
import { NotificationsMenu } from './NotificationsMenu';
import { ProfileMenu } from './ProfileMenu';

interface TopbarProps {
  routeLabel: string;
  subtitle: string;
  hue: string;
  navOpen: boolean;
  onOpenNav: () => void;
}

export function Topbar({ routeLabel, subtitle, hue, navOpen, onOpenNav }: TopbarProps) {
  const theme = useUiStore((state) => state.theme);
  const cycleTheme = useUiStore((state) => state.cycleTheme);
  const setPaletteOpen = useUiStore((state) => state.setPaletteOpen);
  const setQuickCaptureOpen = useUiStore((state) => state.setQuickCaptureOpen);
  const setFlashPoolOpen = useUiStore((state) => state.setFlashPoolOpen);
  const setTimeRecordsOpen = useUiStore((state) => state.setTimeRecordsOpen);
  const setCopilotOpen = useUiStore((state) => state.setCopilotOpen);
  const sidebarCollapsed = useUiStore((state) => state.sidebarCollapsed);
  const toggleSidebarCollapsed = useUiStore((state) => state.toggleSidebarCollapsed);
  const { data: proposals = [] } = useQuery({
    queryKey: ['proposals', 'pending'],
    queryFn: () => api.listPendingProposals(20),
    refetchInterval: 30_000,
  });
  const { data: tasks = [] } = useQuery({
    queryKey: ['tasks'],
    queryFn: api.listTasks,
    staleTime: 15_000,
  });
  const inboxFlashCount = tasks.filter(isInboxFlash).length;

  return (
    <header className="loop-topbar">
      <button
        type="button"
        className="loop-icon-btn loop-mobile-menu"
        aria-label="打开导航"
        aria-controls="loop-sidebar"
        aria-expanded={navOpen}
        onClick={onOpenNav}
      >
        <Menu size={19} aria-hidden="true" />
      </button>

      <button
        type="button"
        className="loop-icon-btn loop-sidebar-toggle"
        aria-label={sidebarCollapsed ? '展开左侧导航栏' : '收起左侧导航栏'}
        aria-expanded={!sidebarCollapsed}
        data-tip={sidebarCollapsed ? '展开左侧导航栏' : '收起左侧导航栏'}
        onClick={toggleSidebarCollapsed}
      >
        {sidebarCollapsed ? <PanelLeftOpen size={17} aria-hidden="true" /> : <PanelLeftClose size={17} aria-hidden="true" />}
      </button>

      <div className="loop-crumb" data-tip={`${routeLabel} · ${subtitle}`}>
        <span className="loop-crumb__hue" style={{ background: hue }} aria-hidden="true" />
        <div className="loop-crumb__text">
          <b>{routeLabel}</b>
          <small>{subtitle}</small>
        </div>
      </div>

      <button
        type="button"
        className="loop-command-trigger"
        onClick={() => setPaletteOpen(true)}
        aria-label="搜索任务、目标、记忆、会话与知识库"
      >
        <Search size={17} aria-hidden="true" />
        <span className="loop-command-trigger__text">搜索任务、目标、记忆、会话与知识库…</span>
        <kbd className="loop-kbd loop-command-trigger__kbd">Ctrl K</kbd>
      </button>

      <div className="loop-topbar__actions">
        <button
          type="button"
          className="loop-action loop-action--primary loop-action--quick"
          onClick={() => setQuickCaptureOpen(true)}
          data-tip="快速记录（Alt+N）"
        >
          <Plus size={16} aria-hidden="true" />
          <span className="loop-action__label">快速记录</span>
        </button>
        <button
          type="button"
          className="loop-action loop-action--flash"
          onClick={() => setFlashPoolOpen(true)}
          data-tip="闪念池（筛选与一键探索）"
        >
          <Zap size={16} aria-hidden="true" />
          <span className="loop-action__label">闪念池</span>
          {inboxFlashCount > 0 ? (
            <span className="loop-action__badge" aria-label={`${inboxFlashCount} 条闪念`}>
              {inboxFlashCount > 99 ? '99+' : inboxFlashCount}
            </span>
          ) : null}
        </button>
        <button
          type="button"
          className="loop-action loop-action--time"
          onClick={() => setTimeRecordsOpen(true)}
          data-tip="时间记录"
        >
          <Clock size={16} aria-hidden="true" />
          <span className="loop-action__label">时间记录</span>
        </button>
        <button
          type="button"
          className="loop-action loop-action--copilot"
          onClick={() => setCopilotOpen(true)}
          data-tip="审批与监控（Ctrl+J）"
        >
          <Sparkles size={16} aria-hidden="true" />
          <span className="loop-action__label">审批与监控</span>
          {proposals.length > 0 ? (
            <span className="loop-action__badge" aria-label={`${proposals.length} 条待决策`}>
              {proposals.length > 9 ? '9+' : proposals.length}
            </span>
          ) : null}
        </button>
        <AppearanceMenu />
        <button
          type="button"
          className="loop-icon-btn loop-theme-toggle"
          onClick={cycleTheme}
          aria-label={theme === 'light' ? '切换到夜间工作室' : '切换到纸感浅色'}
          data-tip={theme === 'light' ? '切换到夜间工作室' : '切换到纸感浅色'}
        >
          {theme === 'light' ? (
            <Sun size={17} aria-hidden="true" />
          ) : (
            <Moon size={17} aria-hidden="true" />
          )}
        </button>
        <NotificationsMenu />
        <ProfileMenu />
      </div>
    </header>
  );
}
