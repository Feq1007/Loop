/**
 * WorkPlatform v2 Lazy Loader & Legacy Classic-Script Compatibility Bridge.
 * - Keeps heavy vendor libs (ECharts, Three.js, Foliate-js) and all 6 legacy plugins
 *   completely off the initial page load critical path.
 * - Uses deduplicated dynamic <script> injection for classic scripts (preserving global
 *   onclick handlers) and dynamic import() for ES modules.
 */
(function () {
  const scriptPromises = new Map();
  const modulePromises = new Map();

  function loadScript(src) {
    if (scriptPromises.has(src)) return scriptPromises.get(src);
    const p = new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = src;
      el.async = false;
      el.onload = () => resolve(true);
      el.onerror = () => {
        scriptPromises.delete(src);
        reject(new Error(`加载脚本失败：${src}`));
      };
      document.body.appendChild(el);
    });
    scriptPromises.set(src, p);
    return p;
  }

  function loadModule(src) {
    if (modulePromises.has(src)) return modulePromises.get(src);
    const p = import(src).catch((err) => {
      modulePromises.delete(src);
      throw err;
    });
    modulePromises.set(src, p);
    return p;
  }

  async function ensureEcharts() {
    if (typeof window.echarts !== 'undefined') return true;
    await loadScript('/assets/echarts.min.js');
    return true;
  }

  async function ensureToolsData(force = false) {
    if (!force && window.state && window.state._toolsLoaded && Array.isArray(window.state.tools)) {
      return window.state.tools;
    }
    const res = await window.api(`/api/tools${force ? '?force=1' : ''}`);
    if (window.state) {
      window.state.tools = res.tools || [];
      window.state._toolsLoaded = true;
    }
    return res.tools || [];
  }

  async function ensureWealthTools({ needCharts = false } = {}) {
    const tasks = [loadScript('/assets/wealth-tools.js')];
    if (needCharts) tasks.push(ensureEcharts());
    tasks.push(ensureToolsData(false));
    await Promise.all(tasks);
    return true;
  }

  async function ensurePersonalBoard() {
    await loadScript('/assets/personal-board.js');
    return true;
  }

  async function ensureReadingHub() {
    await Promise.all([ensureEcharts(), loadScript('/assets/reading-hub.js')]);
    return true;
  }

  async function ensureVideoStudio() {
    await loadScript('/assets/video-studio.js');
    return true;
  }

  async function ensureAssetLibrary() {
    await loadScript('/assets/asset-library.js');
    return true;
  }

  // Lazy async proxy stub for Three.js 3D Photo Showcase (keeps 1.2MB+ Three.js out of initial load)
  let _photo3dLoaded = false;
  window.openPhotoShowcase3D = async function lazyOpenPhotoShowcase3D(options = {}) {
    if (!_photo3dLoaded) {
      if (typeof window.showToast === 'function') window.showToast('正在按需加载 3D 展厅引擎...');
      await loadModule('/assets/photo-showcase-3d.js');
      _photo3dLoaded = true;
    }
    if (typeof window.openPhotoShowcase3D === 'function' && window.openPhotoShowcase3D !== lazyOpenPhotoShowcase3D) {
      return window.openPhotoShowcase3D(options);
    }
  };

  // Lazy async proxy stub for Foliate-js E-book Reader (keeps foliate-js module tree out of initial load)
  let _readerLoaded = false;
  window.openFoliateReader = async function lazyOpenFoliateReader(...args) {
    if (!_readerLoaded) {
      if (typeof window.showToast === 'function') window.showToast('正在按需加载电子书阅读器内核...');
      await loadModule('/assets/reading-reader.js');
      _readerLoaded = true;
    }
    if (typeof window.openFoliateReader === 'function' && window.openFoliateReader !== lazyOpenFoliateReader) {
      return window.openFoliateReader(...args);
    }
  };

  // Lightweight category tools strip fallback before wealth-tools.js is loaded
  window.wpCategoryToolAction = async function wpCategoryToolAction(action, id, extra) {
    await ensureWealthTools({ needCharts: false });
    if (action === 'mcp' && typeof window.copyToolMcp === 'function') return window.copyToolMcp(id);
    if (action === 'readme' && typeof window.viewToolReadme === 'function') return window.viewToolReadme(id, extra || id);
    if (action === 'open' && typeof window.openToolDir === 'function') return window.openToolDir(id);
    if (action === 'cat' && typeof window.openToolsFilteredByCat === 'function') return window.openToolsFilteredByCat(id);
  };

  window.renderCategoryToolsStrip = function renderCategoryToolsStripFallback(catDir) {
    const src = (window.state && Array.isArray(window.state.tools) && window.state.tools.length)
      ? window.state.tools
      : ((window.state && window.state.toolIndex) || []);
    const bound = src.filter((t) => (t.categories || []).includes(catDir));
    if (!bound.length) return '';
    const esc = window.escapeHtml || ((s) => String(s || ''));
    const shown = bound.slice(0, 6);
    const rest = bound.length - shown.length;
    return `
      <div class="cat-tools-strip">
        <span class="strip-label">🛠️ 关联工具 (${bound.length})：</span>
        ${shown.map((t) => `
          <span class="cat-tool-pill">
            <span>${t.icon || '🛠️'} <strong>${esc(t.name)}</strong></span>
            ${(t.mcpConfig || t.hasMcp) ? `<button class="btn btn-xs btn-cobalt" onclick="wpCategoryToolAction('mcp','${esc(t.id)}')">复制 MCP</button>` : ''}
            <button class="btn btn-xs" onclick="wpCategoryToolAction('readme','${esc(t.id)}','${esc(t.name)}')">说明</button>
            <button class="btn btn-xs" onclick="wpCategoryToolAction('open','${esc(t.id)}')">📁</button>
          </span>
        `).join('')}
        ${rest > 0 ? `<button class="btn btn-xs btn-cobalt" onclick="wpCategoryToolAction('cat','${esc(catDir)}')">查看全部 ${bound.length} 个工具 →</button>` : ''}
      </div>
    `;
  };

  window.WPLoader = {
    loadScript,
    loadModule,
    ensureEcharts,
    ensureToolsData,
    ensureWealthTools,
    ensurePersonalBoard,
    ensureReadingHub,
    ensureVideoStudio,
    ensureAssetLibrary
  };
})();
