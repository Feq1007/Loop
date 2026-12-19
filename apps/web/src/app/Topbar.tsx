import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, KeyRound, Moon, Radio, Search, Sparkles, Sun } from 'lucide-react';
import { api } from '../api/client';
import {
  DropdownMenu,
  MOTION_TIER_LABELS,
  MOTION_TIERS,
  type DropdownItem,
} from '../design-system';
import { useUiStore } from '../stores/ui-store';
import { NotificationsMenu } from './NotificationsMenu';

interface TopbarProps {
  spaceName: string;
  routeLabel: string;
  hue: string;
}

export function Topbar({ spaceName, routeLabel, hue }: TopbarProps) {
  const theme = useUiStore((state) => state.theme);
  const motion = useUiStore((state) => state.motion);
  const sseConnected = useUiStore((state) => state.sseConnected);
  const authToken = useUiStore((state) => state.authToken);
  const cycleTheme = useUiStore((state) => state.cycleTheme);
  const setMotion = useUiStore((state) => state.setMotion);
  const setPaletteOpen = useUiStore((state) => state.setPaletteOpen);
  const setAuthDialogOpen = useUiStore((state) => state.setAuthDialogOpen);

  const { data: health } = useQuery({
    queryKey: ['health'],
    queryFn: api.getHealth,
    refetchInterval: 15_000,
  });

  const motionItems: DropdownItem[] = [
    { kind: 'label', label: '动效档位' },
    ...MOTION_TIERS.map<DropdownItem>((option) => ({
      kind: 'item',
      id: `motion-${option}`,
      label: MOTION_TIER_LABELS[option],
      description:
        option === 'full'
          ? '完整节奏，保留所有反馈'
          : option === 'reduced'
            ? '降低幅度，适合长时间专注'
            : '只保留最终状态',
      active: motion === option,
      onSelect: () => setMotion(option),
    })),
  ];

  const coreTitle = health
    ? `Core：${health.ok ? '在线' : '离线'} · Worker：${health.workerOnline ? '就绪' : '离线'}`
    : '正在读取 Core 状态';

  return (
    <header className="loop-topbar">
      <div className="loop-topbar__left">
        <div className="loop-crumb" title={`${spaceName} / ${routeLabel}`}>
          <span className="loop-crumb__hue" style={{ background: hue }} aria-hidden="true" />
          <span className="loop-crumb__space">{spaceName}</span>
          <ChevronRight size={14} aria-hidden="true" className="loop-crumb__sep" />
          <strong className="loop-crumb__route">{routeLabel}</strong>
        </div>

        <button
          type="button"
          className="loop-command-trigger"
          onClick={() => setPaletteOpen(true)}
          aria-label="打开搜索与跳转"
        >
          <Search size={15} aria-hidden="true" />
          <span className="loop-command-trigger__text">搜索与跳转…</span>
          <kbd className="loop-kbd loop-command-trigger__kbd">Ctrl K</kbd>
        </button>
      </div>

      <div className="loop-topbar__actions">
        <span className="loop-status-stack" title={coreTitle}>
          <span
            className={`loop-status-dot ${health?.ok ? 'is-online' : health ? 'is-offline' : 'is-idle'}`}
            aria-hidden="true"
          />
          <span className="loop-status-stack__label">Core</span>
          <span
            className={`loop-status-dot ${health?.workerOnline ? 'is-online' : health ? 'is-offline' : 'is-idle'}`}
            aria-hidden="true"
          />
          <span className="loop-status-stack__label">Worker</span>
        </span>

        <span
          className={`loop-status-chip ${sseConnected ? 'is-online' : 'is-offline'}`}
          title={sseConnected ? 'SSE 实时连接正常' : 'SSE 正在重连'}
        >
          <Radio size={12} aria-hidden="true" />
          <span className="loop-status-chip__label">{sseConnected ? '实时' : '重连'}</span>
        </span>

        <button
          type="button"
          className="loop-icon-btn"
          onClick={cycleTheme}
          aria-label={theme === 'light' ? '切换到夜间工作室' : '切换到纸感浅色'}
          title={theme === 'light' ? '切换到夜间工作室' : '切换到纸感浅色'}
        >
          {theme === 'light' ? (
            <Sun size={16} aria-hidden="true" />
          ) : (
            <Moon size={16} aria-hidden="true" />
          )}
        </button>

        <DropdownMenu
          label="切换动效档位"
          triggerLabel="切换动效档位"
          align="end"
          triggerClassName="loop-topbar-action"
          trigger={
            <>
              <Sparkles size={15} aria-hidden="true" />
              <span className="loop-topbar-action__label">动效</span>
              <ChevronDown size={12} aria-hidden="true" />
            </>
          }
          items={motionItems}
        />

        <NotificationsMenu />

        {health?.authRequired || authToken ? (
          <button
            type="button"
            className="loop-icon-btn"
            onClick={() => setAuthDialogOpen(true)}
            aria-label="设置远程访问令牌"
            title="设置远程访问令牌"
          >
            <KeyRound size={16} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </header>
  );
}
