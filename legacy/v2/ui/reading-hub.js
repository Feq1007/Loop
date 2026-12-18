/* ==================== READING MANAGEMENT HUB (LIBRARY, KANBAN, NOTES, ANALYTICS) ==================== */

const rhState = {
  mode: 'hub',       // 'hub' | 'tasks'
  tab: 'library',    // 'library' | 'kanban' | 'notes' | 'analytics'
  overview: null,
  loading: false,
  keyword: '',
  statusFilter: 'ALL',
  shelfFilter: 'ALL',
  categoryFilter: 'ALL',
  tagFilter: 'ALL',
  viewMode: 'folders', // 'folders' | 'flat'
  noteBookFilter: 'ALL',
  noteColorFilter: 'ALL',
  noteKeyword: '',
  charts: []
};

const RH_STATUS_META = {
  to_read: { label: '📌 想读', short: '想读', color: '#255c99', bg: '#eef5fc' },
  reading: { label: '📖 在读', short: '在读', color: '#b4690e', bg: '#fef7e8' },
  noting:  { label: '📝 整理笔记', short: '整理笔记', color: '#7c3aed', bg: '#f3e8ff' },
  done:    { label: '✅ 已读完', short: '已读完', color: '#1e6b52', bg: '#ecf7f2' },
  archived:{ label: '📦 已搁置', short: '已搁置', color: '#6b7280', bg: '#f3f4f6' }
};

const RH_NOTE_COLORS = {
  yellow: { label: '灵感黄', hex: '#eab308', bg: '#fefce8' },
  blue:   { label: '概念蓝', hex: '#2563eb', bg: '#eff6ff' },
  green:  { label: '行动绿', hex: '#16a34a', bg: '#f0fdf4' },
  pink:   { label: '共鸣粉', hex: '#db2777', bg: '#fdf2f8' },
  purple: { label: '质疑紫', hex: '#7c3aed', bg: '#f5f3ff' }
};

function rhEsc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function disposeReadingCharts() {
  for (const c of rhState.charts) {
    try { c.dispose(); } catch {}
  }
  rhState.charts = [];
}

function mountReadingChart(domId, option) {
  const el = document.getElementById(domId);
  if (!el || typeof echarts === 'undefined') return null;
  const chart = echarts.init(el);
  chart.setOption(option);
  rhState.charts.push(chart);
  return chart;
}

window.addEventListener('resize', () => {
  for (const c of rhState.charts) {
    try { c.resize(); } catch {}
  }
});

function rhFmtSize(bytes) {
  const b = Number(bytes) || 0;
  if (!b) return '';
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

function rhFmtMinutes(mins) {
  const m = Number(mins) || 0;
  if (m < 60) return `${m} 分钟`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} 小时 ${r} 分` : `${h} 小时`;
}

async function rhFetchOverview(force = false) {
  if (rhState.loading && !force) return;
  rhState.loading = true;
  try {
    const res = await fetch('/api/reading/overview');
    if (res.ok) {
      rhState.overview = await res.json();
    }
  } finally {
    rhState.loading = false;
  }
}

async function renderReadingHubView(forceReload = false) {
  const container = document.getElementById('reading-hub-view');
  if (!container) return;

  if (!rhState.overview || forceReload) {
    await rhFetchOverview(true);
  }
  const data = rhState.overview || {
    year: String(new Date().getFullYear()),
    kpis: { totalBooks: 0, toReadCount: 0, readingCount: 0, notingCount: 0, doneCount: 0, totalNotes: 0, totalMinutes: 0, yearMinutes: 0, yearlyDone: 0, yearlyGoal: 24, dailyMinutesGoal: 30, streakDays: 0 },
    monthly: { labels: [], minutes: [], doneBooks: [] },
    dailyMinutes: {},
    books: [],
    notes: [],
    recentSessions: [],
    settings: { yearlyGoal: 24, dailyMinutesGoal: 30 }
  };

  disposeReadingCharts();

  const k = data.kpis;
  const isTasks = rhState.mode === 'tasks';

  container.innerHTML = `
    <div style="background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:18px 20px;margin-bottom:16px;box-shadow:var(--shadow-xs);">
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">
        <div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <h2 style="margin:0;font-size:19px;font-family:var(--font-display);">📚 本地阅读管理中心</h2>
            <span style="font-size:12px;padding:2px 9px;border-radius:99px;background:var(--cobalt-soft);color:var(--cobalt);font-weight:600;">
              藏书 ${k.totalBooks} · 在读 ${k.readingCount} · 已读 ${k.doneCount}
            </span>
            <span style="font-size:12px;padding:2px 9px;border-radius:99px;background:var(--pine-soft);color:var(--pine);font-weight:600;">
              🔥 连续打卡 ${k.streakDays} 天 · 累计 ${rhFmtMinutes(k.totalMinutes)}
            </span>
          </div>
          <div style="font-size:12px;color:var(--ink-3);margin-top:4px;">
            支持 EPUB / MOBI / AZW3 / PDF / TXT / FB2 / CBZ 本地上传阅读、划线批注、Kanban 状态看板、阅读时长打卡与任务闭环同步
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-sm ${!isTasks ? 'btn-primary' : ''}" onclick="rhSwitchMode('hub')">📚 阅读中心</button>
          <button class="btn btn-sm ${isTasks ? 'btn-primary' : ''}" onclick="rhSwitchMode('tasks')">📋 阅读任务流</button>
          <button class="btn btn-sm btn-pine" onclick="rhTriggerUpload()">⬆️ 上传电子书</button>
          <button class="btn btn-sm" onclick="rhOpenCollectionModal()">📁 新建书集</button>
          <button class="btn btn-sm" onclick="rhOpenBookModal()">✍️ 录入书籍</button>
          <button class="btn btn-sm btn-ochre" onclick="rhOpenSessionModal()">⏱️ 阅读打卡</button>
          <button class="btn btn-sm" onclick="rhOpenLibraryFolder()">📂 书库目录</button>
        </div>
      </div>

      ${!isTasks ? `
        <div style="display:flex;align-items:center;gap:8px;margin-top:14px;padding-top:12px;border-top:1px solid var(--border);flex-wrap:wrap;">
          <button class="btn btn-sm ${rhState.tab === 'library' ? 'btn-primary' : ''}" onclick="rhSwitchTab('library')">📚 书库与上传 (${k.totalBooks})</button>
          <button class="btn btn-sm ${rhState.tab === 'kanban' ? 'btn-primary' : ''}" onclick="rhSwitchTab('kanban')">🗂️ 阅读看板</button>
          <button class="btn btn-sm ${rhState.tab === 'notes' ? 'btn-primary' : ''}" onclick="rhSwitchTab('notes')">📝 笔记与书摘 (${k.totalNotes})</button>
          <button class="btn btn-sm ${rhState.tab === 'analytics' ? 'btn-primary' : ''}" onclick="rhSwitchTab('analytics')">📊 阅读记录与统计</button>
        </div>
      ` : ''}
    </div>

    <input type="file" id="rh-file-input" multiple accept=".epub,.mobi,.azw3,.pdf,.txt,.fb2,.cbz" style="display:none;" onchange="rhHandleFileSelect(this.files)" />

    ${!isTasks ? `<div id="rh-tab-body"></div>` : ''}
  `;

  if (!isTasks) {
    if (rhState.tab === 'library') rhRenderLibraryTab(data);
    else if (rhState.tab === 'kanban') rhRenderKanbanTab(data);
    else if (rhState.tab === 'notes') rhRenderNotesTab(data);
    else if (rhState.tab === 'analytics') rhRenderAnalyticsTab(data);
  }
}

function rhSwitchMode(mode) {
  rhState.mode = mode;
  renderDashboard();
}

function rhSwitchTab(tab) {
  rhState.tab = tab;
  renderReadingHubView(false);
}

function rhTriggerUpload() {
  const input = document.getElementById('rh-file-input');
  if (input) {
    input.value = '';
    input.click();
  }
}

async function rhOpenLibraryFolder() {
  await fetch('/api/reading/open-library', { method: 'POST' });
}

async function rhHandleFileSelect(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;
  rhOpenUploadModal(files);
}

function rhOpenUploadModal(files) {
  const collections = rhState.overview?.collections || [{ id: 'col_default', path: '默认书集', name: '默认书集' }];
  const categories = rhState.overview?.categories || ['其他'];
  const currentPath = rhState.shelfFilter !== 'ALL' ? rhState.shelfFilter : '';
  const defaultShelf = currentPath || '默认书集';
  const defaultCat = rhState.categoryFilter !== 'ALL' ? rhState.categoryFilter : '其他';
  const fileNamesPreview = files.slice(0, 5).map((f) => rhEsc(f.name)).join('、') + (files.length > 5 ? ` 等 ${files.length} 个文件` : '');

  rhShowModal(`上传电子书（共 ${files.length} 本）`, `
    <div style="font-size:12px;color:var(--ink-2);background:var(--surface-warm);border:1px solid var(--border);border-radius:6px;padding:8px 10px;">
      📄 已选文件：${fileNamesPreview}
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
      <label style="font-size:12px;">关联已有书集
        <select class="select" style="width:100%;margin-top:3px;" name="shelf">
          ${collections.map((c) => {
            const cp = c.path || c.name;
            return `<option value="${rhEsc(cp)}" ${defaultShelf === cp ? 'selected' : ''}>${rhEsc(cp)}</option>`;
          }).join('')}
        </select>
      </label>
      <label style="font-size:12px;">或快速新建${currentPath ? '子书集' : '书集'}（优先使用）
        <input class="input" style="width:100%;margin-top:3px;" name="newCollection" placeholder="${currentPath ? `建在 ${rhEsc(currentPath)} 下` : '输入新书集名称，留空用左侧'}" />
      </label>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
      <label style="font-size:12px;">分类
        <input class="input" list="rh-upload-cat-list" style="width:100%;margin-top:3px;" name="category" value="${rhEsc(defaultCat)}" />
        <datalist id="rh-upload-cat-list">
          ${categories.map((cat) => `<option value="${rhEsc(cat)}"></option>`).join('')}
        </datalist>
      </label>
      <label style="font-size:12px;">初始状态
        <select class="select" style="width:100%;margin-top:3px;" name="status">
          <option value="to_read" selected>📌 想读</option>
          <option value="reading">📖 在读</option>
          <option value="noting">📝 整理笔记</option>
          <option value="done">✅ 已读完</option>
        </select>
      </label>
    </div>
    <label style="font-size:12px;">统一标签（逗号分隔，可选）<input class="input" style="width:100%;margin-top:3px;" name="tags" placeholder="如：经典, 2026必读" /></label>
  `, async (fd) => {
    let targetShelf = String(fd.get('shelf') || '默认书集').trim();
    const newColName = String(fd.get('newCollection') || '').trim();
    if (newColName) {
      const colRes = await fetch('/api/reading/collections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newColName, parentPath: currentPath })
      });
      if (colRes.ok) {
        const created = await colRes.json();
        targetShelf = created.collection?.path || (currentPath ? `${currentPath}/${newColName}` : newColName);
      } else {
        const err = await colRes.json().catch(() => ({}));
        if (!String(err.error || '').includes('同名')) {
          alert(err.error || '新建书集失败');
          return;
        }
        targetShelf = currentPath ? `${currentPath}/${newColName}` : newColName;
      }
    }

    const category = String(fd.get('category') || '其他').trim() || '其他';
    const status = String(fd.get('status') || 'to_read');
    const tags = String(fd.get('tags') || '').trim();

    let okCount = 0;
    for (const file of files) {
      const baseName = file.name.replace(/\.[^.]+$/, '');
      const qs = new URLSearchParams({
        filename: file.name,
        title: baseName,
        shelf: targetShelf,
        category,
        status,
        tags
      });
      const res = await fetch(`/api/reading/books/upload-raw?${qs.toString()}`, {
        method: 'POST',
        body: file
      });
      if (res.ok) okCount += 1;
    }
    await renderReadingHubView(true);
    if (typeof showToast === 'function') {
      showToast(`成功上传 ${okCount} 本电子书到「${targetShelf}」`);
    }
  });
}

/* -------------------- TAB 1: LIBRARY & UPLOAD -------------------- */

function rhRenderLibraryTab(data) {
  const body = document.getElementById('rh-tab-body');
  if (!body) return;

  const collections = data.collections || [];
  const categories = data.categories || [];
  const allTags = data.allTags || [];
  const kw = rhState.keyword.trim().toLowerCase();
  const currentPath = rhState.shelfFilter === 'ALL' ? '' : rhState.shelfFilter;
  const hasActiveFilter = rhState.statusFilter !== 'ALL' || rhState.categoryFilter !== 'ALL' || rhState.tagFilter !== 'ALL' || Boolean(kw);

  const filtered = data.books.filter((b) => {
    const bShelf = b.shelf || '默认书集';
    if (currentPath) {
      if (hasActiveFilter) {
        if (bShelf !== currentPath && !bShelf.startsWith(`${currentPath}/`)) return false;
      } else {
        if (bShelf !== currentPath) return false;
      }
    }
    if (rhState.statusFilter !== 'ALL' && b.status !== rhState.statusFilter) return false;
    if (rhState.categoryFilter !== 'ALL' && (b.category || '其他') !== rhState.categoryFilter) return false;
    if (rhState.tagFilter !== 'ALL' && !(b.tags || []).includes(rhState.tagFilter)) return false;
    if (kw) {
      const hay = `${b.title} ${b.author} ${b.category || ''} ${bShelf} ${(b.tags || []).join(' ')} ${b.summary || ''}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });

  const childCollections = collections.filter((c) => (c.parentPath || '') === currentPath);
  const showFolders = rhState.viewMode === 'folders' && !hasActiveFilter;

  const folderCardsHtml = (showFolders && childCollections.length > 0) ? `
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px;margin-bottom:16px;">
      ${childCollections.map((c) => {
        const cPath = c.path || c.name;
        const isDefault = c.id === 'col_default' || String(c.id).startsWith('col_auto_');
        return `
          <div onclick="rhState.shelfFilter='${rhEsc(cPath)}';rhRenderLibraryTab(rhState.overview);"
            style="background:var(--surface);border:1px solid var(--border);border-top:4px solid ${rhEsc(c.color || '#255c99')};border-radius:var(--radius);padding:14px;cursor:pointer;display:flex;flex-direction:column;gap:6px;box-shadow:var(--shadow-xs);transition:transform .14s,box-shadow .14s;"
            onmouseover="this.style.transform='translateY(-2px)';this.style.boxShadow='var(--shadow-sm)';"
            onmouseout="this.style.transform='none';this.style.boxShadow='var(--shadow-xs)';">
            <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;">
              <div style="font-size:28px;line-height:1;">📁</div>
              <div style="display:flex;align-items:center;gap:4px;">
                <span style="font-size:11px;padding:2px 8px;border-radius:99px;background:var(--surface-muted);color:var(--ink-2);font-weight:700;">${c.bookCount || 0} 本</span>
                ${!isDefault ? `<button class="btn btn-sm btn-ghost" style="padding:2px 5px;" onclick="event.stopPropagation();rhOpenCollectionModal('${c.id}')" title="重命名/编辑">✏️</button>` : ''}
                ${!isDefault ? `<button class="btn btn-sm btn-ghost" style="padding:2px 5px;" onclick="event.stopPropagation();rhDeleteCollection('${c.id}')" title="删除书集">🗑️</button>` : ''}
              </div>
            </div>
            <div style="font-weight:700;font-size:14px;color:var(--ink);word-break:break-word;">${rhEsc(c.name)}</div>
            ${c.description ? `<div style="font-size:11.5px;color:var(--ink-3);">${rhEsc(c.description)}</div>` : ''}
          </div>
        `;
      }).join('')}
      <div onclick="rhOpenCollectionModal('','${rhEsc(currentPath)}')"
        style="background:var(--surface-warm);border:2px dashed var(--border-strong);border-radius:var(--radius);padding:14px;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;min-height:108px;color:var(--ink-2);">
        <div style="font-size:22px;">➕</div>
        <div style="font-weight:600;font-size:13px;">${currentPath ? '新建子书集' : '新建书集'}</div>
      </div>
    </div>
  ` : '';

  let booksHtml = '';
  if (currentPath || !showFolders || hasActiveFilter) {
    if (filtered.length) {
      booksHtml = `
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:14px;">
          ${filtered.slice(0, 120).map((b) => rhRenderBookCard(b)).join('')}
        </div>
        ${filtered.length > 120 ? `<div style="text-align:center;font-size:12px;color:var(--ink-3);margin-top:12px;">当前匹配 ${filtered.length} 本书，仅展示前 120 本，请用搜索或子书集缩小范围</div>` : ''}
      `;
    } else if (!childCollections.length || hasActiveFilter) {
      booksHtml = `
        <div style="background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:44px 20px;text-align:center;color:var(--ink-3);">
          <div style="font-size:34px;margin-bottom:8px;">📖</div>
          <div style="font-size:15px;font-weight:600;color:var(--ink-2);">当前目录下暂无直接存放的书籍</div>
          <div style="font-size:12px;margin-top:4px;">可点击上方“新建子书集”或拖拽上传电子书到此目录</div>
        </div>
      `;
    }
  }

  const pathParts = currentPath ? currentPath.split('/') : [];
  const parentOfCurrent = pathParts.length > 1 ? pathParts.slice(0, -1).join('/') : 'ALL';
  const breadcrumbHtml = pathParts.map((seg, i) => {
    const segPath = pathParts.slice(0, i + 1).join('/');
    return `<span style="color:var(--ink-3);">/</span> <button class="btn btn-sm btn-ghost" style="padding:2px 6px;font-weight:700;" onclick="rhState.shelfFilter='${rhEsc(segPath)}';rhRenderLibraryTab(rhState.overview);">📁 ${rhEsc(seg)}</button>`;
  }).join(' ');

  body.innerHTML = `
    <div id="rh-dropzone"
      ondragover="event.preventDefault();this.style.borderColor='var(--accent)';this.style.background='var(--accent-soft)';"
      ondragleave="this.style.borderColor='var(--border-strong)';this.style.background='var(--surface-warm)';"
      ondrop="event.preventDefault();this.style.borderColor='var(--border-strong)';this.style.background='var(--surface-warm)';rhHandleFileSelect(event.dataTransfer.files);"
      onclick="rhTriggerUpload()"
      style="border:2px dashed var(--border-strong);background:var(--surface-warm);border-radius:var(--radius);padding:14px 20px;margin-bottom:14px;text-align:center;cursor:pointer;transition:all .15s;">
      <div style="font-size:13.5px;font-weight:600;color:var(--ink);">📤 拖拽电子书到此处，或点击批量上传${currentPath ? `（将放入「${rhEsc(currentPath)}」）` : ''}</div>
      <div style="font-size:12px;color:var(--ink-3);margin-top:2px;">支持 EPUB / MOBI / AZW3 / PDF / TXT / FB2 / CBZ，自动继承当前书集与父书集作为标签</div>
    </div>

    <div style="background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:10px 14px;margin-bottom:12px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
        ${currentPath ? `<button class="btn btn-sm" onclick="rhState.shelfFilter='${rhEsc(parentOfCurrent)}';rhRenderLibraryTab(rhState.overview);">← 返回上级</button>` : ''}
        <button class="btn btn-sm btn-ghost" style="padding:2px 6px;font-weight:700;" onclick="rhState.shelfFilter='ALL';rhRenderLibraryTab(rhState.overview);">📚 全部书集 (${data.books.length})</button>
        ${breadcrumbHtml}
      </div>
      <div style="display:flex;align-items:center;gap:6px;">
        ${!currentPath ? `
          <button class="btn btn-sm" onclick="rhState.viewMode=(rhState.viewMode==='folders'?'flat':'folders');rhRenderLibraryTab(rhState.overview);">
            ${rhState.viewMode === 'folders' ? '📑 全部书籍平铺' : '📁 文件夹视图'}
          </button>
        ` : ''}
        <button class="btn btn-sm btn-primary" onclick="rhOpenCollectionModal('','${rhEsc(currentPath)}')">＋ ${currentPath ? '新建子书集' : '新建书集'}</button>
      </div>
    </div>

    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:10px;">
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
        ${['ALL', 'to_read', 'reading', 'noting', 'done', 'archived'].map((st) => {
          const active = rhState.statusFilter === st;
          const label = st === 'ALL' ? '全部状态' : RH_STATUS_META[st].label;
          return `<span class="pill ${active ? 'active' : ''}" onclick="rhState.statusFilter='${st}';rhRenderLibraryTab(rhState.overview);">${label}</span>`;
        }).join('')}
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <select class="select" onchange="rhState.categoryFilter=this.value;rhRenderLibraryTab(rhState.overview);">
          <option value="ALL">全部分类</option>
          ${categories.map((cat) => `<option value="${rhEsc(cat)}" ${rhState.categoryFilter === cat ? 'selected' : ''}>${rhEsc(cat)}</option>`).join('')}
        </select>
        <input class="input" style="width:210px;" placeholder="搜索书名 / 书集 / 标签..." value="${rhEsc(rhState.keyword)}" oninput="rhState.keyword=this.value;rhRenderLibraryTab(rhState.overview);" />
      </div>
    </div>

    ${allTags.length ? `
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:14px;">
        <span style="font-size:11.5px;color:var(--ink-3);">🏷️ 热门标签：</span>
        <span class="tag-chip ${rhState.tagFilter === 'ALL' ? 'active' : ''}" onclick="rhState.tagFilter='ALL';rhRenderLibraryTab(rhState.overview);">全部</span>
        ${allTags.slice(0, 28).map((t) => `<span class="tag-chip ${rhState.tagFilter === t.name ? 'active' : ''}" onclick="rhState.tagFilter='${rhEsc(t.name)}';rhRenderLibraryTab(rhState.overview);">#${rhEsc(t.name)} (${t.count})</span>`).join('')}
      </div>
    ` : ''}

    ${folderCardsHtml}
    ${booksHtml}
  `;
}

function rhRenderBookCard(b) {
  const st = RH_STATUS_META[b.status] || RH_STATUS_META.to_read;
  const pct = Math.max(0, Math.min(100, Number(b.progress) || 0));
  const stars = [1, 2, 3, 4, 5].map((i) =>
    `<span onclick="rhRateBook('${b.id}',${i})" style="cursor:pointer;color:${i <= (b.rating || 0) ? '#d97706' : '#d6d3d1'};font-size:13px;">★</span>`
  ).join('');

  return `
    <div style="background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:14px;display:flex;flex-direction:column;gap:10px;box-shadow:var(--shadow-xs);">
      <div style="display:flex;gap:12px;">
        <div style="width:54px;height:76px;border-radius:6px;background:${rhEsc(b.coverColor || '#2563eb')};color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:6px;text-align:center;flex-shrink:0;box-shadow:inset -3px 0 0 rgba(0,0,0,0.18);">
          <span style="font-size:10px;opacity:0.85;text-transform:uppercase;font-family:var(--font-mono);">${rhEsc(b.format || 'BOOK')}</span>
          <span style="font-size:11px;font-weight:700;line-height:1.2;margin-top:4px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;">${rhEsc(b.title.slice(0, 12))}</span>
        </div>
        <div style="flex:1;min-width:0;">
          <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:6px;">
            <div style="font-weight:700;font-size:14px;color:var(--ink);line-height:1.35;word-break:break-word;">${rhEsc(b.title)}</div>
            <span style="font-size:11px;padding:2px 7px;border-radius:99px;background:${st.bg};color:${st.color};white-space:nowrap;font-weight:600;">${st.short}</span>
          </div>
          <div style="font-size:12px;color:var(--ink-2);margin-top:2px;">${rhEsc(b.author || '未知作者')} · 📁 ${rhEsc(b.shelf || '默认书集')} · 🏷️ ${rhEsc(b.category || '其他')}</div>
          <div style="display:flex;align-items:center;gap:8px;margin-top:5px;flex-wrap:wrap;">
            <div>${stars}</div>
            <span style="font-size:11px;color:var(--ink-3);">📝 ${b.notesCount || 0} 条笔记 · ⏱️ ${b.totalMinutes || 0}m ${b.fileSize ? `· ${rhFmtSize(b.fileSize)}` : ''}</span>
          </div>
        </div>
      </div>

      <div>
        <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--ink-3);margin-bottom:4px;">
          <span>阅读进度</span>
          <span style="font-family:var(--font-mono);font-weight:600;color:var(--ink-2);">${pct}%</span>
        </div>
        <div style="height:6px;background:var(--surface-muted);border-radius:99px;overflow:hidden;">
          <div style="height:100%;width:${pct}%;background:${st.color};border-radius:99px;transition:width .2s;"></div>
        </div>
      </div>

      ${(b.tags && b.tags.length) ? `
        <div style="display:flex;gap:5px;flex-wrap:wrap;">
          ${b.tags.map((t) => `<span style="font-size:11px;padding:1px 7px;border-radius:99px;background:var(--surface-warm);border:1px solid var(--border);color:var(--ink-2);">#${rhEsc(t)}</span>`).join('')}
        </div>
      ` : ''}

      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding-top:8px;border-top:1px solid var(--border);flex-wrap:wrap;">
        <div style="display:flex;gap:5px;flex-wrap:wrap;">
          ${(b.fileName || b.fileRelPath || b.sourcePath) ? `<button class="btn btn-sm btn-primary" onclick="rhOpenReader('${b.id}')">📖 阅读</button>` : ''}
          <button class="btn btn-sm" onclick="rhOpenNoteModal('${b.id}')">📝 笔记</button>
          <button class="btn btn-sm" onclick="rhOpenSessionModal('${b.id}')">⏱️ 打卡</button>
          <button class="btn btn-sm btn-cobalt" onclick="rhLinkTask('${b.id}')" title="生成或同步到 02_阅读计划 标准任务">${b.linkedTaskId ? `🔗 ${rhEsc(b.linkedTaskId)}` : '🔗 同步任务'}</button>
        </div>
        <div style="display:flex;gap:4px;">
          <button class="btn btn-sm btn-ghost" onclick="rhOpenBookModal('${b.id}')" title="编辑书籍">✏️</button>
          <button class="btn btn-sm btn-ghost" onclick="rhDeleteBook('${b.id}')" title="删除">🗑️</button>
        </div>
      </div>
    </div>
  `;
}

/* -------------------- TAB 2: KANBAN BOARD -------------------- */

function rhRenderKanbanTab(data) {
  const body = document.getElementById('rh-tab-body');
  if (!body) return;

  const cols = ['to_read', 'reading', 'noting', 'done'];
  body.innerHTML = `
    <div style="font-size:12px;color:var(--ink-3);margin-bottom:10px;">💡 支持直接拖拽卡片跨列流转阅读状态，或点击卡片上的箭头快速推进</div>
    <div style="display:grid;grid-template-columns:repeat(4,minmax(240px,1fr));gap:12px;overflow-x:auto;padding-bottom:8px;">
      ${cols.map((colKey) => {
        const meta = RH_STATUS_META[colKey];
        const items = data.books.filter((b) => b.status === colKey);
        return `
          <div
            ondragover="event.preventDefault();this.style.background='var(--surface-warm)';"
            ondragleave="this.style.background='var(--surface)';"
            ondrop="rhHandleKanbanDrop(event,'${colKey}',this)"
            style="background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:12px;min-height:420px;display:flex;flex-direction:column;gap:10px;">
            <div style="display:flex;align-items:center;justify-content:space-between;padding-bottom:8px;border-bottom:2px solid ${meta.color};">
              <span style="font-weight:700;font-size:13px;color:${meta.color};">${meta.label}</span>
              <span style="font-size:11px;padding:1px 7px;border-radius:99px;background:${meta.bg};color:${meta.color};font-weight:700;">${items.length}</span>
            </div>
            <div style="display:flex;flex-direction:column;gap:9px;flex:1;">
              ${!items.length ? `<div style="font-size:12px;color:var(--ink-3);text-align:center;padding:28px 8px;">拖拽书籍到此列</div>` : items.map((b) => {
                const idx = cols.indexOf(colKey);
                const prevCol = idx > 0 ? cols[idx - 1] : '';
                const nextCol = idx < cols.length - 1 ? cols[idx + 1] : '';
                return `
                  <div draggable="true" ondragstart="event.dataTransfer.setData('text/plain','${b.id}')"
                    style="background:var(--surface-warm);border:1px solid var(--border);border-radius:var(--radius-sm);padding:10px;cursor:grab;display:flex;flex-direction:column;gap:7px;">
                    <div style="display:flex;justify-content:space-between;gap:6px;">
                      <span style="font-weight:600;font-size:13px;color:var(--ink);">${rhEsc(b.title)}</span>
                      <span style="font-size:10px;font-family:var(--font-mono);color:var(--ink-3);text-transform:uppercase;">${rhEsc(b.format)}</span>
                    </div>
                    <div style="font-size:11px;color:var(--ink-2);">${rhEsc(b.author || '未知作者')} · 进度 ${b.progress || 0}% · 📝 ${b.notesCount || 0}</div>
                    <div style="height:4px;background:var(--surface-muted);border-radius:99px;overflow:hidden;">
                      <div style="height:100%;width:${b.progress || 0}%;background:${meta.color};"></div>
                    </div>
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:4px;">
                      <div style="display:flex;gap:4px;">
                        ${(b.fileName || b.fileRelPath || b.sourcePath) ? `<button class="btn btn-sm" style="padding:3px 7px;font-size:11px;" onclick="rhOpenReader('${b.id}')">📖</button>` : ''}
                        <button class="btn btn-sm" style="padding:3px 7px;font-size:11px;" onclick="rhOpenNoteModal('${b.id}')">📝</button>
                      </div>
                      <div style="display:flex;gap:4px;">
                        ${prevCol ? `<button class="btn btn-sm" style="padding:3px 7px;font-size:11px;" onclick="rhMoveBookStatus('${b.id}','${prevCol}')" title="退回上一阶段">←</button>` : ''}
                        ${nextCol ? `<button class="btn btn-sm btn-primary" style="padding:3px 7px;font-size:11px;" onclick="rhMoveBookStatus('${b.id}','${nextCol}')" title="推进到下一阶段">→</button>` : ''}
                      </div>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

async function rhHandleKanbanDrop(ev, targetStatus, colEl) {
  ev.preventDefault();
  if (colEl) colEl.style.background = 'var(--surface)';
  const bookId = ev.dataTransfer.getData('text/plain');
  if (bookId) await rhMoveBookStatus(bookId, targetStatus);
}

async function rhMoveBookStatus(bookId, status) {
  await fetch(`/api/reading/books/${encodeURIComponent(bookId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status })
  });
  await renderReadingHubView(true);
}

/* -------------------- TAB 3: NOTES & HIGHLIGHTS -------------------- */

function rhRenderNotesTab(data) {
  const body = document.getElementById('rh-tab-body');
  if (!body) return;

  const bookMap = new Map(data.books.map((b) => [b.id, b]));
  const kw = rhState.noteKeyword.trim().toLowerCase();
  const filtered = data.notes.filter((n) => {
    if (rhState.noteBookFilter !== 'ALL' && n.bookId !== rhState.noteBookFilter) return false;
    if (rhState.noteColorFilter !== 'ALL' && n.color !== rhState.noteColorFilter) return false;
    if (kw) {
      const bookTitle = bookMap.get(n.bookId)?.title || '';
      const hay = `${bookTitle} ${n.chapter || ''} ${n.quote || ''} ${n.content || ''} ${(n.tags || []).join(' ')}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });

  body.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <select class="select" onchange="rhState.noteBookFilter=this.value;rhRenderNotesTab(rhState.overview);">
          <option value="ALL">全部书籍 (${data.notes.length})</option>
          ${data.books.map((b) => `<option value="${b.id}" ${rhState.noteBookFilter === b.id ? 'selected' : ''}>${rhEsc(b.title)}</option>`).join('')}
        </select>
        <select class="select" onchange="rhState.noteColorFilter=this.value;rhRenderNotesTab(rhState.overview);">
          <option value="ALL">全部颜色</option>
          ${Object.entries(RH_NOTE_COLORS).map(([k, v]) => `<option value="${k}" ${rhState.noteColorFilter === k ? 'selected' : ''}>${v.label}</option>`).join('')}
        </select>
        <input class="input" style="width:210px;" placeholder="搜索书摘或批注内容..." value="${rhEsc(rhState.noteKeyword)}" oninput="rhState.noteKeyword=this.value;rhRenderNotesTab(rhState.overview);" />
      </div>
      <div style="display:flex;gap:8px;">
        ${rhState.noteBookFilter !== 'ALL' ? `<button class="btn btn-sm btn-cobalt" onclick="rhExportBookMarkdown('${rhState.noteBookFilter}')">⬇️ 导出本书 Markdown</button>` : ''}
        <button class="btn btn-sm btn-primary" onclick="rhOpenNoteModal('${rhState.noteBookFilter !== 'ALL' ? rhState.noteBookFilter : ''}')">＋ 新建笔记</button>
      </div>
    </div>

    ${!filtered.length ? `
      <div style="background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:44px 20px;text-align:center;color:var(--ink-3);">
        暂无匹配的读书笔记或划线书摘。在阅读器中划选文字，或点击右上角“＋ 新建笔记”即可沉淀。
      </div>
    ` : `
      <div style="display:flex;flex-direction:column;gap:10px;">
        ${filtered.map((n) => {
          const b = bookMap.get(n.bookId);
          const cm = RH_NOTE_COLORS[n.color] || RH_NOTE_COLORS.yellow;
          return `
            <div style="background:var(--surface);border:1px solid var(--border);border-left:4px solid ${cm.hex};border-radius:var(--radius-sm);padding:14px 16px;">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <span style="font-weight:700;font-size:13px;color:var(--ink);">📖 ${rhEsc(b ? b.title : '未知书籍')}</span>
                  ${n.chapter ? `<span style="font-size:11px;color:var(--ink-3);">· ${rhEsc(n.chapter)}</span>` : ''}
                  <span style="font-size:11px;padding:1px 7px;border-radius:99px;background:${cm.bg};color:${cm.hex};font-weight:600;">${n.type === 'highlight' ? '高亮摘录' : n.type === 'review' ? '书评总结' : '笔记'}</span>
                </div>
                <div style="display:flex;align-items:center;gap:6px;">
                  <span style="font-size:11px;color:var(--ink-3);font-family:var(--font-mono);">${rhEsc((n.createdAt || '').slice(0, 10))}</span>
                  <button class="btn btn-sm btn-ghost" onclick="rhOpenNoteModal('${n.bookId}','${n.id}')">✏️</button>
                  <button class="btn btn-sm btn-ghost" onclick="rhDeleteNote('${n.id}')">🗑️</button>
                </div>
              </div>
              ${n.quote ? `<blockquote style="margin:0 0 8px;padding:8px 12px;background:${cm.bg};border-radius:6px;font-size:13px;color:var(--ink-2);line-height:1.6;">${rhEsc(n.quote)}</blockquote>` : ''}
              ${n.content ? `<div style="font-size:13.5px;color:var(--ink);white-space:pre-wrap;line-height:1.6;">${rhEsc(n.content)}</div>` : ''}
            </div>
          `;
        }).join('')}
      </div>
    `}
  `;
}

/* -------------------- TAB 4: ANALYTICS & SESSIONS -------------------- */

function rhRenderAnalyticsTab(data) {
  const body = document.getElementById('rh-tab-body');
  if (!body) return;

  const k = data.kpis;
  const goalPct = k.yearlyGoal ? Math.min(100, Math.round((k.yearlyDone / k.yearlyGoal) * 100)) : 0;

  body.innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-bottom:14px;">
      <div style="background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:14px;">
        <div style="font-size:12px;color:var(--ink-3);">年度阅读目标 (${rhEsc(data.year)})</div>
        <div style="font-size:22px;font-weight:700;margin-top:4px;">${k.yearlyDone} / ${k.yearlyGoal} 本</div>
        <div style="height:6px;background:var(--surface-muted);border-radius:99px;margin:8px 0;overflow:hidden;">
          <div style="height:100%;width:${goalPct}%;background:var(--pine);"></div>
        </div>
        <button class="btn btn-sm" onclick="rhEditGoals()">⚙️ 调整目标</button>
      </div>
      <div style="background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:14px;">
        <div style="font-size:12px;color:var(--ink-3);">连续阅读打卡</div>
        <div style="font-size:26px;font-weight:700;color:var(--accent);margin-top:4px;">${k.streakDays} 天</div>
        <div style="font-size:12px;color:var(--ink-3);margin-top:6px;">每日目标：${k.dailyMinutesGoal} 分钟</div>
      </div>
      <div style="background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:14px;">
        <div style="font-size:12px;color:var(--ink-3);">本年累计阅读时长</div>
        <div style="font-size:22px;font-weight:700;color:var(--cobalt);margin-top:4px;">${rhFmtMinutes(k.yearMinutes)}</div>
        <div style="font-size:12px;color:var(--ink-3);margin-top:6px;">历史总计：${rhFmtMinutes(k.totalMinutes)}</div>
      </div>
      <div style="background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:14px;">
        <div style="font-size:12px;color:var(--ink-3);">书摘与读书笔记</div>
        <div style="font-size:26px;font-weight:700;color:var(--pine);margin-top:4px;">${k.totalNotes} 条</div>
        <div style="font-size:12px;color:var(--ink-3);margin-top:6px;">覆盖 ${k.totalBooks} 本书</div>
      </div>
    </div>

    <div style="display:grid;grid-template-columns:2fr 1fr;gap:14px;margin-bottom:14px;">
      <div style="background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:14px;">
        <div style="font-weight:700;font-size:13px;margin-bottom:8px;">📈 ${rhEsc(data.year)} 年每月阅读时长与完本趋势</div>
        <div id="rh-chart-monthly" style="height:260px;"></div>
      </div>
      <div style="background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:14px;">
        <div style="font-weight:700;font-size:13px;margin-bottom:8px;">🍩 书库状态分布</div>
        <div id="rh-chart-status" style="height:260px;"></div>
      </div>
    </div>

    <div style="background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:14px;">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
        <span style="font-weight:700;font-size:13px;">⏱️ 最近阅读打卡记录</span>
        <button class="btn btn-sm btn-ochre" onclick="rhOpenSessionModal()">＋ 新增打卡</button>
      </div>
      ${!data.recentSessions.length ? `<div style="font-size:12px;color:var(--ink-3);padding:20px;text-align:center;">暂无阅读记录</div>` : `
        <div style="display:flex;flex-direction:column;gap:8px;">
          ${data.recentSessions.map((s) => `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 12px;background:var(--surface-warm);border:1px solid var(--border);border-radius:var(--radius-sm);font-size:12.5px;">
              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                <span style="font-family:var(--font-mono);color:var(--ink-3);">${rhEsc(s.date)}</span>
                <span style="font-weight:600;">📖 ${rhEsc(s.bookTitle)}</span>
                <span style="color:var(--pine);font-weight:600;">${s.minutes} 分钟</span>
                ${s.pagesRead ? `<span style="color:var(--ink-2);">+${s.pagesRead} 页</span>` : ''}
                ${s.note ? `<span style="color:var(--ink-2);">— ${rhEsc(s.note)}</span>` : ''}
              </div>
              <button class="btn btn-sm btn-ghost" onclick="rhDeleteSession('${s.id}')">🗑️</button>
            </div>
          `).join('')}
        </div>
      `}
    </div>
  `;

  mountReadingChart('rh-chart-monthly', {
    tooltip: { trigger: 'axis' },
    legend: { data: ['阅读时长(分)', '完本数'] },
    grid: { left: 42, right: 42, top: 32, bottom: 26 },
    xAxis: { type: 'category', data: data.monthly.labels },
    yAxis: [
      { type: 'value', name: '分钟' },
      { type: 'value', name: '本', minInterval: 1 }
    ],
    series: [
      { name: '阅读时长(分)', type: 'bar', data: data.monthly.minutes, itemStyle: { color: '#255c99', borderRadius: [4, 4, 0, 0] } },
      { name: '完本数', type: 'line', yAxisIndex: 1, data: data.monthly.doneBooks, itemStyle: { color: '#1e6b52' } }
    ]
  });

  const sc = data.statusCounts || {};
  mountReadingChart('rh-chart-status', {
    tooltip: { trigger: 'item' },
    series: [{
      type: 'pie',
      radius: ['45%', '72%'],
      data: [
        { value: sc.to_read || 0, name: '想读', itemStyle: { color: '#255c99' } },
        { value: sc.reading || 0, name: '在读', itemStyle: { color: '#b4690e' } },
        { value: sc.noting || 0, name: '整理笔记', itemStyle: { color: '#7c3aed' } },
        { value: sc.done || 0, name: '已读完', itemStyle: { color: '#1e6b52' } },
        { value: sc.archived || 0, name: '已搁置', itemStyle: { color: '#9ca3af' } }
      ]
    }]
  });
}

/* -------------------- MODALS & CRUD ACTIONS -------------------- */

function rhShowModal(title, html, onSubmit) {
  let backdrop = document.getElementById('rh-modal-backdrop');
  if (!backdrop) {
    backdrop = document.createElement('div');
    backdrop.id = 'rh-modal-backdrop';
    backdrop.style.cssText = 'position:fixed;inset:0;background:rgba(28,25,23,0.45);z-index:9800;display:flex;align-items:center;justify-content:center;padding:16px;';
    document.body.appendChild(backdrop);
  }
  backdrop.innerHTML = `
    <div style="background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);width:100%;max-width:520px;max-height:90vh;overflow:auto;box-shadow:var(--shadow-md);padding:18px 20px;">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
        <h3 style="margin:0;font-size:16px;">${rhEsc(title)}</h3>
        <button class="btn btn-sm btn-ghost" onclick="rhCloseModal()">✕</button>
      </div>
      <form id="rh-modal-form" style="display:flex;flex-direction:column;gap:10px;">
        ${html}
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:8px;">
          <button type="button" class="btn" onclick="rhCloseModal()">取消</button>
          <button type="submit" class="btn btn-primary">保存</button>
        </div>
      </form>
    </div>
  `;
  backdrop.style.display = 'flex';
  document.getElementById('rh-modal-form').onsubmit = async (e) => {
    e.preventDefault();
    await onSubmit(new FormData(e.target));
    rhCloseModal();
  };
}

function rhCloseModal() {
  const backdrop = document.getElementById('rh-modal-backdrop');
  if (backdrop) backdrop.style.display = 'none';
}

function rhOpenBookModal(bookId) {
  const b = bookId ? rhState.overview?.books?.find((x) => x.id === bookId) : null;
  const collections = rhState.overview?.collections || [];
  const categories = rhState.overview?.categories || ['其他'];
  const curShelf = b?.shelf || (rhState.shelfFilter !== 'ALL' ? rhState.shelfFilter : '默认书集');
  const curCat = b?.category || (rhState.categoryFilter !== 'ALL' ? rhState.categoryFilter : '其他');
  rhShowModal(b ? '编辑书籍信息' : '手动录入书籍', `
    <label style="font-size:12px;">书名 *<input class="input" style="width:100%;margin-top:3px;" name="title" required value="${rhEsc(b?.title || '')}" /></label>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
      <label style="font-size:12px;">作者<input class="input" style="width:100%;margin-top:3px;" name="author" value="${rhEsc(b?.author || '')}" /></label>
      <label style="font-size:12px;">所属书集
        <select class="select" style="width:100%;margin-top:3px;" name="shelf">
          ${collections.map((c) => {
            const cp = c.path || c.name;
            return `<option value="${rhEsc(cp)}" ${curShelf === cp ? 'selected' : ''}>${rhEsc(cp)}</option>`;
          }).join('')}
          ${!collections.some((c) => (c.path || c.name) === curShelf) ? `<option value="${rhEsc(curShelf)}" selected>${rhEsc(curShelf)}</option>` : ''}
        </select>
      </label>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;">
      <label style="font-size:12px;">分类
        <input class="input" list="rh-cat-list" style="width:100%;margin-top:3px;" name="category" value="${rhEsc(curCat)}" placeholder="选择或输入新分类" />
        <datalist id="rh-cat-list">
          ${categories.map((cat) => `<option value="${rhEsc(cat)}"></option>`).join('')}
        </datalist>
      </label>
      <label style="font-size:12px;">状态
        <select class="select" style="width:100%;margin-top:3px;" name="status">
          ${Object.entries(RH_STATUS_META).map(([k, v]) => `<option value="${k}" ${(b?.status || 'to_read') === k ? 'selected' : ''}>${v.label}</option>`).join('')}
        </select>
      </label>
      <label style="font-size:12px;">进度 (%)<input type="number" min="0" max="100" class="input" style="width:100%;margin-top:3px;" name="progress" value="${b?.progress ?? 0}" /></label>
    </div>
    <div style="display:grid;grid-template-columns:1fr 2fr;gap:8px;">
      <label style="font-size:12px;">格式<input class="input" style="width:100%;margin-top:3px;" name="format" value="${rhEsc(b?.format || 'paper')}" /></label>
      <label style="font-size:12px;">标签（逗号分隔）<input class="input" style="width:100%;margin-top:3px;" name="tags" value="${rhEsc((b?.tags || []).join(', '))}" placeholder="如：经典, 精读, 2026必读" /></label>
    </div>
    <label style="font-size:12px;">简介 / 书摘摘要<textarea class="input" style="width:100%;margin-top:3px;min-height:70px;" name="summary">${rhEsc(b?.summary || '')}</textarea></label>
  `, async (fd) => {
    const payload = {
      title: fd.get('title'),
      author: fd.get('author'),
      shelf: fd.get('shelf'),
      category: fd.get('category'),
      status: fd.get('status'),
      progress: Number(fd.get('progress')) || 0,
      format: fd.get('format'),
      tags: String(fd.get('tags') || '').split(/[,，]/).map((s) => s.trim()).filter(Boolean),
      summary: fd.get('summary')
    };
    const url = b ? `/api/reading/books/${encodeURIComponent(b.id)}` : '/api/reading/books';
    await fetch(url, {
      method: b ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    await renderReadingHubView(true);
  });
}

function rhOpenCollectionModal(colId, presetParentPath = '') {
  const c = colId ? rhState.overview?.collections?.find((x) => x.id === colId) : null;
  const collections = rhState.overview?.collections || [];
  const parentPath = c ? (c.parentPath || '') : presetParentPath;
  rhShowModal(c ? '编辑书集' : (parentPath ? '新建子书集' : '新建书集'), `
    ${!c ? `
      <label style="font-size:12px;">父书集目录
        <select class="select" style="width:100%;margin-top:3px;" name="parentPath">
          <option value="">（根目录）</option>
          ${collections.map((item) => {
            const ip = item.path || item.name;
            return `<option value="${rhEsc(ip)}" ${parentPath === ip ? 'selected' : ''}>${rhEsc(ip)}</option>`;
          }).join('')}
        </select>
      </label>
    ` : `<div style="font-size:12px;color:var(--ink-3);">当前路径：${rhEsc(c.path || c.name)}</div>`}
    <label style="font-size:12px;">书集名称 *<input class="input" style="width:100%;margin-top:3px;" name="name" required value="${rhEsc(c?.name || '')}" placeholder="如：毛选、语言、设计模式" /></label>
    <label style="font-size:12px;">书集简介<input class="input" style="width:100%;margin-top:3px;" name="description" value="${rhEsc(c?.description || '')}" placeholder="可选，简短说明这个书集的主题" /></label>
    <label style="font-size:12px;">标识颜色
      <select class="select" style="width:100%;margin-top:3px;" name="color">
        <option value="#255c99" ${(!c || c.color === '#255c99') ? 'selected' : ''}>群青蓝</option>
        <option value="#c84b31" ${c?.color === '#c84b31' ? 'selected' : ''}>朱砂红</option>
        <option value="#1e6b52" ${c?.color === '#1e6b52' ? 'selected' : ''}>松石绿</option>
        <option value="#b4690e" ${c?.color === '#b4690e' ? 'selected' : ''}>琥珀黄</option>
        <option value="#7c3aed" ${c?.color === '#7c3aed' ? 'selected' : ''}>紫罗兰</option>
      </select>
    </label>
  `, async (fd) => {
    const payload = {
      name: fd.get('name'),
      description: fd.get('description'),
      color: fd.get('color'),
      ...(c ? {} : { parentPath: fd.get('parentPath') || '' })
    };
    const url = c ? `/api/reading/collections/${encodeURIComponent(c.id)}` : '/api/reading/collections';
    const res = await fetch(url, {
      method: c ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert(err.error || '保存书集失败');
      return;
    }
    if (c && rhState.shelfFilter === (c.path || c.name)) {
      const data = await res.json().catch(() => ({}));
      rhState.shelfFilter = data.collection?.path || payload.name;
    }
    await renderReadingHubView(true);
  });
}

async function rhDeleteCollection(colId) {
  if (!confirm('确定删除该书集吗？（书集内的书籍不会被删除，将自动移回“默认书集”）')) return;
  const c = rhState.overview?.collections?.find((x) => x.id === colId);
  await fetch(`/api/reading/collections/${encodeURIComponent(colId)}`, { method: 'DELETE' });
  if (c && rhState.shelfFilter === c.name) rhState.shelfFilter = 'ALL';
  await renderReadingHubView(true);
}

function rhOpenNoteModal(bookId, noteId, presetQuote = '', presetChapter = '', presetCfi = '') {
  const books = rhState.overview?.books || [];
  const note = noteId ? rhState.overview?.notes?.find((x) => x.id === noteId) : null;
  const targetBookId = note?.bookId || bookId || books[0]?.id || '';
  rhShowModal(note ? '编辑读书笔记' : '新建书摘 / 读书笔记', `
    <label style="font-size:12px;">所属书籍
      <select class="select" style="width:100%;margin-top:3px;" name="bookId" required>
        ${books.map((b) => `<option value="${b.id}" ${b.id === targetBookId ? 'selected' : ''}>${rhEsc(b.title)}</option>`).join('')}
      </select>
    </label>
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;">
      <label style="font-size:12px;">类型
        <select class="select" style="width:100%;margin-top:3px;" name="type">
          <option value="note" ${(note?.type || (presetQuote ? 'highlight' : 'note')) === 'note' ? 'selected' : ''}>读书笔记</option>
          <option value="highlight" ${(note?.type || (presetQuote ? 'highlight' : 'note')) === 'highlight' ? 'selected' : ''}>高亮摘录</option>
          <option value="review" ${note?.type === 'review' ? 'selected' : ''}>书评总结</option>
        </select>
      </label>
      <label style="font-size:12px;">颜色标签
        <select class="select" style="width:100%;margin-top:3px;" name="color">
          ${Object.entries(RH_NOTE_COLORS).map(([k, v]) => `<option value="${k}" ${(note?.color || 'yellow') === k ? 'selected' : ''}>${v.label}</option>`).join('')}
        </select>
      </label>
      <label style="font-size:12px;">章节<input class="input" style="width:100%;margin-top:3px;" name="chapter" value="${rhEsc(note?.chapter || presetChapter)}" /></label>
    </div>
    <label style="font-size:12px;">原文摘录<textarea class="input" style="width:100%;margin-top:3px;min-height:60px;" name="quote">${rhEsc(note?.quote || presetQuote)}</textarea></label>
    <label style="font-size:12px;">我的批注 / 思考<textarea class="input" style="width:100%;margin-top:3px;min-height:90px;" name="content">${rhEsc(note?.content || '')}</textarea></label>
  `, async (fd) => {
    const payload = {
      bookId: fd.get('bookId'),
      type: fd.get('type'),
      color: fd.get('color'),
      chapter: fd.get('chapter'),
      quote: fd.get('quote'),
      content: fd.get('content'),
      cfi: presetCfi || note?.cfi || ''
    };
    const url = note ? `/api/reading/notes/${encodeURIComponent(note.id)}` : '/api/reading/notes';
    const resp = await fetch(url, {
      method: note ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (resp.ok) {
      const saved = await resp.json().catch(() => null);
      if (saved?.note && typeof window.rhNotifyReaderNoteSaved === 'function') {
        window.rhNotifyReaderNoteSaved(saved.note, Boolean(note));
      }
    }
    await renderReadingHubView(true);
  });
}

function rhOpenSessionModal(bookId) {
  const books = rhState.overview?.books || [];
  const today = new Date().toISOString().slice(0, 10);
  const targetBook = bookId || books.find((b) => b.status === 'reading')?.id || books[0]?.id || '';
  rhShowModal('记录阅读打卡', `
    <label style="font-size:12px;">书籍
      <select class="select" style="width:100%;margin-top:3px;" name="bookId" required>
        ${books.map((b) => `<option value="${b.id}" ${b.id === targetBook ? 'selected' : ''}>${rhEsc(b.title)}</option>`).join('')}
      </select>
    </label>
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;">
      <label style="font-size:12px;">日期<input type="date" class="input" style="width:100%;margin-top:3px;" name="date" value="${today}" /></label>
      <label style="font-size:12px;">时长 (分钟) *<input type="number" min="1" class="input" style="width:100%;margin-top:3px;" name="minutes" value="30" required /></label>
      <label style="font-size:12px;">阅读页数<input type="number" min="0" class="input" style="width:100%;margin-top:3px;" name="pagesRead" value="0" /></label>
    </div>
    <label style="font-size:12px;">本次阅读心得<textarea class="input" style="width:100%;margin-top:3px;min-height:60px;" name="note" placeholder="简短记录今天读到了什么..."></textarea></label>
  `, async (fd) => {
    await fetch('/api/reading/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookId: fd.get('bookId'),
        date: fd.get('date'),
        minutes: Number(fd.get('minutes')) || 30,
        pagesRead: Number(fd.get('pagesRead')) || 0,
        note: fd.get('note')
      })
    });
    await renderReadingHubView(true);
  });
}

function rhEditGoals() {
  const s = rhState.overview?.settings || { yearlyGoal: 24, dailyMinutesGoal: 30 };
  rhShowModal('设置阅读目标', `
    <label style="font-size:12px;">年度目标（本）<input type="number" min="1" class="input" style="width:100%;margin-top:3px;" name="yearlyGoal" value="${s.yearlyGoal || 24}" /></label>
    <label style="font-size:12px;">每日目标（分钟）<input type="number" min="5" class="input" style="width:100%;margin-top:3px;" name="dailyMinutesGoal" value="${s.dailyMinutesGoal || 30}" /></label>
  `, async (fd) => {
    await fetch('/api/reading/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        yearlyGoal: Number(fd.get('yearlyGoal')) || 24,
        dailyMinutesGoal: Number(fd.get('dailyMinutesGoal')) || 30
      })
    });
    await renderReadingHubView(true);
  });
}

async function rhRateBook(bookId, rating) {
  await fetch(`/api/reading/books/${encodeURIComponent(bookId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rating })
  });
  await renderReadingHubView(true);
}

async function rhDeleteBook(bookId) {
  if (!confirm('确定要删除这本书及其关联的笔记和阅读记录吗？')) return;
  await fetch(`/api/reading/books/${encodeURIComponent(bookId)}`, { method: 'DELETE' });
  await renderReadingHubView(true);
}

async function rhDeleteNote(noteId) {
  if (!confirm('确定删除这条笔记吗？')) return;
  await fetch(`/api/reading/notes/${encodeURIComponent(noteId)}`, { method: 'DELETE' });
  await renderReadingHubView(true);
}

async function rhDeleteSession(sessionId) {
  await fetch(`/api/reading/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' });
  await renderReadingHubView(true);
}

async function rhLinkTask(bookId) {
  const res = await fetch(`/api/reading/books/${encodeURIComponent(bookId)}/link-task`, { method: 'POST' });
  const data = await res.json();
  if (res.ok) {
    await renderReadingHubView(true);
    if (typeof loadState === 'function') await loadState();
    alert(`已同步到 02_阅读计划 任务：${data.taskId}\n电子书与 Markdown 笔记已同步写入任务目录。`);
  }
}

async function rhExportBookMarkdown(bookId) {
  const res = await fetch(`/api/reading/books/${encodeURIComponent(bookId)}/export-md`);
  const data = await res.json();
  if (!res.ok || !data.markdown) return;
  const blob = new Blob([data.markdown], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `reading_notes_${bookId}.md`;
  a.click();
  URL.revokeObjectURL(url);
}

function rhOpenReader(bookId) {
  const book = rhState.overview?.books?.find((b) => b.id === bookId);
  if (!book) return;
  if (typeof window.openFoliateReader === 'function') {
    window.openFoliateReader(book, rhState.overview?.notes?.filter((n) => n.bookId === bookId) || []);
  } else {
    alert('阅读器内核正在加载，请稍后再试');
  }
}
