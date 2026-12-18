/**
 * In-memory hot index with short TTL + write-through invalidation + promise coalescing.
 * Disk JSON/Markdown remains the single source of truth; external Agent edits become
 * visible within TTL seconds or immediately via force refresh.
 */
export function createWorkspaceStore({
  rootDir,
  categories,
  scanTasksOnly,
  scanTools,
  loadWealthSummary,
  countAssets,
  getPluginManifests,
  getAiSummary,
  ttls = {}
}) {
  const cfg = {
    tasksMs: ttls.tasksMs ?? 3000,
    toolsMs: ttls.toolsMs ?? 15000,
    wealthMs: ttls.wealthMs ?? 15000,
    assetsMs: ttls.assetsMs ?? 10000
  };

  const cache = {
    tasks: { data: null, ts: 0, inflight: null },
    tools: { data: null, ts: 0, inflight: null },
    wealth: { data: null, ts: 0, inflight: null },
    assets: { data: null, ts: 0, inflight: null }
  };

  async function getSlot(key, ttlMs, loader, force = false) {
    const slot = cache[key];
    const now = Date.now();
    const isFresh = slot.data !== null && now - slot.ts < ttlMs;
    if (!force && isFresh) {
      return slot.data;
    }

    // Stale-While-Revalidate: if we already have cached data and this is not a forced refresh,
    // return immediately in <1ms and refresh asynchronously in the background so heavy disk I/O
    // (e.g. yt-dlp/ffmpeg/antivirus) NEVER blocks /api/bootstrap.
    if (!force && slot.data !== null) {
      if (!slot.inflight) {
        slot.inflight = Promise.resolve()
          .then(() => loader())
          .then((val) => {
            slot.data = val;
            slot.ts = Date.now();
            slot.inflight = null;
            return val;
          })
          .catch(() => {
            slot.inflight = null;
          });
      }
      return slot.data;
    }

    if (slot.inflight) return slot.inflight;
    slot.inflight = Promise.resolve()
      .then(() => loader())
      .then((val) => {
        slot.data = val;
        slot.ts = Date.now();
        slot.inflight = null;
        return val;
      })
      .catch((err) => {
        slot.inflight = null;
        throw err;
      });
    return slot.inflight;
  }

  function invalidate(scope = 'all') {
    if (scope === 'all') {
      for (const k of Object.keys(cache)) {
        cache[k].ts = 0;
      }
      return;
    }
    if (cache[scope]) {
      cache[scope].ts = 0;
    }
  }

  async function getTasks(force = false) {
    return getSlot('tasks', cfg.tasksMs, scanTasksOnly, force);
  }

  async function getTools(force = false) {
    return getSlot('tools', cfg.toolsMs, scanTools, force);
  }

  async function getWealthSummary(force = false) {
    return getSlot('wealth', cfg.wealthMs, loadWealthSummary, force);
  }

  async function getAssetsCount(force = false) {
    return getSlot('assets', cfg.assetsMs, countAssets, force);
  }

  async function warm() {
    await Promise.allSettled([
      getTasks(true),
      getTools(true),
      getWealthSummary(true),
      getAssetsCount(true)
    ]);
  }

  /**
   * Lightweight bootstrap payload for first paint (<20KB, <10ms from memory).
   * Omits full 100KB+ tool details (loaded lazily when Tools or Category Strip requests them).
   */
  async function getBootstrap({ force = false } = {}) {
    const [taskData, tools, wealthSummary, assetsCount, aiSummary] = await Promise.all([
      getTasks(force),
      getTools(force),
      getWealthSummary(force),
      getAssetsCount(force),
      getAiSummary ? getAiSummary() : Promise.resolve(null)
    ]);

    // Compact tool index for category tool strips without carrying heavy descriptions/capabilities
    const toolIndex = (tools || []).map((t) => ({
      id: t.id,
      name: t.name,
      icon: t.icon || '🛠️',
      categories: t.categories || [],
      hasMcp: Boolean(t.mcpConfig),
      group: t.group || ''
    }));

    return {
      rootDir,
      categories,
      parents: taskData.parents,
      tasks: taskData.tasks,
      tags: taskData.tags,
      toolsCount: toolIndex.length,
      toolIndex,
      assetsCount: Number(assetsCount) || 0,
      wealthSummary,
      plugins: getPluginManifests ? getPluginManifests() : [],
      aiSummary,
      cachedAt: new Date().toISOString()
    };
  }

  /**
   * Backward-compatible /api/state payload accelerated by the same hot index.
   */
  async function getFullState({ force = false } = {}) {
    const [taskData, tools, wealthSummary] = await Promise.all([
      getTasks(force),
      getTools(force),
      getWealthSummary(force)
    ]);
    return {
      rootDir,
      categories,
      parents: taskData.parents,
      tasks: taskData.tasks,
      tools,
      wealthSummary,
      tags: taskData.tags
    };
  }

  return {
    invalidate,
    warm,
    getTasks,
    getTools,
    getWealthSummary,
    getAssetsCount,
    getBootstrap,
    getFullState
  };
}
