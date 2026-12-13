/* ==================== SHARED TOOL LIBRARY & WEALTH ANALYTICS HUB ==================== */

const wtState = {
  wealthMode: 'analytics', // 'analytics' | 'tasks'
  wealthTab: 'yearly',     // 'import' | 'yearly' | 'monthly' | 'category' | 'time' | 'insights' | 'transactions'
  year: '',
  month: '',
  source: 'ALL',
  catRange: 'year',
  selectedCatDetail: '',
  txFilters: {
    direction: 'ALL',
    category: 'ALL',
    keyword: '',
    unclassifiedOnly: false,
    page: 1
  },
  overview: null,
  categoriesList: [],
  ruleCount: 0,
  archivedBillsCount: 0,
  charts: [],
  toolGroup: 'ALL',
  toolInstallType: 'ALL',
  toolKeyword: ''
};

function disposeWealthCharts() {
  for (const c of wtState.charts) {
    try { c.dispose(); } catch {}
  }
  wtState.charts = [];
}

function mountChart(domId, option) {
  const el = document.getElementById(domId);
  if (!el || typeof echarts === 'undefined') return null;
  const chart = echarts.init(el);
  chart.setOption(option);
  wtState.charts.push(chart);
  return chart;
}

window.addEventListener('resize', () => {
  for (const c of wtState.charts) {
    try { c.resize(); } catch {}
  }
});

function fmtMoney(n) {
  const v = Number(n) || 0;
  return '¥' + v.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtDelta(rate) {
  if (rate === null || rate === undefined) return '<span style="color:var(--ink-3);font-size:11px;">无上期对比</span>';
  const sign = rate > 0 ? '+' : '';
  const color = rate > 0 ? '#dc2626' : '#16a34a';
  return `<span style="color:${color};font-size:11px;font-family:var(--font-mono);">${sign}${rate}%</span>`;
}

/* ==================== 1. SHARED TOOL LIBRARY ==================== */

const TOOL_GROUPS = [
  { id: 'ALL', label: '全部工具', icon: '🗂️' },
  { id: 'video', label: '视频与音画', icon: '🎬' },
  { id: 'ai', label: 'AI 与大模型', icon: '🤖' },
  { id: 'dev', label: '开发与数据库', icon: '💻' },
  { id: 'productivity', label: '效率与文档', icon: '📝' },
  { id: 'network', label: '网络与下载', icon: '🌐' },
  { id: 'system', label: '系统运维', icon: '🛠️' },
  { id: 'game', label: '游戏与引擎', icon: '🎮' },
  { id: 'wealth', label: '财富与内置', icon: '🧾' }
];

const INSTALL_TYPE_META = {
  'portable-local': { label: '📦 便携已迁入', bg: '#ecfdf5', color: '#15803d', border: '#bbf7d0' },
  'portable-linked': { label: '🔗 便携(原地)', bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  'cli-mcp': { label: '⚡ CLI / MCP', bg: '#fef3c7', color: '#b45309', border: '#fde68a' },
  'builtin': { label: '🧩 工作台内置', bg: '#f3e8ff', color: '#7e22ce', border: '#e9d5ff' },
  'installed': { label: '🖥️ 已安装软件', bg: '#f1f5f9', color: '#475569', border: '#cbd5e1' }
};

function renderCategoryToolsStrip(catDir) {
  const bound = (state.tools || []).filter((t) => (t.categories || []).includes(catDir));
  if (!bound.length) return '';
  const shown = bound.slice(0, 6);
  const rest = bound.length - shown.length;
  return `
    <div class="wt-tools-strip">
      <div style="display:flex;align-items:center;gap:8px;font-weight:600;font-size:12.5px;color:var(--ink-2);">
        <span>🛠️ 本领域关联工具 (${bound.length})</span>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        ${shown.map((t) => `
          <div class="wt-tool-pill">
            <span>${t.icon || '🛠️'} <strong>${escapeHtml(t.name)}</strong></span>
            ${t.mcpConfig ? `<button class="btn btn-xs btn-cobalt" onclick="copyToolMcp('${escapeHtml(t.id)}')">复制 MCP</button>` : ''}
            <button class="btn btn-xs" onclick="viewToolReadme('${escapeHtml(t.id)}','${escapeHtml(t.name)}')">说明</button>
            <button class="btn btn-xs" onclick="openToolDir('${escapeHtml(t.id)}')">📁</button>
          </div>
        `).join('')}
        ${rest > 0 ? `<button class="btn btn-xs btn-cobalt" onclick="openToolsFilteredByCat('${escapeHtml(catDir)}')">查看全部 ${bound.length} 个工具 →</button>` : ''}
      </div>
    </div>
  `;
}

function openToolsFilteredByCat(catDir) {
  const map = {
    '03_视频制作': 'video',
    '04_游戏制作': 'game',
    '05_开发计划': 'dev',
    '08_财富记录': 'wealth',
    '02_阅读计划': 'productivity'
  };
  wtState.toolGroup = map[catDir] || 'ALL';
  wtState.toolInstallType = 'ALL';
  wtState.toolKeyword = '';
  selectCategory('__TOOLS__');
}

function jumpToToolId(toolId) {
  wtState.toolGroup = 'ALL';
  wtState.toolInstallType = 'ALL';
  wtState.toolKeyword = toolId;
  renderToolsLibraryView();
}

function onToolSearchInput(el) {
  const pos = el.selectionStart ?? el.value.length;
  wtState.toolKeyword = el.value;
  renderToolsLibraryView();
  const nextEl = document.getElementById('wt-tool-search');
  if (nextEl) {
    nextEl.focus();
    try { nextEl.setSelectionRange(pos, pos); } catch {}
  }
}

async function copyToolCmd(cmd) {
  try {
    await navigator.clipboard.writeText(cmd);
    showToast(`已复制命令：${cmd}`);
  } catch {
    prompt('请复制命令：', cmd);
  }
}

function renderToolsLibraryView() {
  const container = document.getElementById('tools-library-view');
  const allTools = state.tools || [];

  const countLocal = allTools.filter((t) => t.installType === 'portable-local').length;
  const countLinked = allTools.filter((t) => t.installType === 'portable-linked').length;
  const countCli = allTools.filter((t) => t.installType === 'cli-mcp' || t.installType === 'builtin').length;
  const countInstalled = allTools.filter((t) => t.installType === 'installed').length;

  const kw = (wtState.toolKeyword || '').trim().toLowerCase();
  const filtered = allTools.filter((t) => {
    if (wtState.toolGroup !== 'ALL' && (t.group || 'system') !== wtState.toolGroup) return false;
    if (wtState.toolInstallType !== 'ALL' && (t.installType || 'portable-local') !== wtState.toolInstallType) return false;
    if (kw) {
      const hay = [
        t.id, t.name, t.description, t.relPath, t.externalPath, t.launchCmd,
        ...(t.tags || []), ...(t.categories || []), ...(t.dependencies || []), ...(t.usedBy || [])
      ].join(' ').toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });

  const installTabs = [
    { id: 'ALL', label: `全部形态 (${allTools.length})` },
    { id: 'portable-local', label: `📦 便携已迁入 (${countLocal})` },
    { id: 'portable-linked', label: `🔗 便携原地 (${countLinked})` },
    { id: 'cli-mcp', label: `⚡ CLI / MCP (${allTools.filter((t) => t.installType === 'cli-mcp').length})` },
    { id: 'builtin', label: `🧩 内置 (${allTools.filter((t) => t.installType === 'builtin').length})` },
    { id: 'installed', label: `🖥️ 已安装软件 (${countInstalled})` }
  ];

  container.innerHTML = `
    <div class="hero-banner" style="padding:20px 24px;">
      <div class="hero-left">
        <h2>🛠️ 工具中心 · D 盘软件与共享工具库 <span style="font-family:var(--font-mono);font-size:13px;opacity:0.75;">(10_工具目录)</span></h2>
        <div class="hero-meta">
          <span>统一纳管 D 盘便携工具、CLI/MCP 服务与已安装软件索引 · 含依赖关系与一键目录直达</span>
        </div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;z-index:1;">
        <button class="btn btn-sm" onclick="openToolsRootFolder()">📁 打开 10_工具目录</button>
        <button class="btn btn-sm btn-primary" onclick="openCreateToolModal()">＋ 登记新工具</button>
      </div>
    </div>

    <div class="wt-kpi-grid" style="margin-bottom:14px;">
      <div class="wt-kpi-card" style="cursor:pointer;" onclick="wtState.toolInstallType='ALL';wtState.toolGroup='ALL';wtState.toolKeyword='';renderToolsLibraryView();">
        <div class="wt-kpi-lbl">工具中心总计</div>
        <div class="wt-kpi-val">${allTools.length} <span style="font-size:13px;font-weight:500;">项</span></div>
        <div class="wt-kpi-sub">覆盖 8 大软件分类</div>
      </div>
      <div class="wt-kpi-card" style="cursor:pointer;" onclick="wtState.toolInstallType='portable-local';renderToolsLibraryView();">
        <div class="wt-kpi-lbl">📦 便携已迁入</div>
        <div class="wt-kpi-val" style="color:var(--pine);">${countLocal} <span style="font-size:13px;font-weight:500;">项</span></div>
        <div class="wt-kpi-sub">实体文件位于 10_工具目录/</div>
      </div>
      <div class="wt-kpi-card" style="cursor:pointer;" onclick="wtState.toolInstallType='portable-linked';renderToolsLibraryView();">
        <div class="wt-kpi-lbl">🔗 便携(原地) + ⚡ CLI/MCP</div>
        <div class="wt-kpi-val" style="color:var(--cobalt);">${countLinked + countCli} <span style="font-size:13px;font-weight:500;">项</span></div>
        <div class="wt-kpi-sub">含 PATH / 运行中 / 大体积 AI 包</div>
      </div>
      <div class="wt-kpi-card" style="cursor:pointer;" onclick="wtState.toolInstallType='installed';renderToolsLibraryView();">
        <div class="wt-kpi-lbl">🖥️ D 盘已安装软件</div>
        <div class="wt-kpi-val" style="color:var(--ink-2);">${countInstalled} <span style="font-size:13px;font-weight:500;">项</span></div>
        <div class="wt-kpi-sub">索引自 D:\\ProgramFiles 等目录</div>
      </div>
    </div>

    <div class="panel-card" style="margin-bottom:16px;padding:14px 16px;">
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;justify-content:space-between;margin-bottom:10px;">
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${TOOL_GROUPS.map((g) => {
            const cnt = g.id === 'ALL' ? allTools.length : allTools.filter((t) => (t.group || 'system') === g.id).length;
            return `<button class="pill ${wtState.toolGroup === g.id ? 'active' : ''}" onclick="wtState.toolGroup='${g.id}';renderToolsLibraryView();">${g.icon} ${g.label} (${cnt})</button>`;
          }).join('')}
        </div>
        <div style="display:flex;gap:6px;align-items:center;">
          <input type="text" id="wt-tool-search" class="input" style="width:220px;padding:5px 10px;font-size:12.5px;" placeholder="搜索名称、标签、依赖 (如 ffmpeg)..."
            value="${escapeHtml(wtState.toolKeyword || '')}"
            oninput="onToolSearchInput(this)" />
          ${(wtState.toolKeyword || wtState.toolGroup !== 'ALL' || wtState.toolInstallType !== 'ALL')
            ? `<button class="btn btn-xs" onclick="wtState.toolGroup='ALL';wtState.toolInstallType='ALL';wtState.toolKeyword='';renderToolsLibraryView();">重置</button>`
            : ''}
        </div>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;border-top:1px dashed var(--border);padding-top:10px;">
        ${installTabs.map((it) => `
          <button class="btn btn-xs ${wtState.toolInstallType === it.id ? 'btn-primary' : ''}" onclick="wtState.toolInstallType='${it.id}';renderToolsLibraryView();">${it.label}</button>
        `).join('')}
        <span style="margin-left:auto;font-size:12px;color:var(--ink-3);align-self:center;">当前显示 ${filtered.length} / ${allTools.length} 项</span>
      </div>
    </div>

    <div class="wt-tool-grid">
      ${filtered.length ? filtered.map((t) => {
        const badge = INSTALL_TYPE_META[t.installType] || { label: t.type || 'tool', bg: '#f1f5f9', color: '#475569', border: '#cbd5e1' };
        const pathLabel = (t.installType === 'portable-local' || t.installType === 'builtin')
          ? t.relPath
          : (t.externalPath || t.relPath);
        return `
        <div class="wt-tool-card">
          <div class="wt-tool-head">
            <div style="display:flex;align-items:center;gap:10px;min-width:0;">
              <div class="wt-tool-icon">${t.icon || '🛠️'}</div>
              <div style="min-width:0;">
                <div style="font-weight:700;font-size:14.5px;word-break:break-word;">${escapeHtml(t.name)}</div>
                <div style="font-family:var(--font-mono);font-size:11px;color:var(--ink-3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escapeHtml(pathLabel)}">${escapeHtml(pathLabel)} · v${escapeHtml(t.version || '1.0.0')}</div>
              </div>
            </div>
            <span style="flex-shrink:0;font-size:11px;padding:2px 8px;border-radius:999px;background:${badge.bg};color:${badge.color};border:1px solid ${badge.border};font-weight:600;">${badge.label}</span>
          </div>
          <p style="font-size:12.8px;color:var(--ink-2);margin:10px 0 8px;">${escapeHtml(t.description || '暂无说明')}</p>
          ${((t.dependencies || []).length || (t.usedBy || []).length || t.launchCmd) ? `
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;align-items:center;">
              ${(t.dependencies || []).map((dep) => `<span class="mini-tag" style="background:#fef2f2;color:#b91c1c;border:1px solid #fecaca;cursor:pointer;" onclick="jumpToToolId('${escapeHtml(dep)}')">🔗 依赖: ${escapeHtml(dep)}</span>`).join('')}
              ${(t.usedBy || []).map((u) => `<span class="mini-tag" style="background:#ecfdf5;color:#15803d;border:1px solid #bbf7d0;cursor:pointer;" onclick="jumpToToolId('${escapeHtml(u)}')">🧩 支撑: ${escapeHtml(u)}</span>`).join('')}
              ${t.launchCmd ? `<span class="mini-tag" style="font-family:var(--font-mono);background:var(--surface-warm);cursor:pointer;" title="点击复制命令" onclick="copyToolCmd('${escapeHtml(t.launchCmd)}')">$ ${escapeHtml(t.launchCmd)}</span>` : ''}
            </div>
          ` : ''}
          ${(t.capabilities || []).length ? `
            <ul class="wt-cap-list">
              ${t.capabilities.slice(0, 3).map((c) => `<li>${escapeHtml(c)}</li>`).join('')}
            </ul>
          ` : ''}
          <div style="display:flex;gap:5px;flex-wrap:wrap;margin:8px 0 10px;">
            ${(t.categories || []).map((c) => `<span class="mini-tag" style="background:var(--ochre-soft);color:var(--ochre);cursor:pointer;" onclick="selectCategory('${escapeHtml(c)}')">关联：${escapeHtml(c)}</span>`).join('')}
            ${(t.tags || []).slice(0, 4).map((tag) => `<span class="mini-tag">#${escapeHtml(tag)}</span>`).join('')}
          </div>
          <div class="wt-tool-actions">
            ${t.mcpConfig ? `<button class="btn btn-sm btn-cobalt" onclick="copyToolMcp('${escapeHtml(t.id)}')">📋 复制 MCP</button>` : ''}
            <button class="btn btn-sm" onclick="viewToolReadme('${escapeHtml(t.id)}','${escapeHtml(t.name)}')">📖 使用说明</button>
            <button class="btn btn-sm" onclick="openToolDir('${escapeHtml(t.id)}')">📁 打开目录</button>
          </div>
        </div>
      `;
      }).join('') : '<div style="text-align:center;padding:48px;color:var(--ink-3);grid-column:1/-1;">没有匹配的工具，试试切换分类或清空搜索词。</div>'}
    </div>
  `;
}

async function copyToolMcp(toolId) {
  const tool = (state.tools || []).find((t) => t.id === toolId);
  if (!tool || !tool.mcpConfig) return showToast('该工具未配置 MCP Server');
  const txt = JSON.stringify(tool.mcpConfig, null, 2);
  try {
    await navigator.clipboard.writeText(txt);
    showToast(`已复制 ${tool.name} 的 MCP 配置 JSON！`);
  } catch {
    prompt('请复制以下 MCP 配置：', txt);
  }
}

async function viewToolReadme(toolId, toolName) {
  try {
    const res = await api(`/api/tools/${encodeURIComponent(toolId)}/readme`);
    document.getElementById('tool-readme-title').textContent = `📖 ${toolName} · 使用说明`;
    const el = document.getElementById('tool-readme-content');
    const md = res.content || '（暂无说明）';
    if (typeof renderMarkdown === 'function') {
      el.innerHTML = renderMarkdown(md);
    } else {
      el.textContent = md;
    }
    document.getElementById('tool-readme-modal').classList.add('open');
  } catch (err) {
    showToast('读取说明失败：' + err.message);
  }
}

async function openToolDir(toolId) {
  await api(`/api/tools/${encodeURIComponent(toolId)}/open`, { method: 'POST' });
  showToast('已打开工具目录');
}

async function openToolsRootFolder() {
  await api('/api/open-tools', { method: 'POST' });
  showToast('已打开 10_工具目录');
}

function openCreateToolModal() {
  document.getElementById('t-name').value = '';
  document.getElementById('t-id').value = '';
  document.getElementById('t-icon').value = '🛠️';
  document.getElementById('t-type').value = 'script';
  document.getElementById('t-desc').value = '';
  document.getElementById('t-tags').value = '';
  document.getElementById('t-cats').innerHTML = (state.categories || []).map((c) =>
    `<label style="display:inline-flex;align-items:center;gap:4px;font-size:12px;margin-right:10px;cursor:pointer;">
      <input type="checkbox" value="${escapeHtml(c.dir)}" /> ${c.icon} ${c.name}
    </label>`
  ).join('');
  document.getElementById('tool-create-modal').classList.add('open');
}

async function submitCreateTool() {
  const name = document.getElementById('t-name').value.trim();
  if (!name) return alert('请填写工具名称');
  const categories = Array.from(document.querySelectorAll('#t-cats input:checked')).map((el) => el.value);
  try {
    await api('/api/tools', {
      method: 'POST',
      body: JSON.stringify({
        name,
        id: document.getElementById('t-id').value.trim(),
        icon: document.getElementById('t-icon').value.trim() || '🛠️',
        type: document.getElementById('t-type').value,
        description: document.getElementById('t-desc').value.trim(),
        tags: document.getElementById('t-tags').value.split(/[,，]/).map((s) => s.trim()).filter(Boolean),
        categories
      })
    });
    document.getElementById('tool-create-modal').classList.remove('open');
    showToast(`已登记共享工具：${name}`);
    await loadAll();
  } catch (err) {
    alert(err.message);
  }
}

/* ==================== 2. GLOBAL WEALTH BILL ANALYTICS HUB ==================== */

async function renderWealthHubView() {
  const container = document.getElementById('wealth-hub-view');
  if (!container) return;

  try {
    const ov = await api('/api/wealth/overview');
    wtState.overview = ov.overview;
    wtState.categoriesList = ov.categories || [];
    wtState.ruleCount = ov.ruleCount || 0;
    wtState.archivedBillsCount = ov.archivedBillsCount || 0;
  } catch (err) {
    container.innerHTML = `<div class="panel-card" style="color:var(--danger);">加载财富账本失败：${escapeHtml(err.message)}</div>`;
    return;
  }

  const ov = wtState.overview;
  if (!wtState.year && ov.availableYears?.length) {
    wtState.year = String(ov.availableYears[0]);
  }
  if (!wtState.month && ov.availableMonths?.length) {
    wtState.month = ov.availableMonths[0];
  }
  if (ov.totalCount === 0 && wtState.wealthTab === 'yearly') {
    wtState.wealthTab = 'import';
  }

  const modeBar = `
    <div class="wt-mode-bar">
      <div style="display:flex;gap:8px;align-items:center;">
        <button class="btn btn-sm ${wtState.wealthMode === 'analytics' ? 'btn-primary' : ''}" onclick="setWealthMode('analytics')">📊 全局账单分析中心</button>
        <button class="btn btn-sm ${wtState.wealthMode === 'tasks' ? 'btn-primary' : ''}" onclick="setWealthMode('tasks')">📋 复盘与储蓄目标任务 (${state.tasks.filter((t) => t.category === '08_财富记录').length})</button>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        ${ov.unclassifiedCount > 0 ? `<button class="btn btn-sm btn-ochre" id="btn-ai-classify" onclick="runWealthAiClassify()">🤖 AI 一键归类 (${ov.unclassifiedCount} 笔待归类)</button>` : ''}
        <button class="btn btn-sm" onclick="openWealthLedgerFolder()">📁 打开 _ledger 目录</button>
      </div>
    </div>
  `;

  if (wtState.wealthMode === 'tasks') {
    disposeWealthCharts();
    container.innerHTML = modeBar;
    return;
  }

  const tabs = [
    { id: 'yearly', label: '📊 年度总览' },
    { id: 'monthly', label: '📅 月度分析' },
    { id: 'category', label: '🏷️ 分类分析' },
    { id: 'time', label: '⏰ 时间分析' },
    { id: 'insights', label: '💡 消费洞察' },
    { id: 'transactions', label: `📋 交易明细 (${ov.totalCount})` },
    { id: 'import', label: '📥 导入与记账' }
  ];

  const yearOpts = (ov.availableYears || []).map((y) =>
    `<option value="${y}" ${String(wtState.year) === String(y) ? 'selected' : ''}>${y} 年</option>`
  ).join('') || `<option value="${new Date().getFullYear()}">${new Date().getFullYear()} 年</option>`;

  const sourceOpts = ['ALL', ...(ov.availableSources || [])].map((s) =>
    `<option value="${escapeHtml(s)}" ${wtState.source === s ? 'selected' : ''}>${s === 'ALL' ? '全部平台' : escapeHtml(s)}</option>`
  ).join('');

  container.innerHTML = `
    ${modeBar}
    <div class="wt-kpi-grid">
      <div class="wt-kpi-card">
        <div class="wt-kpi-lbl">全局累计支出</div>
        <div class="wt-kpi-val" style="color:var(--danger);">${fmtMoney(ov.totalExpense)}</div>
        <div class="wt-kpi-sub">共 ${ov.totalCount} 笔流水 · ${wtState.archivedBillsCount} 份归档原账单</div>
      </div>
      <div class="wt-kpi-card">
        <div class="wt-kpi-lbl">全局累计收入</div>
        <div class="wt-kpi-val" style="color:var(--pine);">${fmtMoney(ov.totalIncome)}</div>
        <div class="wt-kpi-sub">${ov.dateRange ? `${ov.dateRange.start} ~ ${ov.dateRange.end}` : '尚未导入账单'}</div>
      </div>
      <div class="wt-kpi-card">
        <div class="wt-kpi-lbl">累计净结余</div>
        <div class="wt-kpi-val" style="color:${ov.balance >= 0 ? 'var(--pine)' : 'var(--danger)'};">${fmtMoney(ov.balance)}</div>
        <div class="wt-kpi-sub">储蓄率 ${ov.totalIncome > 0 ? (((ov.totalIncome - ov.totalExpense) / ov.totalIncome) * 100).toFixed(1) : '0.0'}%</div>
      </div>
      <div class="wt-kpi-card">
        <div class="wt-kpi-lbl">分类记忆库</div>
        <div class="wt-kpi-val" style="color:var(--cobalt);">${wtState.ruleCount} <span style="font-size:13px;font-weight:500;">条规则</span></div>
        <div class="wt-kpi-sub">待归类 ${ov.unclassifiedCount} 笔 · 改分类自动学习</div>
      </div>
    </div>

    <div class="wt-tabs-bar">
      <div class="wt-tabs">
        ${tabs.map((t) => `<button class="ws-tab ${wtState.wealthTab === t.id ? 'active' : ''}" onclick="switchWealthTab('${t.id}')">${t.label}</button>`).join('')}
      </div>
      <div style="display:flex;gap:8px;align-items:center;">
        <select class="select" style="padding:5px 10px;font-size:12.5px;" onchange="wtState.year=this.value;renderWealthTabContent();">${yearOpts}</select>
        <select class="select" style="padding:5px 10px;font-size:12.5px;" onchange="wtState.source=this.value;renderWealthTabContent();">${sourceOpts}</select>
      </div>
    </div>

    <div id="wealth-tab-stage" class="wt-stage"></div>
  `;

  await renderWealthTabContent();
}

function setWealthMode(mode) {
  wtState.wealthMode = mode;
  renderDashboard();
}

function switchWealthTab(tab) {
  wtState.wealthTab = tab;
  renderWealthHubView();
}

async function openWealthLedgerFolder() {
  await api('/api/wealth/open-ledger', { method: 'POST' });
  showToast('已打开 08_财富记录/_ledger');
}

async function runWealthAiClassify() {
  const btn = document.getElementById('btn-ai-classify');
  if (btn) { btn.disabled = true; btn.textContent = '🤖 AI 归类中...'; }
  try {
    const res = await api('/api/wealth/ai-classify', { method: 'POST', body: JSON.stringify({ limit: 40 }) });
    showToast(`AI 归类完成：学习 ${res.classifiedKeys} 条商户规则，更新 ${res.updatedTransactions} 笔交易！`);
    await renderWealthHubView();
  } catch (err) {
    alert(err.message);
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function renderWealthTabContent() {
  disposeWealthCharts();
  const stage = document.getElementById('wealth-tab-stage');
  if (!stage) return;

  if (wtState.wealthTab === 'import') return renderWealthImportTab(stage);
  if (wtState.wealthTab === 'yearly') return renderWealthYearlyTab(stage);
  if (wtState.wealthTab === 'monthly') return renderWealthMonthlyTab(stage);
  if (wtState.wealthTab === 'category') return renderWealthCategoryTab(stage);
  if (wtState.wealthTab === 'time') return renderWealthTimeTab(stage);
  if (wtState.wealthTab === 'insights') return renderWealthInsightsTab(stage);
  if (wtState.wealthTab === 'transactions') return renderWealthTransactionsTab(stage);
}

/* --- TAB 1: IMPORT & MANUAL ENTRY --- */
async function renderWealthImportTab(stage) {
  const { bills } = await api('/api/wealth/bills');
  const today = new Date().toISOString().slice(0, 10);
  const catOptions = (wtState.categoriesList || []).map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');

  stage.innerHTML = `
    <div class="wt-grid-2">
      <div class="panel-card">
        <div class="panel-title"><span>📤 批量导入账单文件（自动去重 + 归档原文件）</span></div>
        <div class="wt-dropzone" id="wt-bill-dropzone"
          ondragover="event.preventDefault();this.classList.add('dragover')"
          ondragleave="this.classList.remove('dragover')"
          ondrop="handleWealthDrop(event)"
          onclick="document.getElementById('wt-bill-file-input').click()">
          <div style="font-size:32px;margin-bottom:6px;">🧾</div>
          <div style="font-weight:600;margin-bottom:4px;">拖拽或点击选择账单文件（支持多选）</div>
          <div style="font-size:12px;color:var(--ink-3);">支持：支付宝 CSV（GBK/UTF-8）、微信 CSV / XLSX、银行流水 CSV / XLSX / XLS / PDF</div>
          <input type="file" id="wt-bill-file-input" multiple accept=".csv,.xlsx,.xls,.pdf,.txt" style="display:none;" onchange="handleWealthFiles(this.files)" />
        </div>
        <div id="wt-import-log" style="margin-top:10px;font-size:12.5px;"></div>
      </div>

      <div class="panel-card">
        <div class="panel-title"><span>✍️ 手工快速记一笔</span></div>
        <div class="two-col">
          <div class="field"><div class="field-label">日期</div><input type="date" class="input" id="wm-date" value="${today}" /></div>
          <div class="field"><div class="field-label">收/支</div><select class="select" id="wm-dir"><option value="expense">支出</option><option value="income">收入</option><option value="neutral">不计收支</option></select></div>
        </div>
        <div class="two-col">
          <div class="field"><div class="field-label">分类</div><select class="select" id="wm-cat">${catOptions}</select></div>
          <div class="field"><div class="field-label">金额（元）</div><input type="number" step="0.01" class="input" id="wm-amount" placeholder="0.00" /></div>
        </div>
        <div class="two-col">
          <div class="field"><div class="field-label">商户 / 交易对方</div><input type="text" class="input" id="wm-payee" placeholder="如：瑞幸咖啡" /></div>
          <div class="field"><div class="field-label">支付方式</div><input type="text" class="input" id="wm-pay" value="现金/手工" /></div>
        </div>
        <div class="field"><div class="field-label">商品说明 / 备注</div><input type="text" class="input" id="wm-note" placeholder="补充备注..." /></div>
        <button class="btn btn-primary" style="width:100%;justify-content:center;" onclick="submitManualWealthTx()">＋ 记入全局账本</button>
      </div>
    </div>

    <div class="panel-card" style="margin-top:14px;">
      <div class="panel-title"><span>🗂️ 已归档原始账单（08_财富记录/_ledger/raw_bills/）</span><span>${bills.length} 份</span></div>
      ${bills.length ? `
        <div class="table-wrap">
          <table>
            <thead><tr><th>归档月份</th><th>文件名</th><th>大小</th><th>导入时间</th></tr></thead>
            <tbody>
              ${bills.map((b) => `
                <tr>
                  <td style="font-family:var(--font-mono);">${escapeHtml(b.month)}</td>
                  <td style="font-family:var(--font-mono);font-size:12px;">${escapeHtml(b.name)}</td>
                  <td>${(b.size / 1024).toFixed(1)} KB</td>
                  <td style="font-size:12px;color:var(--ink-3);">${escapeHtml(b.updatedAt.slice(0, 19).replace('T', ' '))}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : '<div style="text-align:center;padding:24px;color:var(--ink-3);font-size:12.5px;">暂无归档账单，拖入支付宝/微信/银行账单即可开始。</div>'}
    </div>
  `;
}

async function handleWealthDrop(event) {
  event.preventDefault();
  event.currentTarget.classList.remove('dragover');
  await handleWealthFiles(event.dataTransfer.files);
}

async function handleWealthFiles(fileList) {
  if (!fileList || !fileList.length) return;
  const logEl = document.getElementById('wt-import-log');
  if (logEl) logEl.innerHTML = '<div style="color:var(--cobalt);">⏳ 正在解析并去重导入...</div>';

  const logs = [];
  for (const file of fileList) {
    try {
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const res = await api('/api/wealth/import', {
        method: 'POST',
        body: JSON.stringify({ filename: file.name, base64 })
      });
      logs.push(`<div style="color:var(--pine);margin-bottom:4px;">✅ <strong>${escapeHtml(file.name)}</strong>（${escapeHtml(res.source)}）：新增 <strong>${res.imported}</strong> 笔，跳过重复 ${res.duplicates} 笔${res.warnings?.length ? ` · ⚠️ ${escapeHtml(res.warnings.join(' '))}` : ''}</div>`);
    } catch (err) {
      logs.push(`<div style="color:var(--danger);margin-bottom:4px;">❌ <strong>${escapeHtml(file.name)}</strong>：${escapeHtml(err.message)}</div>`);
    }
  }
  if (logEl) logEl.innerHTML = logs.join('');
  showToast(`已处理 ${fileList.length} 个账单文件`);
  await renderWealthHubView();
}

async function submitManualWealthTx() {
  const amount = Number(document.getElementById('wm-amount').value);
  if (!amount || amount <= 0) return alert('请输入大于 0 的金额');
  try {
    await api('/api/wealth/transactions', {
      method: 'POST',
      body: JSON.stringify({
        date: document.getElementById('wm-date').value,
        direction: document.getElementById('wm-dir').value,
        category: document.getElementById('wm-cat').value,
        amount,
        counterparty: document.getElementById('wm-payee').value.trim() || '手工记账',
        paymentMethod: document.getElementById('wm-pay').value.trim() || '现金/手工',
        note: document.getElementById('wm-note').value.trim()
      })
    });
    showToast('已记入全局账本');
    await renderWealthHubView();
  } catch (err) {
    alert(err.message);
  }
}

/* --- TAB 2: YEARLY OVERVIEW --- */
async function renderWealthYearlyTab(stage) {
  const data = await api(`/api/wealth/yearly?year=${encodeURIComponent(wtState.year)}&source=${encodeURIComponent(wtState.source)}`);
  const s = data.stats;
  const cmp = s.comparisons;

  stage.innerHTML = `
    <div class="wt-kpi-grid">
      <div class="wt-kpi-card"><div class="wt-kpi-lbl">${data.year} 年度支出</div><div class="wt-kpi-val" style="color:var(--danger);">${fmtMoney(s.totalExpense)}</div><div>${fmtDelta(cmp?.expenseRate)} · ${s.expenseCount} 笔</div></div>
      <div class="wt-kpi-card"><div class="wt-kpi-lbl">${data.year} 年度收入</div><div class="wt-kpi-val" style="color:var(--pine);">${fmtMoney(s.totalIncome)}</div><div>${fmtDelta(cmp?.incomeRate)} · ${s.incomeCount} 笔</div></div>
      <div class="wt-kpi-card"><div class="wt-kpi-lbl">年度结余</div><div class="wt-kpi-val">${fmtMoney(s.balance)}</div><div>${fmtDelta(cmp?.balanceRate)} · 储蓄率 ${s.savingsRate}%</div></div>
      <div class="wt-kpi-card"><div class="wt-kpi-lbl">活跃消费日 / 日均</div><div class="wt-kpi-val">${s.activeDays} <span style="font-size:13px;">天</span></div><div class="wt-kpi-sub">日均支出 ${fmtMoney(s.avgDailyExpense)} · 笔均 ${fmtMoney(s.avgTransaction)}</div></div>
    </div>

    ${data.story.topCategory ? `
      <div class="conclusions-strip" style="margin-bottom:14px;">
        <strong>📖 ${data.year} 年度账单故事：</strong>
        最主要开支在 <strong>${escapeHtml(data.story.topCategory.name)}</strong>（${fmtMoney(data.story.topCategory.amount)}，占 ${data.story.topCategory.ratio}%）；
        ${data.story.peakMonth ? `消费最高月份为 <strong>${data.story.peakMonth.month}</strong>（${fmtMoney(data.story.peakMonth.amount)}）；` : ''}
        ${data.story.largestExpense ? `单笔最大支出为 ${data.story.largestExpense.date} 在 <strong>${escapeHtml(data.story.largestExpense.counterparty)}</strong> 消费 ${fmtMoney(data.story.largestExpense.amount)}。` : ''}
      </div>
    ` : ''}

    <div class="wt-grid-2">
      <div class="panel-card"><div class="panel-title"><span>📈 12 个月收支与结余趋势</span></div><div id="chart-yearly-trend" style="height:320px;"></div></div>
      <div class="panel-card"><div class="panel-title"><span>🍩 年度支出分类占比</span></div><div id="chart-yearly-pie" style="height:320px;"></div></div>
    </div>
  `;

  mountChart('chart-yearly-trend', {
    tooltip: { trigger: 'axis' },
    legend: { data: ['支出', '收入', '结余'], bottom: 0 },
    grid: { top: 24, left: 56, right: 20, bottom: 38 },
    xAxis: { type: 'category', data: data.trends.months.map((m) => m.slice(5) + '月') },
    yAxis: { type: 'value' },
    series: [
      { name: '支出', type: 'bar', data: data.trends.expenses, itemStyle: { color: '#c84b31', borderRadius: [4, 4, 0, 0] } },
      { name: '收入', type: 'bar', data: data.trends.incomes, itemStyle: { color: '#1e6b52', borderRadius: [4, 4, 0, 0] } },
      { name: '结余', type: 'line', smooth: true, data: data.trends.balances, itemStyle: { color: '#255c99' } }
    ]
  });

  mountChart('chart-yearly-pie', {
    tooltip: { trigger: 'item', formatter: '{b}: ¥{c} ({d}%)' },
    series: [{
      type: 'pie',
      radius: ['42%', '72%'],
      itemStyle: { borderRadius: 6, borderColor: '#fff', borderWidth: 2 },
      data: data.categories.expense.slice(0, 10).map((c) => ({ name: c.name, value: c.amount }))
    }]
  });
}

/* --- TAB 3: MONTHLY ANALYSIS --- */
async function renderWealthMonthlyTab(stage) {
  const [y, m] = (wtState.month || `${wtState.year || new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`).split('-');
  const data = await api(`/api/wealth/monthly?year=${y}&month=${Number(m)}&source=${encodeURIComponent(wtState.source)}`);
  const monthOpts = (data.availableMonths || [data.monthStr]).map((ms) =>
    `<option value="${ms}" ${ms === data.monthStr ? 'selected' : ''}>${ms}</option>`
  ).join('');

  stage.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;">
      <div style="display:flex;align-items:center;gap:8px;">
        <span style="font-weight:600;">选择月份：</span>
        <select class="select" onchange="wtState.month=this.value;renderWealthTabContent();">${monthOpts}</select>
      </div>
      <span style="font-size:12px;color:var(--ink-3);">日均支出 ${fmtMoney(data.stats.avgDailyExpense)}</span>
    </div>

    <div class="wt-kpi-grid" style="grid-template-columns:repeat(3,1fr);">
      <div class="wt-kpi-card"><div class="wt-kpi-lbl">${data.monthStr} 支出</div><div class="wt-kpi-val" style="color:var(--danger);">${fmtMoney(data.stats.totalExpense)}</div><div>环比 ${fmtDelta(data.stats.comparisons?.expenseRate)} · ${data.stats.expenseCount} 笔</div></div>
      <div class="wt-kpi-card"><div class="wt-kpi-lbl">${data.monthStr} 收入</div><div class="wt-kpi-val" style="color:var(--pine);">${fmtMoney(data.stats.totalIncome)}</div><div>环比 ${fmtDelta(data.stats.comparisons?.incomeRate)} · ${data.stats.incomeCount} 笔</div></div>
      <div class="wt-kpi-card"><div class="wt-kpi-lbl">当月结余</div><div class="wt-kpi-val">${fmtMoney(data.stats.balance)}</div><div class="wt-kpi-sub">共 ${data.stats.expenseCount + data.stats.incomeCount} 笔交易</div></div>
    </div>

    <div class="wt-grid-2">
      <div class="panel-card"><div class="panel-title"><span>🗓️ 月度消费日历热力图</span></div><div id="chart-monthly-cal" style="height:280px;"></div></div>
      <div class="panel-card"><div class="panel-title"><span>📊 每日收支柱状图</span></div><div id="chart-monthly-bar" style="height:280px;"></div></div>
    </div>

    <div class="wt-grid-2" style="margin-top:14px;">
      <div class="panel-card">
        <div class="panel-title"><span>🏷️ 当月分类排行</span></div>
        <div class="table-wrap"><table><thead><tr><th>分类</th><th>笔数</th><th>金额</th><th>占比</th></tr></thead><tbody>
          ${data.categories.map((c) => `<tr><td>${escapeHtml(c.name)}</td><td>${c.count}</td><td style="font-family:var(--font-mono);font-weight:600;">${fmtMoney(c.amount)}</td><td>${c.ratio}%</td></tr>`).join('') || '<tr><td colspan="4" style="text-align:center;color:var(--ink-3);">暂无数据</td></tr>'}
        </tbody></table></div>
      </div>
      <div class="panel-card">
        <div class="panel-title"><span>🔥 当月 Top 10 大额支出</span></div>
        <div class="table-wrap"><table><thead><tr><th>日期</th><th>商户</th><th>分类</th><th>金额</th></tr></thead><tbody>
          ${data.topExpenses.map((t) => `<tr><td style="font-family:var(--font-mono);font-size:12px;">${t.date}</td><td>${escapeHtml(t.counterparty)}</td><td>${escapeHtml(t.category)}</td><td style="font-family:var(--font-mono);color:var(--danger);font-weight:600;">${fmtMoney(t.amount)}</td></tr>`).join('') || '<tr><td colspan="4" style="text-align:center;color:var(--ink-3);">暂无数据</td></tr>'}
        </tbody></table></div>
      </div>
    </div>
  `;

  const maxDay = Math.max(100, ...data.daily.expenses);
  mountChart('chart-monthly-cal', {
    tooltip: { formatter: (p) => `${p.value[0]}<br/>支出：${fmtMoney(p.value[1])}` },
    visualMap: { min: 0, max: maxDay, orient: 'horizontal', left: 'center', bottom: 4, inRange: { color: ['#faf8f4', '#f8d4c5', '#e48367', '#c84b31'] } },
    calendar: { top: 36, left: 30, right: 20, cellSize: ['auto', 34], range: data.monthStr, orient: 'vertical', dayLabel: { nameMap: 'cn' }, monthLabel: { show: false }, yearLabel: { show: false } },
    series: [{ type: 'heatmap', coordinateSystem: 'calendar', data: data.daily.calendar }]
  });

  mountChart('chart-monthly-bar', {
    tooltip: { trigger: 'axis' },
    grid: { top: 20, left: 50, right: 16, bottom: 28 },
    xAxis: { type: 'category', data: data.daily.dates.map((d) => d.slice(8) + '日') },
    yAxis: { type: 'value' },
    series: [
      { name: '支出', type: 'bar', data: data.daily.expenses, itemStyle: { color: '#c84b31' } },
      { name: '收入', type: 'bar', data: data.daily.incomes, itemStyle: { color: '#1e6b52' } }
    ]
  });
}

/* --- TAB 4: CATEGORY ANALYSIS --- */
async function renderWealthCategoryTab(stage) {
  const qs = new URLSearchParams({ range: wtState.catRange, year: wtState.year || '', source: wtState.source });
  if (wtState.selectedCatDetail) qs.set('category', wtState.selectedCatDetail);
  const data = await api(`/api/wealth/categories?${qs.toString()}`);

  stage.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;flex-wrap:wrap;gap:8px;">
      <div style="display:flex;gap:6px;">
        <button class="pill ${wtState.catRange === 'year' ? 'active' : ''}" onclick="wtState.catRange='year';renderWealthTabContent();">本年</button>
        <button class="pill ${wtState.catRange === 'all' ? 'active' : ''}" onclick="wtState.catRange='all';renderWealthTabContent();">全部历史</button>
      </div>
      <div style="font-size:12.5px;color:var(--ink-2);">点击任意分类查看趋势与 Top 商户下钻</div>
    </div>

    <div class="wt-grid-2">
      <div class="panel-card"><div class="panel-title"><span>📊 分类支出排行</span><span>合计 ${fmtMoney(data.totalExpense)}</span></div><div id="chart-cat-rank" style="height:360px;"></div></div>
      <div class="panel-card">
        <div class="panel-title"><span>📋 分类明细统计（点击下钻）</span></div>
        <div class="table-wrap" style="max-height:360px;overflow-y:auto;">
          <table><thead><tr><th>分类</th><th>金额</th><th>占比</th><th>笔数</th><th>笔均</th></tr></thead><tbody>
            ${data.ranking.map((c) => `
              <tr class="clickable" style="${wtState.selectedCatDetail === c.name ? 'background:var(--accent-soft);' : ''}" onclick="wtState.selectedCatDetail='${escapeHtml(c.name)}';renderWealthTabContent();">
                <td style="font-weight:600;">${escapeHtml(c.name)}</td>
                <td style="font-family:var(--font-mono);color:var(--danger);">${fmtMoney(c.total)}</td>
                <td>${c.ratio}%</td>
                <td>${c.count}</td>
                <td style="font-family:var(--font-mono);">${fmtMoney(c.avg)}</td>
              </tr>
            `).join('') || '<tr><td colspan="5" style="text-align:center;color:var(--ink-3);">暂无数据</td></tr>'}
          </tbody></table>
        </div>
      </div>
    </div>

    ${data.detail ? `
      <div class="panel-card" style="margin-top:14px;">
        <div class="panel-title">
          <span>🔍 分类下钻：${escapeHtml(data.detail.category)}（${fmtMoney(data.detail.total)} · ${data.detail.count} 笔 · 占 ${data.detail.ratio}%）</span>
          <button class="btn btn-xs" onclick="wtState.selectedCatDetail='';renderWealthTabContent();">收起</button>
        </div>
        <div class="wt-grid-2">
          <div id="chart-cat-detail-trend" style="height:240px;"></div>
          <div class="table-wrap" style="max-height:240px;overflow-y:auto;">
            <table><thead><tr><th>Top 商户</th><th>笔数</th><th>总金额</th></tr></thead><tbody>
              ${data.detail.topMerchants.map((m) => `<tr><td>${escapeHtml(m.name)}</td><td>${m.count}</td><td style="font-family:var(--font-mono);font-weight:600;">${fmtMoney(m.total)}</td></tr>`).join('')}
            </tbody></table>
          </div>
        </div>
      </div>
    ` : ''}
  `;

  const topCats = data.ranking.slice(0, 12).reverse();
  const rankChart = mountChart('chart-cat-rank', {
    tooltip: { trigger: 'axis' },
    grid: { top: 12, left: 88, right: 24, bottom: 24 },
    xAxis: { type: 'value' },
    yAxis: { type: 'category', data: topCats.map((c) => c.name) },
    series: [{ type: 'bar', data: topCats.map((c) => c.total), itemStyle: { color: '#c84b31', borderRadius: [0, 4, 4, 0] } }]
  });
  if (rankChart) {
    rankChart.on('click', (p) => {
      wtState.selectedCatDetail = p.name;
      renderWealthTabContent();
    });
  }

  if (data.detail) {
    mountChart('chart-cat-detail-trend', {
      tooltip: { trigger: 'axis' },
      grid: { top: 20, left: 50, right: 16, bottom: 28 },
      xAxis: { type: 'category', data: data.detail.trend.labels },
      yAxis: { type: 'value' },
      series: [{ type: 'line', smooth: true, areaStyle: { opacity: 0.18 }, data: data.detail.trend.amounts, itemStyle: { color: '#255c99' } }]
    });
  }
}

/* --- TAB 5: TIME ANALYSIS --- */
async function renderWealthTimeTab(stage) {
  const data = await api(`/api/wealth/time?year=${encodeURIComponent(wtState.year)}&source=${encodeURIComponent(wtState.source)}`);
  const wv = data.weekendVsWorkday;

  stage.innerHTML = `
    <div class="wt-kpi-grid" style="grid-template-columns:repeat(2,1fr);">
      <div class="wt-kpi-card"><div class="wt-kpi-lbl">工作日消费（周一至周五）</div><div class="wt-kpi-val">${fmtMoney(wv.workdayAmount)}</div><div class="wt-kpi-sub">${wv.workdayCount} 笔 · 折合单日均 ${fmtMoney(wv.workdayAvgPerDay)}</div></div>
      <div class="wt-kpi-card"><div class="wt-kpi-lbl">周末消费（周六至周日）</div><div class="wt-kpi-val" style="color:var(--ochre);">${fmtMoney(wv.weekendAmount)}</div><div class="wt-kpi-sub">${wv.weekendCount} 笔 · 折合单日均 ${fmtMoney(wv.weekendAvgPerDay)}</div></div>
    </div>

    <div class="panel-card" style="margin-bottom:14px;">
      <div class="panel-title"><span>⏰ 24 小时消费时段分布（金额 & 笔数）</span></div>
      <div id="chart-time-hour" style="height:260px;"></div>
    </div>

    <div class="panel-card">
      <div class="panel-title"><span>🌡️ 星期 × 时段消费热力图</span></div>
      <div id="chart-time-heat" style="height:300px;"></div>
    </div>
  `;

  mountChart('chart-time-hour', {
    tooltip: { trigger: 'axis' },
    legend: { data: ['支出金额', '交易笔数'], top: 0 },
    grid: { top: 32, left: 54, right: 44, bottom: 26 },
    xAxis: { type: 'category', data: data.hourly.hours },
    yAxis: [{ type: 'value', name: '金额' }, { type: 'value', name: '笔数' }],
    series: [
      { name: '支出金额', type: 'bar', data: data.hourly.amounts, itemStyle: { color: '#c84b31' } },
      { name: '交易笔数', type: 'line', yAxisIndex: 1, smooth: true, data: data.hourly.counts, itemStyle: { color: '#255c99' } }
    ]
  });

  const maxHeat = Math.max(10, ...data.heatmap.map((h) => h[2]));
  mountChart('chart-time-heat', {
    tooltip: { formatter: (p) => `${data.weekday.labels[p.value[1]]} ${String(p.value[0]).padStart(2, '0')}:00<br/>支出：${fmtMoney(p.value[2])}` },
    grid: { top: 14, left: 56, right: 20, bottom: 48 },
    xAxis: { type: 'category', data: Array.from({ length: 24 }, (_, i) => `${i}h`) },
    yAxis: { type: 'category', data: data.weekday.labels },
    visualMap: { min: 0, max: maxHeat, calculable: true, orient: 'horizontal', left: 'center', bottom: 0, inRange: { color: ['#faf8f4', '#fde68a', '#f97316', '#c84b31'] } },
    series: [{ type: 'heatmap', data: data.heatmap }]
  });
}

/* --- TAB 6: CONSUMPTION INSIGHTS --- */
async function renderWealthInsightsTab(stage) {
  const d = await api(`/api/wealth/insights?year=${encodeURIComponent(wtState.year)}&source=${encodeURIComponent(wtState.source)}`);

  stage.innerHTML = `
    ${d.smartTags.length ? `
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
        ${d.smartTags.map((t) => `<div class="wt-tool-pill" style="background:var(--ochre-soft);border-color:#f3d79e;"><strong>🏷️ ${escapeHtml(t.tag)}</strong> <span style="color:var(--ink-2);font-size:12px;">${escapeHtml(t.desc)}</span></div>`).join('')}
      </div>
    ` : ''}

    <div class="wt-kpi-grid">
      <div class="wt-kpi-card"><div class="wt-kpi-lbl">🍽️ 恩格尔系数</div><div class="wt-kpi-val">${d.engelCoefficient.rate}%</div><div class="wt-kpi-sub">${escapeHtml(d.engelCoefficient.level)} · 餐饮 ${fmtMoney(d.engelCoefficient.foodExpense)}</div></div>
      <div class="wt-kpi-card"><div class="wt-kpi-lbl">☕ 拿铁因子（≤¥50 小额）</div><div class="wt-kpi-val" style="color:var(--ochre);">${fmtMoney(d.latteFactor.total)}</div><div class="wt-kpi-sub">${d.latteFactor.count} 笔 · 占总支出 ${d.latteFactor.ratio}%</div></div>
      <div class="wt-kpi-card"><div class="wt-kpi-lbl">🌙 深夜消费（22:00-04:00）</div><div class="wt-kpi-val" style="color:var(--cobalt);">${fmtMoney(d.nighttimeSpending.total)}</div><div class="wt-kpi-sub">${d.nighttimeSpending.count} 笔 · 占总支出 ${d.nighttimeSpending.ratio}%</div></div>
      <div class="wt-kpi-card"><div class="wt-kpi-lbl">🔄 疑似周期订阅</div><div class="wt-kpi-val" style="color:var(--pine);">${d.subscriptions.length} <span style="font-size:13px;">项</span></div><div class="wt-kpi-sub">跨 ≥3 个月稳定频次扣款</div></div>
    </div>

    <div class="wt-grid-2">
      <div class="panel-card">
        <div class="panel-title"><span>🏪 Top 15 商户消费与频次</span></div>
        <div class="table-wrap" style="max-height:320px;overflow-y:auto;">
          <table><thead><tr><th>商户</th><th>频次</th><th>活跃月</th><th>总金额</th><th>占比</th></tr></thead><tbody>
            ${d.topMerchants.map((m) => `<tr><td style="font-weight:600;">${escapeHtml(m.name)}</td><td>${m.count}</td><td>${m.activeMonths}月</td><td style="font-family:var(--font-mono);color:var(--danger);">${fmtMoney(m.total)}</td><td>${m.ratio}%</td></tr>`).join('') || '<tr><td colspan="5" style="text-align:center;color:var(--ink-3);">暂无数据</td></tr>'}
          </tbody></table>
        </div>
      </div>
      <div class="panel-card">
        <div class="panel-title"><span>💳 支付方式分布</span></div>
        <div id="chart-insights-pay" style="height:320px;"></div>
      </div>
    </div>

    <div class="wt-grid-2" style="margin-top:14px;">
      <div class="panel-card">
        <div class="panel-title"><span>🔄 周期性订阅 / 固定扣款检测</span></div>
        <div class="table-wrap" style="max-height:260px;overflow-y:auto;">
          <table><thead><tr><th>商户</th><th>出现月数</th><th>次数</th><th>均额</th><th>累计</th></tr></thead><tbody>
            ${d.subscriptions.map((s) => `<tr><td style="font-weight:600;">${escapeHtml(s.name)}</td><td>${s.months} 个月</td><td>${s.count}</td><td style="font-family:var(--font-mono);">${fmtMoney(s.avgAmount)}</td><td style="font-family:var(--font-mono);font-weight:600;">${fmtMoney(s.total)}</td></tr>`).join('') || '<tr><td colspan="5" style="text-align:center;color:var(--ink-3);padding:20px;">暂未检测到跨 3 个月的稳定周期扣款</td></tr>'}
          </tbody></table>
        </div>
      </div>
      <div class="panel-card">
        <div class="panel-title"><span>⚡ 大额 / 异常支出提醒（阈值 ${fmtMoney(d.largeTransactions.threshold)}）</span></div>
        <div class="table-wrap" style="max-height:260px;overflow-y:auto;">
          <table><thead><tr><th>日期</th><th>商户</th><th>分类</th><th>金额</th></tr></thead><tbody>
            ${d.largeTransactions.items.map((t) => `<tr><td style="font-family:var(--font-mono);font-size:12px;">${t.date}</td><td>${escapeHtml(t.counterparty)}</td><td>${escapeHtml(t.category)}</td><td style="font-family:var(--font-mono);color:var(--danger);font-weight:600;">${fmtMoney(t.amount)}</td></tr>`).join('') || '<tr><td colspan="4" style="text-align:center;color:var(--ink-3);">暂无数据</td></tr>'}
          </tbody></table>
        </div>
      </div>
    </div>
  `;

  mountChart('chart-insights-pay', {
    tooltip: { trigger: 'item', formatter: '{b}: ¥{c} ({d}%)' },
    series: [{
      type: 'pie',
      radius: ['42%', '72%'],
      data: d.paymentMethods.map((p) => ({ name: p.name, value: p.total }))
    }]
  });
}

/* --- TAB 7: TRANSACTIONS & INLINE RE-CLASSIFICATION --- */
async function renderWealthTransactionsTab(stage) {
  const f = wtState.txFilters;
  const qs = new URLSearchParams({
    year: wtState.year || '',
    source: wtState.source,
    direction: f.direction,
    category: f.category,
    keyword: f.keyword,
    unclassifiedOnly: f.unclassifiedOnly ? '1' : '',
    page: String(f.page),
    pageSize: '40'
  });
  const data = await api(`/api/wealth/transactions?${qs.toString()}`);
  const catFilterOpts = ['ALL', ...(wtState.categoriesList || [])].map((c) =>
    `<option value="${escapeHtml(c)}" ${f.category === c ? 'selected' : ''}>${c === 'ALL' ? '全部分类' : escapeHtml(c)}</option>`
  ).join('');
  const rowCatOpts = (cur) => {
    const list = wtState.categoriesList.includes(cur) ? wtState.categoriesList : [cur, ...wtState.categoriesList];
    return list.map((c) => `<option value="${escapeHtml(c)}" ${c === cur ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('');
  };

  stage.innerHTML = `
    <div class="filterbar" style="margin-bottom:12px;">
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <select class="select" onchange="wtState.txFilters.direction=this.value;wtState.txFilters.page=1;renderWealthTabContent();">
          <option value="ALL" ${f.direction === 'ALL' ? 'selected' : ''}>全部收支</option>
          <option value="expense" ${f.direction === 'expense' ? 'selected' : ''}>仅支出</option>
          <option value="income" ${f.direction === 'income' ? 'selected' : ''}>仅收入</option>
          <option value="neutral" ${f.direction === 'neutral' ? 'selected' : ''}>不计收支</option>
        </select>
        <select class="select" onchange="wtState.txFilters.category=this.value;wtState.txFilters.page=1;renderWealthTabContent();">${catFilterOpts}</select>
        <input type="text" class="input" style="width:200px;" placeholder="搜商户 / 商品 / 备注..." value="${escapeHtml(f.keyword)}"
          onkeydown="if(event.key==='Enter'){wtState.txFilters.keyword=this.value;wtState.txFilters.page=1;renderWealthTabContent();}" />
        <label style="display:inline-flex;align-items:center;gap:4px;font-size:12.5px;cursor:pointer;">
          <input type="checkbox" ${f.unclassifiedOnly ? 'checked' : ''} onchange="wtState.txFilters.unclassifiedOnly=this.checked;wtState.txFilters.page=1;renderWealthTabContent();" /> 仅看未归类
        </label>
      </div>
      <div style="display:flex;gap:8px;align-items:center;font-size:12px;">
        <span>筛选结果：<strong>${data.total}</strong> 笔 · 支 <strong style="color:var(--danger);">${fmtMoney(data.summary.totalExpense)}</strong> · 收 <strong style="color:var(--pine);">${fmtMoney(data.summary.totalIncome)}</strong></span>
        <a class="btn btn-sm" href="/api/wealth/export?${qs.toString()}" download="wealth_ledger_export.csv">📤 导出 CSV</a>
      </div>
    </div>

    <div class="table-wrap">
      <table>
        <thead>
          <tr><th>时间</th><th>平台</th><th>商户 / 交易对方</th><th>商品说明</th><th>分类（改后自动记住规则）</th><th>金额</th><th>操作</th></tr>
        </thead>
        <tbody>
          ${data.items.map((t) => `
            <tr>
              <td style="font-family:var(--font-mono);font-size:12px;white-space:nowrap;">${escapeHtml(t.timestamp.slice(0, 16))}</td>
              <td><span class="mini-tag">${escapeHtml(t.source)}</span></td>
              <td style="font-weight:600;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escapeHtml(t.counterparty)}">${escapeHtml(t.counterparty)}</td>
              <td style="font-size:12px;color:var(--ink-2);max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escapeHtml(t.description || t.note)}">${escapeHtml(t.description || t.note || '-')}</td>
              <td>
                <select class="select" style="padding:3px 7px;font-size:12px;" onchange="updateWealthTxCategory('${escapeHtml(t.id)}', this.value)">
                  ${rowCatOpts(t.category)}
                </select>
                ${t.classifiedBy === 'ai' ? '<span title="AI归类" style="font-size:10px;color:var(--cobalt);">AI</span>' : ''}
              </td>
              <td style="font-family:var(--font-mono);font-weight:600;white-space:nowrap;color:${t.direction === 'income' ? 'var(--pine)' : (t.direction === 'expense' ? 'var(--danger)' : 'var(--ink-3)')};">
                ${t.direction === 'income' ? '+' : (t.direction === 'expense' ? '-' : '')}${Number(t.amount).toFixed(2)}
                ${t.isRefund ? '<span class="mini-tag">退</span>' : ''}
              </td>
              <td><button class="btn btn-xs btn-ghost" onclick="deleteWealthTx('${escapeHtml(t.id)}')" title="删除">🗑️</button></td>
            </tr>
          `).join('') || '<tr><td colspan="7" style="text-align:center;padding:32px;color:var(--ink-3);">暂无符合条件的交易记录</td></tr>'}
        </tbody>
      </table>
    </div>

    <div style="display:flex;justify-content:center;align-items:center;gap:12px;margin-top:12px;">
      <button class="btn btn-sm" ${data.page <= 1 ? 'disabled' : ''} onclick="wtState.txFilters.page=${data.page - 1};renderWealthTabContent();">上一页</button>
      <span style="font-size:12.5px;font-family:var(--font-mono);">第 ${data.page} / ${data.totalPages} 页</span>
      <button class="btn btn-sm" ${data.page >= data.totalPages ? 'disabled' : ''} onclick="wtState.txFilters.page=${data.page + 1};renderWealthTabContent();">下一页</button>
    </div>
  `;
}

async function updateWealthTxCategory(id, newCategory) {
  try {
    const res = await api(`/api/wealth/transactions/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ category: newCategory, rememberRule: true, applyToSimilar: true })
    });
    const extra = res.updatedSimilarCount > 0 ? `，并自动同步归类了 ${res.updatedSimilarCount} 笔同类商户交易` : '';
    showToast(`已更新分类为「${newCategory}」并记住规则${extra}`);
    await renderWealthHubView();
  } catch (err) {
    alert(err.message);
  }
}

async function deleteWealthTx(id) {
  if (!confirm('确定删除这条交易记录吗？')) return;
  await api(`/api/wealth/transactions/${encodeURIComponent(id)}`, { method: 'DELETE' });
  showToast('已删除交易记录');
  await renderWealthHubView();
}
