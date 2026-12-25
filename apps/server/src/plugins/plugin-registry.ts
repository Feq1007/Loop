import fs from 'node:fs';
import path from 'node:path';
import { PluginManifestSchema, type PluginManifest } from '@workplatform/shared';
import { config, isInsideDir } from '../config.js';

export type PluginManifestV3 = PluginManifest & {
  pluginDir: string;
};

let registry = new Map<string, PluginManifestV3>();

function stripInternal(manifest: PluginManifestV3): Omit<PluginManifestV3, 'pluginDir'> {
  const { pluginDir: _d, ...rest } = manifest;
  return rest;
}

/**
 * 纯无环插件注册表：只依赖共享契约与 config，不引用任何 domain service。
 * 支持自动发现、严格 Schema 校验与热重载。
 */
export function discoverPlugins(): PluginManifestV3[] {
  const next = new Map<string, PluginManifestV3>();
  if (!fs.existsSync(config.pluginsRoot)) {
    registry = next;
    return [];
  }

  for (const entry of fs.readdirSync(config.pluginsRoot, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name.startsWith('_')) continue;
    const pDir = path.join(config.pluginsRoot, entry.name);
    if (!isInsideDir(config.pluginsRoot, pDir)) continue;
    const manifestPath = path.join(pDir, 'manifest.json');
    if (!fs.existsSync(manifestPath)) continue;

    try {
      const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
      const parsed = PluginManifestSchema.parse(raw);
      next.set(parsed.id, { ...parsed, pluginDir: pDir });
    } catch (err) {
      console.error(`[PluginRegistry] Invalid manifest at ${manifestPath}:`, (err as Error).message);
    }
  }

  registry = next;
  return Array.from(registry.values());
}

export function listPlugins(): Array<Omit<PluginManifestV3, 'pluginDir'>> {
  if (registry.size === 0) discoverPlugins();
  return Array.from(registry.values()).map(stripInternal);
}

export function getPluginById(pluginId: string): PluginManifestV3 | null {
  if (registry.size === 0) discoverPlugins();
  return registry.get(pluginId) ?? null;
}

export function findPluginByCategory(categoryDir: string): Omit<PluginManifestV3, 'pluginDir'> | null {
  if (registry.size === 0) discoverPlugins();
  for (const p of registry.values()) {
    if (p.categoryDir === categoryDir) {
      return stripInternal(p);
    }
  }
  return null;
}

export function findPluginByIdOrCategory(
  ownerPluginId?: string | null,
  categoryDir?: string | null
): Omit<PluginManifestV3, 'pluginDir'> | null {
  if (ownerPluginId) {
    const byId = getPluginById(ownerPluginId);
    if (byId) return stripInternal(byId);
  }
  if (categoryDir) {
    return findPluginByCategory(categoryDir);
  }
  return null;
}
