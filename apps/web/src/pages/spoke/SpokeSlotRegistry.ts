import type { ComponentType } from 'react';
import type {
  PluginManifest,
  SpokeTaskItem,
  SpokeWorkspace,
} from '@workplatform/shared';

export interface SpokeSlotProps {
  plugin: PluginManifest;
  workspace: SpokeWorkspace;
  selectedItem: SpokeTaskItem | null;
  onRefresh: () => void;
}

/**
 * 自定义高级视图槽位注册表：
 * - 切片 4.1 保持空表，所有工坊均由通用流水线工作台承接；
 * - 切片 4.2 / 4.3 按 slotId 挂载视频/开发/理财/阅读专属重交互视图。
 */
export const SPOKE_SLOT_REGISTRY: Record<string, ComponentType<SpokeSlotProps>> = {};

export function resolveSpokeSlot(slotId?: string | null): ComponentType<SpokeSlotProps> | null {
  if (!slotId) return null;
  return SPOKE_SLOT_REGISTRY[slotId] ?? null;
}
