import type { ComponentType } from 'react';
import type {
  PluginManifest,
  SpokeTaskItem,
  SpokeWorkspace,
} from '@workplatform/shared';

import { DevStudioSlot } from './DevStudioSlot';
import { ReadingSlot } from './ReadingSlot';
import { VideoStudioSlot } from './VideoStudioSlot';
import { WealthLedgerSlot } from './WealthLedgerSlot';

export interface SpokeSlotProps {
  plugin: PluginManifest;
  workspace: SpokeWorkspace;
  selectedItem: SpokeTaskItem | null;
  onRefresh: () => void;
}

/**
 * 自定义高级视图槽位注册表：
 * 按 manifest.json 的 ui.web.slotId 挂载垂直工坊专属重交互视图。
 */
export const SPOKE_SLOT_REGISTRY: Record<string, ComponentType<SpokeSlotProps>> = {
  'video-studio': VideoStudioSlot,
  'dev-studio': DevStudioSlot,
  'wealth-ledger': WealthLedgerSlot,
  reading: ReadingSlot,
};

export function resolveSpokeSlot(slotId?: string | null): ComponentType<SpokeSlotProps> | null {
  if (!slotId) return null;
  return SPOKE_SLOT_REGISTRY[slotId] ?? null;
}
