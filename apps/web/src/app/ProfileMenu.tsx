import { useQuery } from '@tanstack/react-query';
import { KeyRound, Server, Sparkles } from 'lucide-react';
import { api } from '../api/client';
import { DropdownMenu, type DropdownItem } from '../design-system';
import { useUiStore } from '../stores/ui-store';

export function ProfileMenu() {
  const navigateHub = useUiStore((state) => state.navigateHub);
  const sseConnected = useUiStore((state) => state.sseConnected);
  const authToken = useUiStore((state) => state.authToken);
  const setAuthDialogOpen = useUiStore((state) => state.setAuthDialogOpen);
  const { data: health } = useQuery({
    queryKey: ['health'],
    queryFn: api.getHealth,
    refetchInterval: 15_000,
  });

  const items: DropdownItem[] = [
    { kind: 'label', label: '本地工作台' },
    {
      kind: 'item',
      id: 'profile-system',
      label: '个人中心与系统设置',
      description: '可支配时间、Core、Worker 与插件',
      icon: <Server size={14} aria-hidden="true" />,
      onSelect: () => navigateHub('system'),
    },
    {
      kind: 'item',
      id: 'profile-motion',
      label: '动效图谱（设计规范）',
      description: '查看 33 种 Loop 动效与交互规则',
      icon: <Sparkles size={14} aria-hidden="true" />,
      onSelect: () => navigateHub('motion'),
    },
  ];

  if (health?.authRequired || authToken) {
    items.push({
      kind: 'item',
      id: 'profile-token',
      label: '远程访问令牌',
      description: '只保存在本机浏览器',
      icon: <KeyRound size={14} aria-hidden="true" />,
      onSelect: () => setAuthDialogOpen(true),
    });
  }

  items.push(
    { kind: 'separator' },
    {
      kind: 'label',
      label: health
        ? `Core ${health.ok ? '在线' : '离线'} · Worker ${health.workerOnline ? '就绪' : '离线'}`
        : 'Core 状态读取中',
    },
    { kind: 'label', label: sseConnected ? '实时事件：已连接' : '实时事件：重连中' }
  );

  return (
    <DropdownMenu
      label="本地工作台菜单"
      triggerLabel="本地工作台菜单"
      align="end"
      triggerClassName="loop-avatar-trigger"
      trigger={<span className="loop-avatar">L</span>}
      items={items}
    />
  );
}
