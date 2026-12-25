import {
  BookOpen,
  Briefcase,
  Code2,
  Globe,
  Layers,
  PenTool,
  Plug,
  Sparkles,
  Video,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type {
  PluginExternalEntry,
  PluginIconName,
  PluginManifest,
} from '@workplatform/shared';

const PLUGIN_ICON_MAP: Record<PluginIconName, LucideIcon> = {
  video: Video,
  code: Code2,
  wallet: Wallet,
  book: BookOpen,
  pen: PenTool,
  sparkles: Sparkles,
  layers: Layers,
  briefcase: Briefcase,
  globe: Globe,
  plug: Plug,
};

export function resolvePluginIcon(icon?: PluginIconName): LucideIcon {
  if (!icon) return Plug;
  return PLUGIN_ICON_MAP[icon] ?? Plug;
}

export function resolvePluginHue(plugin?: Pick<PluginManifest, 'hueToken'> | null): string {
  return plugin?.hueToken ? `var(${plugin.hueToken})` : 'var(--accent)';
}

export type ResolvedExternalEntryAction =
  | { mode: 'open_link'; href: string }
  | { mode: 'open_uri'; href: string }
  | { mode: 'copy'; text: string }
  | { mode: 'handoff' }
  | { mode: 'blocked'; reason: string };

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/;

function applyTemplate(
  template: string,
  context: { vaultPath?: string; taskCode?: string }
): string {
  return template
    .replaceAll('{vaultPath}', context.vaultPath ?? '')
    .replaceAll('{taskCode}', context.taskCode ?? '');
}

/**
 * 解析并校验插件声明的外部执行入口：
 * - url：仅放行 https://
 * - vscode：仅放行 vscode://
 * - vault_dir / command_template：仅返回前端复制文本，绝不执行命令
 * - mcp_handoff：打开标准 ExternalAgentHandoffDialog
 */
export function resolveExternalEntryAction(
  entry: PluginExternalEntry,
  context: { vaultPath?: string; taskCode?: string } = {}
): ResolvedExternalEntryAction {
  if (entry.kind === 'mcp_handoff') {
    return { mode: 'handoff' };
  }

  const resolved = applyTemplate(entry.target, context).trim();
  if (!resolved || CONTROL_CHARS_RE.test(resolved)) {
    return { mode: 'blocked', reason: '入口目标为空或包含非法控制字符' };
  }

  if (entry.kind === 'url') {
    if (!/^https:\/\/\S+$/i.test(resolved)) {
      return { mode: 'blocked', reason: '外部网页链接仅允许 https://' };
    }
    return { mode: 'open_link', href: resolved };
  }

  if (entry.kind === 'vscode') {
    if (!/^vscode:\/\/\S+$/i.test(resolved) || resolved.includes('..')) {
      return { mode: 'blocked', reason: '仅允许安全的 vscode:// 协议地址' };
    }
    return { mode: 'open_uri', href: resolved };
  }

  if ((entry.kind === 'vault_dir' || entry.kind === 'command_template') && resolved.includes('{vaultPath}')) {
    return { mode: 'blocked', reason: '请先选择一个工坊项目后再使用' };
  }

  return { mode: 'copy', text: resolved };
}
