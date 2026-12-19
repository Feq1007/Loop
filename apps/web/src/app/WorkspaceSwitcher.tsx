import { useQuery } from '@tanstack/react-query';
import { ChevronDown, RefreshCw } from 'lucide-react';
import { api } from '../api/client';
import { DropdownMenu, type DropdownItem } from '../design-system';
import { useUiStore } from '../stores/ui-store';

function workspaceLetter(id: string): string {
  return id.trim().charAt(0).toUpperCase() || 'S';
}

interface WorkspaceSwitcherProps {
  onNavigate?: () => void;
}

export function WorkspaceSwitcher({ onNavigate }: WorkspaceSwitcherProps = {}) {
  const location = useUiStore((state) => state.location);
  const navigateHub = useUiStore((state) => state.navigateHub);
  const navigateSpace = useUiStore((state) => state.navigateSpace);
  const { data: plugins = [], isPending, isError, refetch } = useQuery({
    queryKey: ['plugins'],
    queryFn: api.listPlugins,
    staleTime: 30_000,
  });

  const isHub = location.kind === 'hub';
  const currentPlugin = isHub
    ? null
    : plugins.find((plugin) => plugin.id === location.spaceId);
  const currentName = isHub
    ? '个人主控台'
    : currentPlugin?.name ?? (isPending ? '工坊发现中…' : location.spaceId);
  const currentSub = isHub
    ? 'Hub · 统筹全局与唯一日历'
    : currentPlugin?.description ?? (isError ? '工坊信息读取失败' : 'Spoke · 专业工坊');

  const items: DropdownItem[] = [
    { kind: 'label', label: '切换工作空间（Hub & Spoke）' },
    {
      kind: 'item',
      id: 'hub',
      label: '个人主控台',
      description: 'Hub · 统筹全局与唯一日历',
      icon: <span className="loop-ws-avatar loop-ws-avatar--sm">H</span>,
      active: isHub,
      onSelect: () => {
        navigateHub('today');
        onNavigate?.();
      },
    },
  ];

  if (isPending) {
    items.push({ kind: 'label', label: '正在发现工坊…' });
  } else if (isError) {
    items.push({ kind: 'label', label: '工坊发现失败' });
    items.push({
      kind: 'item',
      id: 'plugins-retry',
      label: '重试加载',
      description: '重新读取 /api/v1/plugins',
      icon: <RefreshCw size={14} aria-hidden="true" />,
      onSelect: () => void refetch(),
    });
  } else if (plugins.length === 0) {
    items.push({ kind: 'label', label: '尚未发现专业工坊' });
  } else {
    items.push({ kind: 'separator' });
    items.push({ kind: 'label', label: '专业工坊' });
    for (const plugin of plugins) {
      items.push({
        kind: 'item',
        id: `plugin-${plugin.id}`,
        label: plugin.name,
        description: plugin.description ?? 'Spoke 专业工坊',
        icon: (
          <span className="loop-ws-avatar loop-ws-avatar--sm loop-ws-avatar--alt">
            {workspaceLetter(plugin.id)}
          </span>
        ),
        active: location.spaceId === plugin.id,
        onSelect: () => {
          navigateSpace(plugin.id);
          onNavigate?.();
        },
      });
    }
  }

  const currentLetter = isHub ? 'H' : workspaceLetter(currentPlugin?.id ?? location.spaceId);

  return (
    <DropdownMenu
      label="切换工作空间"
      triggerLabel="切换工作空间"
      align="start"
      triggerClassName="loop-ws-switch"
      trigger={
        <>
          <span className="loop-ws-avatar">{currentLetter}</span>
          <span className="loop-ws-switch__meta">
            <strong>{currentName}</strong>
            <small>{currentSub}</small>
          </span>
          <ChevronDown size={14} aria-hidden="true" className="loop-ws-switch__caret" />
        </>
      }
      items={items}
    />
  );
}
