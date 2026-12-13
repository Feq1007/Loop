import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { serveStaticFile, isInsideDir } from './static.mjs';

/**
 * Discovers plugins under `plugins/<id>/manifest.json`, loads optional server handlers,
 * serves plugin frontend ES modules with ETag, and routes `/api/plugins/<id>/*`.
 */
export function createPluginLoader({ pluginsDir, createPluginContext }) {
  let plugins = new Map(); // id -> { manifest, dir, serverRel, handleRequest }

  async function discoverAndLoad() {
    await fs.mkdir(pluginsDir, { recursive: true });
    const nextPlugins = new Map();

    let entries = [];
    try {
      entries = await fs.readdir(pluginsDir, { withFileTypes: true });
    } catch {
      plugins = nextPlugins;
      return [];
    }

    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name.startsWith('_')) continue;
      const dir = path.join(pluginsDir, entry.name);
      const manifestPath = path.join(dir, 'manifest.json');
      let manifest;
      try {
        manifest = JSON.parse(await fs.readFile(manifestPath, 'utf-8'));
      } catch {
        continue;
      }
      if (!manifest || !manifest.id) continue;

      const record = {
        id: String(manifest.id),
        dir,
        serverRel: manifest.server ? path.normalize(String(manifest.server)) : '',
        manifest: {
          id: String(manifest.id),
          name: manifest.name || manifest.id,
          version: manifest.version || '1.0.0',
          icon: manifest.icon || '🧩',
          description: manifest.description || '',
          categoryDir: manifest.categoryDir || '',
          navSlot: manifest.navSlot || '',
          personalTab: manifest.personalTab || null,
          hub: manifest.hub || null,
          taskWorkspace: manifest.taskWorkspace || null,
          capabilities: Array.isArray(manifest.capabilities) ? manifest.capabilities : [],
          tools: Array.isArray(manifest.tools) ? manifest.tools : []
        },
        handleRequest: null
      };

      if (manifest.server) {
        const serverFile = path.resolve(dir, manifest.server);
        if (isInsideDir(dir, serverFile)) {
          try {
            const modUrl = `${pathToFileURL(serverFile).href}?v=${Date.now()}`;
            const mod = await import(modUrl);
            if (typeof mod.register === 'function') {
              const ctx = createPluginContext(record.manifest, dir);
              const registered = await mod.register(ctx);
              if (typeof registered === 'function') {
                record.handleRequest = registered;
              } else if (registered && typeof registered.handleRequest === 'function') {
                record.handleRequest = registered.handleRequest;
              }
            }
          } catch (err) {
            console.error(`[PluginLoader] Failed to load server for plugin "${record.id}":`, err.message);
            record.manifest.loadError = err.message;
          }
        }
      }

      nextPlugins.set(record.id, record);
    }

    plugins = nextPlugins;
    return getClientManifests();
  }

  function getClientManifests() {
    return Array.from(plugins.values()).map((p) => ({
      ...p.manifest,
      baseAssetUrl: `/plugins/${encodeURIComponent(p.id)}`,
      baseApiUrl: `/api/plugins/${encodeURIComponent(p.id)}`
    }));
  }

  async function handlePluginApi(req, res, url, pathname) {
    const match = pathname.match(/^\/api\/plugins\/([^/]+)(\/.*)?$/);
    if (!match) return false;
    const pluginId = decodeURIComponent(match[1]);
    const subPath = match[2] || '/';
    const plugin = plugins.get(pluginId);
    if (!plugin || typeof plugin.handleRequest !== 'function') {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: `插件接口不存在：${pluginId}` }));
      return true;
    }
    const handled = await plugin.handleRequest(req, res, url, subPath);
    if (!handled && !res.writableEnded) {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: `插件路由未找到：${pluginId}${subPath}` }));
    }
    return true;
  }

  async function handlePluginAsset(req, res, pathname) {
    const match = pathname.match(/^\/plugins\/([^/]+)\/(.+)$/);
    if (!match) return false;
    const pluginId = decodeURIComponent(match[1]);
    const relPath = match[2];
    const plugin = plugins.get(pluginId);
    if (!plugin) return false;
    // Block serving server-side plugin source directly
    if (plugin.serverRel && path.normalize(relPath) === plugin.serverRel) {
      res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Forbidden' }));
      return true;
    }
    const target = path.resolve(plugin.dir, relPath);
    return serveStaticFile(req, res, target, { baseDir: plugin.dir });
  }

  return {
    discoverAndLoad,
    getClientManifests,
    handlePluginApi,
    handlePluginAsset
  };
}
