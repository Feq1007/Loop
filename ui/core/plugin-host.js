/**
 * WorkPlatform v2 Plugin Host, Unified Task Workspace Slot, Cross-Module Resource Bus,
 * Background Job Watcher, AI Capability Bridge, and Micro-App (iframe) Protocol.
 */
(function () {
  const loadedModules = new Map();
  const prefetchedCategories = new Set();
  const hubDataCache = new Map(); // pluginId -> { data, ts }
  let activeHubCleanup = null;
  let activeHubPluginId = '';
  let activePersonalTabCleanup = null;
  let activePersonalTabPluginId = '';
  let activeWsCleanup = null;
  let activeWsPluginId = '';
  let wsCurrentMode = 'default'; // 'plugin' | 'default'
  let jobPollTimer = null;
  let jobPollInFlight = false;
  let recentJobs = [];
  const jobWatchers = new Map(); // jobId -> Set(fn)

  let resDrawerState = {
    tab: 'idea', // 'idea' | 'tools' | 'assets'
    onPick: null,
    filterCategory: '',
    items: []
  };

  function getPlugins() {
    return (window.state && Array.isArray(window.state.plugins)) ? window.state.plugins : [];
  }

  function findPluginByCategory(catDir) {
    return getPlugins().find((p) => p.categoryDir === catDir) || null;
  }

  function getPersonalTabPlugins() {
    return getPlugins().filter((p) => p.personalTab && p.personalTab.entry);
  }

  function prefetchPersonalTab(pluginId) {
    const plugin = getPlugins().find((p) => p.id === pluginId);
    if (!plugin || !plugin.personalTab?.entry) return;
    importPluginEntry(plugin, plugin.personalTab.entry).catch(() => {});
    if (plugin.baseApiUrl && !hubDataCache.has(plugin.id)) {
      window.api(`${plugin.baseApiUrl}/overview`)
        .then((data) => hubDataCache.set(plugin.id, { data, ts: Date.now() }))
        .catch(() => {});
    }
  }

  function unmountPersonalTab() {
    if (typeof activePersonalTabCleanup === 'function') {
      try { activePersonalTabCleanup(); } catch {}
    }
    activePersonalTabCleanup = null;
    activePersonalTabPluginId = '';
  }

  async function mountPersonalTab(pluginId, el) {
    const plugin = getPlugins().find((p) => p.id === pluginId);
    if (!plugin || !plugin.personalTab?.entry || !el) return false;
    unmountPersonalTab();
    const entryUrl = `${plugin.baseAssetUrl}/${plugin.personalTab.entry.replace(/^\/+/, '')}`;
    const hasCached = Boolean(getCachedHubData(plugin.id) && loadedModules.has(entryUrl));
    if (!hasCached) {
      el.innerHTML = renderLoadingSkeleton(`正在加载「${plugin.name}」...`);
    }
    try {
      const mod = await importPluginEntry(plugin, plugin.personalTab.entry);
      if (typeof mod.mount !== 'function') {
        throw new Error(`插件 ${plugin.id} 的 personalTab 模块未导出 mount(el, ctx)`);
      }
      const cleanup = await mod.mount(
        el,
        buildPluginContext({ plugin, mountMode: 'personalTab' })
      );
      activePersonalTabCleanup = typeof cleanup === 'function' ? cleanup : null;
      activePersonalTabPluginId = plugin.id;
      return true;
    } catch (err) {
      el.innerHTML = `<div class="wp-loading-card" style="color:var(--danger);">加载插件失败：${window.escapeHtml(err.message)}</div>`;
      return true;
    }
  }

  async function importPluginEntry(plugin, entryRel) {
    const url = `${plugin.baseAssetUrl}/${entryRel.replace(/^\/+/, '')}`;
    if (loadedModules.has(url)) return loadedModules.get(url);
    const mod = await import(url);
    loadedModules.set(url, mod);
    return mod;
  }

  function renderLoadingSkeleton(title) {
    const esc = window.escapeHtml || ((s) => String(s || ''));
    return `
      <div class="wp-loading-card">
        <div class="wp-loading-head">
          <span class="wp-spin" style="width:16px;height:16px;color:var(--accent);"></span>
          <span>${esc(title)}</span>
        </div>
        <div class="wp-skel-grid">
          <div><div class="wp-skel-block"></div><div class="wp-skel-line" style="width:72%;"></div></div>
          <div><div class="wp-skel-block"></div><div class="wp-skel-line" style="width:58%;"></div></div>
          <div><div class="wp-skel-block"></div><div class="wp-skel-line" style="width:80%;"></div></div>
        </div>
      </div>
    `;
  }

  /**
   * Hover / Idle Prefetch:
   * Silently preloads plugin JS module (and overview JSON) when user hovers over a sidebar item
   * or during browser idle time, turning first-click waits into instant opens.
   */
  function prefetchCategory(catDir) {
    if (!catDir || prefetchedCategories.has(catDir)) return;
    prefetchedCategories.add(catDir);

    const plugin = findPluginByCategory(catDir);
    if (plugin) {
      if (plugin.hub?.entry) {
        importPluginEntry(plugin, plugin.hub.entry).catch(() => {});
      }
      if (plugin.taskWorkspace?.entry) {
        importPluginEntry(plugin, plugin.taskWorkspace.entry).catch(() => {});
      }
      if (plugin.baseApiUrl) {
        window.api(`${plugin.baseApiUrl}/overview`)
          .then((data) => {
            hubDataCache.set(plugin.id, { data, ts: Date.now() });
          })
          .catch(() => {});
      }
      return;
    }

    // Also prefetch legacy scripts on hover (without executing heavy renders yet)
    if (catDir === '__PERSONAL__') window.WPLoader?.ensurePersonalBoard().catch(() => {});
    else if (catDir === '__TOOLS__') window.WPLoader?.ensureWealthTools({ needCharts: false }).catch(() => {});
    else if (catDir === '__ASSETS__') window.WPLoader?.ensureAssetLibrary().catch(() => {});
    else if (catDir === '08_财富记录') window.WPLoader?.ensureWealthTools({ needCharts: true }).catch(() => {});
    else if (catDir === '02_阅读计划') window.WPLoader?.ensureReadingHub().catch(() => {});
  }

  function scheduleIdlePrefetch() {
    const run = () => {
      for (const p of getPlugins()) {
        if (p.categoryDir) prefetchCategory(p.categoryDir);
      }
    };
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(run, { timeout: 2500 });
    } else {
      setTimeout(run, 1200);
    }
  }

  function getCachedHubData(pluginId) {
    return hubDataCache.get(pluginId)?.data || null;
  }

  function setCachedHubData(pluginId, data) {
    hubDataCache.set(pluginId, { data, ts: Date.now() });
  }

  function buildPluginContext(extra = {}) {
    return {
      wp: window.WP,
      api: window.api,
      toast: window.showToast,
      escapeHtml: window.escapeHtml,
      renderMarkdown: window.renderMarkdown,
      renderLoadingSkeleton,
      getCachedHubData,
      setCachedHubData,
      getState: () => window.state,
      refreshState: (force = false) => window.loadAll({ force }),
      enterTask: (taskId) => window.enterWorkspace(taskId),
      selectCategory: (catDir) => window.selectCategory(catDir),
      openResourceDrawer: (opts) => openResourceDrawer(opts),
      openJobsDrawer: () => openJobsDrawer(),
      watchJob,
      invokeAi,
      mountMicroApp,
      ...extra
    };
  }

  // ==================== HUB PLUGIN MOUNT / UNMOUNT ====================
  function unmountHub() {
    if (window.selectedCategory !== '__PERSONAL__') {
      unmountPersonalTab();
    }
    if (typeof activeHubCleanup === 'function') {
      try { activeHubCleanup(); } catch {}
    }
    activeHubCleanup = null;
    activeHubPluginId = '';
    const el = document.getElementById('plugin-hub-view');
    if (el) {
      el.style.display = 'none';
      el.innerHTML = '';
    }
  }

  async function mountHubForCategory(catDir) {
    const plugin = findPluginByCategory(catDir);
    if (!plugin || !plugin.hub || !plugin.hub.entry) return false;
    const el = document.getElementById('plugin-hub-view');
    if (!el) return false;

    if (activeHubPluginId && activeHubPluginId !== plugin.id) {
      unmountHub();
    }
    el.style.display = 'block';
    const hasCached = Boolean(getCachedHubData(plugin.id) && loadedModules.has(`${plugin.baseAssetUrl}/${plugin.hub.entry.replace(/^\/+/, '')}`));
    if (!hasCached) {
      el.innerHTML = renderLoadingSkeleton(`正在加载「${plugin.name}」...`);
    }
    try {
      const mod = await importPluginEntry(plugin, plugin.hub.entry);
      if (typeof mod.mount !== 'function') {
        throw new Error(`插件 ${plugin.id} 的 hub 模块未导出 mount(el, ctx)`);
      }
      const cleanup = await mod.mount(el, buildPluginContext({ plugin, categoryDir: catDir }));
      activeHubCleanup = typeof cleanup === 'function' ? cleanup : null;
      activeHubPluginId = plugin.id;
      return true;
    } catch (err) {
      el.innerHTML = `<div class="wp-loading-card" style="color:var(--danger);">加载插件失败：${window.escapeHtml(err.message)}</div>`;
      return true;
    }
  }

  // ==================== TASK WORKSPACE SLOT MOUNT / UNMOUNT ====================
  function unmountTaskWorkspace() {
    if (typeof activeWsCleanup === 'function') {
      try { activeWsCleanup(); } catch {}
    }
    activeWsCleanup = null;
    activeWsPluginId = '';
    wsCurrentMode = 'default';
    const bodyEl = document.getElementById('ws-body');
    const stageEl = document.getElementById('ws-plugin-stage');
    const toggleBtn = document.getElementById('ws-btn-plugin-mode');
    if (bodyEl) bodyEl.classList.remove('plugin-mode');
    if (stageEl) stageEl.innerHTML = '';
    if (toggleBtn) toggleBtn.style.display = 'none';
  }

  async function mountTaskWorkspace(task) {
    unmountTaskWorkspace();
    if (!task) return false;
    const plugin = findPluginByCategory(task.category);
    const toggleBtn = document.getElementById('ws-btn-plugin-mode');
    if (!plugin || !plugin.taskWorkspace || !plugin.taskWorkspace.entry) {
      if (toggleBtn) toggleBtn.style.display = 'none';
      return false;
    }

    if (toggleBtn) {
      toggleBtn.style.display = 'inline-flex';
      toggleBtn.textContent = '📄 切回通用工作区';
    }

    const bodyEl = document.getElementById('ws-body');
    const stageEl = document.getElementById('ws-plugin-stage');
    if (!bodyEl || !stageEl) return false;

    wsCurrentMode = 'plugin';
    bodyEl.classList.add('plugin-mode');
    stageEl.innerHTML = renderLoadingSkeleton(`正在加载「${plugin.name}」专属工作台...`);

    try {
      const mod = await importPluginEntry(plugin, plugin.taskWorkspace.entry);
      if (typeof mod.mount !== 'function') {
        throw new Error(`插件 ${plugin.id} 的 taskWorkspace 模块未导出 mount(el, ctx)`);
      }
      const cleanup = await mod.mount(
        stageEl,
        buildPluginContext({
          plugin,
          task,
          refreshTask: () => window.enterWorkspace(task.id, false)
        })
      );
      activeWsCleanup = typeof cleanup === 'function' ? cleanup : null;
      activeWsPluginId = plugin.id;
      return true;
    } catch (err) {
      stageEl.innerHTML = `<div class="wp-loading-card" style="color:var(--danger);">加载任务工作台失败：${window.escapeHtml(err.message)}</div>`;
      return true;
    }
  }

  function toggleTaskWorkspaceMode() {
    const bodyEl = document.getElementById('ws-body');
    const toggleBtn = document.getElementById('ws-btn-plugin-mode');
    if (!bodyEl || !activeWsPluginId) return;
    if (wsCurrentMode === 'plugin') {
      wsCurrentMode = 'default';
      bodyEl.classList.remove('plugin-mode');
      if (toggleBtn) toggleBtn.textContent = '🧩 切回插件工作台';
    } else {
      wsCurrentMode = 'plugin';
      bodyEl.classList.add('plugin-mode');
      if (toggleBtn) toggleBtn.textContent = '📄 切回通用工作区';
    }
  }

  // ==================== MICRO-APP (IFRAME + POSTMESSAGE) BRIDGE ====================
  function mountMicroApp(container, { url, taskId = '', context = {}, onMessage = null, height = '640px' }) {
    container.innerHTML = '';
    const iframe = document.createElement('iframe');
    iframe.className = 'wp-microapp-frame';
    iframe.style.height = height;
    iframe.src = url;
    iframe.allow = 'clipboard-read; clipboard-write; fullscreen';

    const handler = (ev) => {
      if (ev.source !== iframe.contentWindow) return;
      const msg = ev.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'microapp:ready') {
        iframe.contentWindow?.postMessage(
          { source: 'workplatform-host', type: 'host:init', payload: { taskId, context } },
          '*'
        );
      }
      if (typeof onMessage === 'function') onMessage(msg, iframe);
    };

    window.addEventListener('message', handler);
    iframe.addEventListener('load', () => {
      iframe.contentWindow?.postMessage(
        { source: 'workplatform-host', type: 'host:init', payload: { taskId, context } },
        '*'
      );
    });
    container.appendChild(iframe);

    return {
      iframe,
      post(type, payload) {
        iframe.contentWindow?.postMessage({ source: 'workplatform-host', type, payload }, '*');
      },
      destroy() {
        window.removeEventListener('message', handler);
        iframe.remove();
      }
    };
  }

  // ==================== AI CAPABILITY BRIDGE ====================
  async function invokeAi(capability, payload = {}, opts = {}) {
    return window.api('/api/ai/invoke', {
      method: 'POST',
      body: JSON.stringify({ capability, payload, opts })
    });
  }

  async function renderAiCapabilitiesSection() {
    const box = document.getElementById('ai-capabilities-box');
    if (!box) return;
    try {
      const data = await window.api('/api/ai/capabilities');
      const caps = data.summary?.capabilities || {};
      const esc = window.escapeHtml;
      box.innerHTML = `
        <div class="field-label" style="margin-top:8px;">通用 AI 能力槽位（供视频/阅读等插件统一调用）</div>
        <div class="wp-cap-grid">
          ${Object.entries(caps).map(([key, c]) => `
            <div class="wp-cap-card">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                <strong>${esc(key.toUpperCase())}</strong>
                <span class="status-badge ${c.ready ? 'status-done' : 'status-todo'}" style="font-size:10px;padding:1px 6px;">${c.ready ? '就绪' : '待接入'}</span>
              </div>
              <div style="color:var(--ink-2);margin-top:3px;">${esc(c.label)}</div>
              <div style="font-family:var(--font-mono);font-size:10.5px;color:var(--ink-3);margin-top:3px;">
                ${esc(c.model || c.toolId || c.provider || '未绑定')}
              </div>
            </div>
          `).join('')}
        </div>
      `;
    } catch {
      box.innerHTML = '';
    }
  }

  // ==================== BACKGROUND JOB QUEUE & SSE ====================
  function updateJobsBadge() {
    const running = recentJobs.filter((j) => j.status === 'running' || j.status === 'queued').length;
    const badges = [
      document.getElementById('wp-jobs-badge'),
      document.getElementById('ws-jobs-badge')
    ].filter(Boolean);
    for (const badge of badges) {
      if (running > 0) {
        badge.innerHTML = `<span class="wp-live-dot"></span> ${running} 运行中`;
        badge.style.display = 'inline-flex';
        badge.style.background = 'var(--cobalt-soft)';
        badge.style.color = 'var(--cobalt)';
        badge.style.borderColor = '#bfd6f2';
      } else if (recentJobs.length > 0) {
        badge.textContent = `⚡ 任务(${recentJobs.length})`;
        badge.style.display = 'inline-flex';
        badge.style.background = '';
        badge.style.color = '';
        badge.style.borderColor = '';
      } else {
        badge.textContent = '⚡ 后台任务';
        badge.style.display = 'inline-flex';
        badge.style.background = '';
        badge.style.color = '';
        badge.style.borderColor = '';
      }
    }
  }

  function upsertJob(job) {
    if (!job || !job.id) return;
    const idx = recentJobs.findIndex((x) => x.id === job.id);
    if (idx >= 0) recentJobs[idx] = job;
    else recentJobs.unshift(job);
    if (recentJobs.length > 50) recentJobs.length = 50;
    updateJobsBadge();
    const watchers = jobWatchers.get(job.id);
    if (watchers) {
      for (const fn of watchers) {
        try { fn(job); } catch {}
      }
    }
    const drawer = document.getElementById('wp-jobs-drawer');
    if (drawer && drawer.classList.contains('open')) {
      renderJobsDrawerBody();
    }
  }

  async function pollJobsOnce() {
    if (jobPollInFlight) return;
    jobPollInFlight = true;
    try {
      const data = await window.api('/api/jobs?limit=30');
      const list = data.jobs || [];
      recentJobs = list;
      updateJobsBadge();
      for (const j of list) {
        const watchers = jobWatchers.get(j.id);
        if (watchers) {
          for (const fn of watchers) {
            try { fn(j); } catch {}
          }
        }
      }
      const drawer = document.getElementById('wp-jobs-drawer');
      if (drawer && drawer.classList.contains('open')) {
        renderJobsDrawerBody();
      }
      const hasActive = list.some((j) => j.status === 'running' || j.status === 'queued');
      const drawerOpen = Boolean(drawer && drawer.classList.contains('open'));
      if (!hasActive && !drawerOpen && jobWatchers.size === 0) {
        stopJobPolling();
      }
    } catch {
      // ignore transient network errors
    } finally {
      jobPollInFlight = false;
    }
  }

  function stopJobPolling() {
    if (jobPollTimer) {
      clearInterval(jobPollTimer);
      jobPollTimer = null;
    }
  }

  /**
   * Smart adaptive polling (replaces persistent SSE EventSource):
   * - Holds ZERO permanent HTTP/1.1 sockets in Chrome (prevents 6-connection pool starvation
   *   across multiple tabs that causes /api/bootstrap to stall 10-15s).
   * - Polls every 1.8s ONLY while jobs are running/queued or the drawer is open; stops automatically when idle.
   */
  function ensureJobStream() {
    pollJobsOnce();
    if (!jobPollTimer) {
      jobPollTimer = setInterval(() => {
        if (document.hidden) return;
        pollJobsOnce();
      }, 1800);
    }
  }

  function watchJob(jobId, callback) {
    if (!jobWatchers.has(jobId)) jobWatchers.set(jobId, new Set());
    jobWatchers.get(jobId).add(callback);
    ensureJobStream();
    return () => {
      const set = jobWatchers.get(jobId);
      if (set) {
        set.delete(callback);
        if (set.size === 0) jobWatchers.delete(jobId);
      }
    };
  }

  window.addEventListener('beforeunload', stopJobPolling);

  async function openJobsDrawer() {
    ensureJobStream();
    const drawer = document.getElementById('wp-jobs-drawer');
    if (!drawer) return;
    drawer.classList.add('open');
    try {
      const data = await window.api('/api/jobs?limit=30');
      recentJobs = data.jobs || [];
      updateJobsBadge();
    } catch {}
    renderJobsDrawerBody();
  }

  function closeJobsDrawer() {
    document.getElementById('wp-jobs-drawer')?.classList.remove('open');
  }

  async function cancelBgJob(jobId) {
    try {
      await window.api(`/api/jobs/${encodeURIComponent(jobId)}/cancel`, { method: 'POST' });
      window.showToast('已发送取消指令');
    } catch (err) {
      window.showToast('取消失败：' + err.message);
    }
  }

  function renderJobsDrawerBody() {
    const body = document.getElementById('wp-jobs-drawer-body');
    if (!body) return;
    const esc = window.escapeHtml;
    if (!recentJobs.length) {
      body.innerHTML = '<div style="text-align:center;color:var(--ink-3);padding:32px 10px;">暂无后台任务记录<br/><small>下载对标视频、语音转写、AI 批处理等长耗时任务会在此实时展示进度。</small></div>';
      return;
    }
    const statusMap = {
      queued: '排队中',
      running: '运行中',
      completed: '已完成',
      failed: '失败',
      cancelled: '已取消'
    };
    body.innerHTML = recentJobs.map((j) => `
      <div class="wp-job-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <strong style="font-size:13px;display:inline-flex;align-items:center;gap:6px;">
            ${(j.status === 'running' || j.status === 'queued') ? '<span class="wp-spin" style="color:var(--cobalt);"></span>' : ''}
            ${esc(j.title)}
          </strong>
          <div style="display:flex;align-items:center;gap:6px;">
            <span class="id-badge" style="font-size:10.5px;">${statusMap[j.status] || esc(j.status)} · ${j.progress || 0}%</span>
            ${(j.status === 'running' || j.status === 'queued')
              ? `<button class="btn btn-xs btn-danger" onclick="WP.jobs.cancel('${esc(j.id)}')">取消</button>`
              : ''}
          </div>
        </div>
        <div class="wp-job-bar"><div class="wp-job-bar-fill ${esc(j.status)}" style="width:${Math.max(j.status === 'running' || j.status === 'queued' ? 6 : 0, j.progress || 0)}%;"></div></div>
        <div style="font-size:11.5px;color:var(--ink-2);">${esc(j.message || '')}</div>
        ${j.logs && j.logs.length ? `<div class="wp-job-logs">${esc(j.logs.slice(-8).join('\n'))}</div>` : ''}
      </div>
    `).join('');
  }

  // ==================== CROSS-MODULE RESOURCE LINKAGE DRAWER (IDEA / TOOLS / ASSETS) ====================
  function openResourceDrawer(opts = {}) {
    resDrawerState = {
      tab: opts.tab || 'idea',
      onPick: typeof opts.onPick === 'function' ? opts.onPick : null,
      filterCategory: opts.category || (window.activeTask ? window.activeTask.category : '')
    };
    const drawer = document.getElementById('wp-resource-drawer');
    if (!drawer) return;
    drawer.classList.add('open');
    renderResourceDrawer();
  }

  function closeResourceDrawer() {
    document.getElementById('wp-resource-drawer')?.classList.remove('open');
    resDrawerState.onPick = null;
  }

  function switchResourceTab(tab) {
    resDrawerState.tab = tab;
    renderResourceDrawer();
  }

  async function linkResourceToCurrentTask(title, url, note) {
    if (typeof resDrawerState.onPick === 'function') {
      resDrawerState.onPick({ title, url, note });
      closeResourceDrawer();
      return;
    }
    if (!window.activeTask) {
      window.showToast('当前未打开具体任务');
      return;
    }
    if (Array.isArray(window.wsReferences)) {
      window.wsReferences.push({ title, url, note: note || '' });
      await window.saveWorkspace(true);
      window.showToast(`已关联到当前任务参考来源：${title}`);
      if (typeof window.renderWsStage === 'function') window.renderWsStage();
    }
  }

  async function linkResourceByIndex(idx) {
    const item = resDrawerState.items[idx];
    if (!item) return;
    return linkResourceToCurrentTask(item.title, item.url, item.note);
  }

  async function renderResourceDrawer() {
    const tabsEl = document.getElementById('wp-resource-tabs');
    const bodyEl = document.getElementById('wp-resource-body');
    if (!tabsEl || !bodyEl) return;
    const esc = window.escapeHtml;
    const tabs = [
      { id: 'idea', label: '💡 Idea 灵感' },
      { id: 'tools', label: '🛠️ 共享工具' },
      { id: 'assets', label: '🎨 素材中心' }
    ];
    tabsEl.innerHTML = tabs.map((t) =>
      `<button class="btn btn-sm ${resDrawerState.tab === t.id ? 'btn-primary' : ''}" onclick="WP.resources.switchTab('${t.id}')">${t.label}</button>`
    ).join('');

    if (resDrawerState.tab === 'idea') {
      const ideas = ((window.state && window.state.tasks) || []).filter((t) => t.prefix === 'IDEA');
      if (!ideas.length) {
        resDrawerState.items = [];
        bodyEl.innerHTML = '<div style="color:var(--ink-3);text-align:center;padding:24px;">暂无 Idea 记录</div>';
        return;
      }
      resDrawerState.items = ideas.map((it) => ({
        title: it.title,
        url: '#/task/' + it.id,
        note: '关联 Idea ' + it.id
      }));
      bodyEl.innerHTML = ideas.map((it, idx) => `
        <div class="wp-res-item">
          <div style="min-width:0;flex:1;">
            <div style="font-weight:700;font-size:13px;">💡 ${esc(it.title)}</div>
            <div style="font-size:11.5px;color:var(--ink-3);font-family:var(--font-mono);margin-top:2px;">${esc(it.id)} · ${esc(it.status)}</div>
            ${it.goal ? `<div style="font-size:12px;color:var(--ink-2);margin-top:4px;">${esc(it.goal.slice(0, 90))}</div>` : ''}
          </div>
          <div style="display:flex;flex-direction:column;gap:4px;">
            <button class="btn btn-xs btn-primary" onclick="WP.resources.pickByIndex(${idx})">引用</button>
            <button class="btn btn-xs" onclick="closeResourceDrawer();enterWorkspace('${esc(it.id)}')">打开</button>
          </div>
        </div>
      `).join('');
      return;
    }

    if (resDrawerState.tab === 'tools') {
      bodyEl.innerHTML = '<div style="color:var(--ink-3);text-align:center;padding:18px;">正在加载工具清单...</div>';
      const tools = await window.WPLoader.ensureToolsData(false);
      const cat = resDrawerState.filterCategory;
      const sorted = tools.slice().sort((a, b) => {
        const aMatch = cat && (a.categories || []).includes(cat) ? 1 : 0;
        const bMatch = cat && (b.categories || []).includes(cat) ? 1 : 0;
        return bMatch - aMatch;
      });
      const shown = sorted.slice(0, 60);
      resDrawerState.items = shown.map((t) => ({
        title: t.name,
        url: t.externalPath || ('10_工具目录/' + t.id),
        note: '调用工具 ' + t.id
      }));
      bodyEl.innerHTML = shown.map((t, idx) => {
        const matched = cat && (t.categories || []).includes(cat);
        return `
          <div class="wp-res-item" style="${matched ? 'border-color:var(--cobalt);' : ''}">
            <div style="min-width:0;flex:1;">
              <div style="font-weight:700;font-size:13px;">${t.icon || '🛠️'} ${esc(t.name)} ${matched ? '<span class="id-badge" style="font-size:10px;color:var(--cobalt);">当前领域</span>' : ''}</div>
              <div style="font-size:11.5px;color:var(--ink-2);margin-top:3px;">${esc((t.description || '').slice(0, 80))}</div>
            </div>
            <div style="display:flex;flex-direction:column;gap:4px;">
              <button class="btn btn-xs btn-primary" onclick="WP.resources.pickByIndex(${idx})">关联</button>
              <button class="btn btn-xs" onclick="wpCategoryToolAction('open','${esc(t.id)}')">📁</button>
            </div>
          </div>
        `;
      }).join('');
      return;
    }

    if (resDrawerState.tab === 'assets') {
      bodyEl.innerHTML = '<div style="color:var(--ink-3);text-align:center;padding:18px;">正在加载素材中心...</div>';
      try {
        const data = await window.api('/api/assets-lib');
        const items = (data.items || []).slice(0, 60);
        if (!items.length) {
          resDrawerState.items = [];
          bodyEl.innerHTML = '<div style="color:var(--ink-3);text-align:center;padding:24px;">素材中心暂无条目，可前往左侧「🎨 素材中心」上传或登记。</div>';
          return;
        }
        resDrawerState.items = items.map((a) => ({
          title: a.title || a.name,
          url: a.sourceUrl || a.localPath || ('11_素材中心/' + a.relPath),
          note: '素材 ' + a.category
        }));
        bodyEl.innerHTML = items.map((a, idx) => `
          <div class="wp-res-item">
            <div style="min-width:0;flex:1;">
              <div style="font-weight:700;font-size:13px;">${esc(a.title || a.name)}</div>
              <div style="font-size:11.5px;color:var(--ink-3);margin-top:2px;">${esc(a.category)} · ${esc(a.mediaType || '')}</div>
            </div>
            <button class="btn btn-xs btn-primary" onclick="WP.resources.pickByIndex(${idx})">引用</button>
          </div>
        `).join('');
      } catch (err) {
        bodyEl.innerHTML = `<div style="color:var(--danger);padding:16px;">加载素材失败：${esc(err.message)}</div>`;
      }
    }
  }

  window.closeResourceDrawer = closeResourceDrawer;
  window.closeJobsDrawer = closeJobsDrawer;

  window.WP = {
    version: '2.0',
    loader: window.WPLoader,
    plugins: {
      list: getPlugins,
      findByCategory: findPluginByCategory,
      getPersonalTabPlugins,
      prefetchPersonalTab,
      mountPersonalTab,
      unmountPersonalTab,
      prefetchCategory,
      scheduleIdlePrefetch,
      renderLoadingSkeleton,
      mountHubForCategory,
      unmountHub,
      mountTaskWorkspace,
      unmountTaskWorkspace,
      toggleTaskWorkspaceMode
    },
    jobs: {
      openDrawer: openJobsDrawer,
      closeDrawer: closeJobsDrawer,
      watch: watchJob,
      cancel: cancelBgJob,
      ensureStream: ensureJobStream
    },
    ai: {
      invoke: invokeAi,
      renderCapabilitiesSection: renderAiCapabilitiesSection
    },
    resources: {
      openDrawer: openResourceDrawer,
      closeDrawer: closeResourceDrawer,
      switchTab: switchResourceTab,
      pick: linkResourceToCurrentTask,
      pickByIndex: linkResourceByIndex
    },
    mountMicroApp
  };
})();
