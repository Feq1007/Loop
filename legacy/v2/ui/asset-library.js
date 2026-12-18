// ==================== SHARED ASSET & MODEL LIBRARY (11_素材中心) ====================
// Manages local & external videos, audio, images/textures, 3D models, LLMs/AI weights, open-source & original assets.

const assetLibState = {
  loaded: false,
  categories: [],
  items: [],
  tags: [],
  stats: { total: 0, localCount: 0, externalCount: 0, selfCount: 0, openSourceCount: 0, llmCount: 0, totalBytes: 0 },
  dir: '',
  activeCat: 'ALL',
  sourceFilter: 'ALL', // ALL | self | opensource | commercial | fav
  activeTag: '',
  query: '',
  limit: 24,
  editingId: ''
};

const SOURCE_LABELS = {
  self: { label: '✨ 自创', cls: 'status-done' },
  opensource: { label: '🌐 开源', cls: 'status-in_progress' },
  commercial: { label: '💼 商用/外部', cls: 'status-todo' }
};

function formatBytes(bytes) {
  const b = Number(bytes) || 0;
  if (b <= 0) return '-';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / 1024 / 1024).toFixed(1)} MB`;
  return `${(b / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function applyAssetLibData(data) {
  assetLibState.categories = data.categories || [];
  assetLibState.items = data.items || [];
  assetLibState.tags = data.tags || [];
  assetLibState.stats = data.stats || assetLibState.stats;
  assetLibState.dir = data.dir || '';
  assetLibState.loaded = true;
  const badge = document.getElementById('count-ASSETS');
  if (badge) badge.textContent = assetLibState.stats.total || 0;
}

async function loadAssetLibrary(force = false) {
  if (assetLibState.loaded && !force) return;
  const data = await api('/api/assets-lib');
  applyAssetLibData(data);
}

async function renderAssetLibraryView() {
  const root = document.getElementById('asset-library-view');
  if (!root) return;
  if (!assetLibState.loaded) {
    root.innerHTML = '<div style="padding:48px;text-align:center;color:var(--ink-3);">正在扫描 11_素材中心...</div>';
    try {
      await loadAssetLibrary(true);
    } catch (err) {
      root.innerHTML = `<div style="padding:36px;text-align:center;color:var(--danger);">加载素材中心失败：${escapeHtml(err.message)}<br/><small>请确认已重启新版 server.mjs</small></div>`;
      return;
    }
  }

  const st = assetLibState.stats;
  const q = (assetLibState.query || '').trim().toLowerCase();
  const filtered = assetLibState.items.filter((x) => {
    if (assetLibState.activeCat !== 'ALL' && x.category !== assetLibState.activeCat) return false;
    if (assetLibState.sourceFilter === 'fav' && !x.favorite) return false;
    if (assetLibState.sourceFilter !== 'ALL' && assetLibState.sourceFilter !== 'fav' && x.sourceType !== assetLibState.sourceFilter) return false;
    if (assetLibState.activeTag && !(x.tags || []).includes(assetLibState.activeTag)) return false;
    if (q) {
      const hay = `${x.title} ${x.name} ${x.category} ${x.specs} ${x.license} ${x.note} ${(x.tags || []).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const uploadTargetCat = assetLibState.activeCat === 'ALL' ? '07_自创素材' : assetLibState.activeCat;

  root.innerHTML = `
    <div class="hero-banner" style="margin-bottom:16px;">
      <div class="hero-left">
        <h2>🎨 共享素材与模型中心</h2>
        <div class="hero-meta">
          <span>统一管理视频、音频、图像贴图、3D 模型、大语言模型权重与开源/自创素材</span>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">
          <button class="btn btn-sm btn-primary" onclick="openAssetExternalModal()">＋ 登记大语言模型 / 开源素材</button>
          <button class="btn btn-sm" style="background:rgba(255,255,255,0.12);color:#fff;border-color:rgba(255,255,255,0.22);" onclick="document.getElementById('al-upload-input').click()">⬆ 上传本地素材</button>
          <button class="btn btn-sm" style="background:rgba(255,255,255,0.08);color:#e5dfd3;border-color:rgba(255,255,255,0.16);" onclick="openAssetDir()">📁 打开 11_素材中心</button>
          <button class="btn btn-sm" style="background:rgba(255,255,255,0.08);color:#e5dfd3;border-color:rgba(255,255,255,0.16);" onclick="refreshAssetLibrary()">🔄 重新扫描</button>
          <input type="file" id="al-upload-input" multiple style="display:none;" onchange="uploadAssetFiles(this.files,'${escapeHtml(uploadTargetCat)}')" />
        </div>
      </div>
      <div class="hero-kpis">
        <div class="hero-kpi"><div class="hero-kpi-val">${st.total}</div><div class="hero-kpi-lbl">素材总数</div></div>
        <div class="hero-kpi"><div class="hero-kpi-val" style="color:#fcd34d;">${st.llmCount}</div><div class="hero-kpi-lbl">大语言/AI模型</div></div>
        <div class="hero-kpi"><div class="hero-kpi-val" style="color:#93c5fd;">${st.openSourceCount}</div><div class="hero-kpi-lbl">开源素材</div></div>
        <div class="hero-kpi"><div class="hero-kpi-val" style="color:#86efac;">${st.selfCount}</div><div class="hero-kpi-lbl">自创沉淀</div></div>
        <div class="hero-kpi"><div class="hero-kpi-val" style="font-size:19px;">${formatBytes(st.totalBytes)}</div><div class="hero-kpi-lbl">本地占用</div></div>
      </div>
    </div>

    <!-- 7-Category Bento Strip -->
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(168px,1fr));gap:10px;margin-bottom:14px;">
      ${assetLibState.categories.map((c) => {
        const cnt = assetLibState.items.filter((x) => x.category === c.dir).length;
        const active = assetLibState.activeCat === c.dir;
        return `
          <div class="cat-card" style="${active ? `border-color:${c.color};box-shadow:0 0 0 2px ${c.color}22;` : ''}" onclick="selectAssetCat('${c.dir}')">
            <div class="cat-card-bar" style="background:${c.color};"></div>
            <div class="cat-card-top">
              <div class="cat-card-name"><span>${c.icon}</span><span>${c.name}</span></div>
              <div class="cat-card-num">${cnt}</div>
            </div>
            <div class="cat-card-sub" title="${escapeHtml(c.desc)}">${escapeHtml(c.desc)}</div>
          </div>
        `;
      }).join('')}
    </div>

    <!-- Filter & Search Bar -->
    <div class="pb-card" style="padding:11px 14px;margin-bottom:12px;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
        <div class="status-pills">
          <span class="pill ${assetLibState.activeCat === 'ALL' ? 'active' : ''}" onclick="selectAssetCat('ALL')">全部类别 (${assetLibState.items.length})</span>
          <span class="pill ${assetLibState.sourceFilter === 'ALL' ? 'active' : ''}" onclick="assetLibState.sourceFilter='ALL';assetLibState.limit=24;renderAssetLibraryView();">全部来源</span>
          <span class="pill ${assetLibState.sourceFilter === 'self' ? 'active' : ''}" onclick="assetLibState.sourceFilter='self';assetLibState.limit=24;renderAssetLibraryView();">✨ 自创</span>
          <span class="pill ${assetLibState.sourceFilter === 'opensource' ? 'active' : ''}" onclick="assetLibState.sourceFilter='opensource';assetLibState.limit=24;renderAssetLibraryView();">🌐 开源</span>
          <span class="pill ${assetLibState.sourceFilter === 'fav' ? 'active' : ''}" onclick="assetLibState.sourceFilter='fav';assetLibState.limit=24;renderAssetLibraryView();">⭐ 收藏</span>
        </div>
        <div style="display:flex;gap:8px;align-items:center;">
          <input type="text" class="input" style="width:230px;padding:5px 10px;font-size:12.5px;" placeholder="搜索名称 / 模型参数 / 协议 / 标签..." value="${escapeHtml(assetLibState.query)}" oninput="assetLibState.query=this.value;assetLibState.limit=24;renderAssetLibraryView();" />
          ${assetLibState.activeCat !== 'ALL' ? `<button class="btn btn-xs" onclick="openAssetDir('${escapeHtml(assetLibState.activeCat)}')">📁 打开此分类目录</button>` : ''}
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:9px;padding-top:9px;border-top:1px dashed var(--border);">
        <span style="font-size:12px;font-weight:600;color:var(--ink-2);">🏷️ 标签：</span>
        ${assetLibState.tags.length ? `
          <span class="tag-chip ${!assetLibState.activeTag ? 'active' : ''}" onclick="assetLibState.activeTag='';assetLibState.limit=24;renderAssetLibraryView();">全部</span>
          ${assetLibState.tags.map((t) => `<span class="tag-chip ${assetLibState.activeTag === t ? 'active' : ''}" onclick="toggleAssetTag('${escapeHtml(t)}')">#${escapeHtml(t)}</span>`).join('')}
        ` : '<span style="font-size:12px;color:var(--ink-3);">暂无标签，可在素材卡片点「✏️ 编辑」添加标签</span>'}
      </div>
    </div>

    <div class="wt-dropzone" style="margin-bottom:16px;padding:14px;"
      ondragover="event.preventDefault();this.classList.add('dragover')"
      ondragleave="this.classList.remove('dragover')"
      ondrop="handleAssetDrop(event,'${escapeHtml(uploadTargetCat)}')"
      onclick="document.getElementById('al-upload-input').click()">
      拖拽视频 / 音频 / 图片 / 模型文件到此处，将上传至 <code>11_素材中心/${escapeHtml(uploadTargetCat)}/</code>（大体积 LLM 权重建议直接放在原盘并用上方「＋ 登记大语言模型」索引路径，无需重复复制）
    </div>

    <!-- Asset Cards Grid -->
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px;">
      ${filtered.length ? filtered.slice(0, assetLibState.limit).map(renderAssetCard).join('') : '<div class="pb-empty" style="grid-column:1/-1;padding:40px;">当前筛选条件下暂无素材，点击上方上传文件或登记开源/大语言模型吧！</div>'}
    </div>
    ${filtered.length > assetLibState.limit ? `
      <div style="text-align:center;margin-top:18px;">
        <button class="btn btn-primary" onclick="assetLibState.limit+=24;renderAssetLibraryView();">加载更多素材（已显示 ${assetLibState.limit} / 共 ${filtered.length}）</button>
      </div>
    ` : ''}
  `;
}

function renderAssetCard(item) {
  const cat = assetLibState.categories.find((c) => c.dir === item.category) || { icon: '📦', name: item.category, color: '#57534e' };
  const src = SOURCE_LABELS[item.sourceType] || SOURCE_LABELS.opensource;
  let previewHtml = '';

  if (!item.isExternal && item.mediaType === 'image') {
    previewHtml = `
      <div class="pb-photo-img-wrap" style="aspect-ratio:16/9;" onclick="openAssetImageLightbox('${escapeHtml(item.relPath)}','${escapeHtml(item.title)}')">
        <img src="/api/assets-lib/thumb?path=${encodeURIComponent(item.relPath)}&w=480" loading="lazy" decoding="async" alt="${escapeHtml(item.title)}" />
      </div>
    `;
  } else if (!item.isExternal && item.mediaType === 'video') {
    previewHtml = `
      <div class="al-video-stage" style="position:relative;aspect-ratio:16/9;background:#171513;overflow:hidden;cursor:pointer;" onclick="mountAssetVideo(this,'${escapeHtml(item.relPath)}')">
        <img src="/api/assets-lib/thumb?path=${encodeURIComponent(item.relPath)}&w=480" loading="lazy" decoding="async" style="width:100%;height:100%;object-fit:cover;opacity:0.88;" onerror="this.style.display='none'" />
        <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,0.22);">
          <div style="width:46px;height:46px;border-radius:50%;background:rgba(28,25,23,0.8);color:#fff;display:flex;align-items:center;justify-content:center;font-size:18px;">▶</div>
        </div>
      </div>
    `;
  } else if (!item.isExternal && item.mediaType === 'audio') {
    previewHtml = `
      <div style="padding:14px 14px 6px;background:var(--surface-warm);border-bottom:1px solid var(--border);">
        <div style="font-size:12px;color:var(--ink-3);margin-bottom:6px;">🎵 音频试听</div>
        <audio controls preload="none" style="width:100%;height:34px;" src="/api/assets-lib/file?path=${encodeURIComponent(item.relPath)}"></audio>
      </div>
    `;
  } else {
    const iconBig = item.mediaType === 'llm' ? '🧠' : (item.mediaType === 'model3d' ? '🧊' : cat.icon);
    previewHtml = `
      <div style="padding:14px 16px;background:linear-gradient(135deg,#faf7f0,#f2ece1);border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;gap:10px;">
        <div style="display:flex;align-items:center;gap:10px;">
          <span style="font-size:28px;">${iconBig}</span>
          <div>
            <div style="font-size:11.5px;color:var(--ink-3);">${cat.name}${item.isExternal ? ' · 外部索引' : (item.isDir ? ' · 素材目录' : '')}</div>
            <div style="font-family:var(--font-mono);font-size:12px;font-weight:600;color:var(--ink);">${escapeHtml(item.specs || (item.ext ? item.ext.toUpperCase().slice(1) : 'ASSET'))}</div>
          </div>
        </div>
        ${item.size ? `<span class="id-badge">${formatBytes(item.size)}</span>` : ''}
      </div>
    `;
  }

  return `
    <div class="pb-photo-card" style="border-top:3px solid ${cat.color};">
      ${previewHtml}
      <div class="pb-photo-info" style="flex:1;display:flex;flex-direction:column;">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:6px;">
          <div style="font-weight:700;font-size:14px;word-break:break-word;">${escapeHtml(item.title)}</div>
          <button class="btn btn-xs btn-ghost" onclick="toggleAssetFavorite('${escapeHtml(item.id)}',${!item.favorite})" title="收藏/取消收藏">${item.favorite ? '⭐' : '☆'}</button>
        </div>
        <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-top:5px;">
          <span class="status-badge ${src.cls}">${src.label}</span>
          ${item.license ? `<span class="id-badge" style="font-size:10.5px;">📜 ${escapeHtml(item.license)}</span>` : ''}
          ${item.specs && (item.mediaType === 'image' || item.mediaType === 'video' || item.mediaType === 'audio') ? `<span class="id-badge" style="font-size:10.5px;">${escapeHtml(item.specs)}</span>` : ''}
        </div>
        ${item.note ? `<div style="font-size:12px;color:var(--ink-2);margin-top:6px;line-height:1.55;">${escapeHtml(item.note)}</div>` : ''}
        ${(item.tags || []).length ? `<div class="mini-tags">${item.tags.map((t) => `<span class="mini-tag" style="cursor:pointer;" onclick="toggleAssetTag('${escapeHtml(t)}')">#${escapeHtml(t)}</span>`).join('')}</div>` : ''}
        <div style="display:flex;justify-content:flex-end;gap:5px;flex-wrap:wrap;margin-top:auto;padding-top:10px;">
          ${item.sourceUrl ? `<a class="btn btn-xs btn-cobalt" href="${escapeHtml(item.sourceUrl)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">🌐 来源</a>` : ''}
          ${item.localPath ? `<button class="btn btn-xs" onclick="copyAssetPath('${escapeHtml(item.localPath.replace(/\\/g, '\\\\'))}')" title="复制本地绝对路径">📋 路径</button>` : ''}
          ${(item.relPath || item.localPath) ? `<button class="btn btn-xs" onclick="openAssetItem('${escapeHtml(item.relPath)}','${escapeHtml(item.localPath.replace(/\\/g, '\\\\'))}')">📁 定位</button>` : ''}
          <button class="btn btn-xs" onclick="openAssetEditModal('${escapeHtml(item.id)}')">✏️ 编辑</button>
          <button class="btn btn-xs btn-danger" onclick="deleteAssetItem('${escapeHtml(item.id)}','${escapeHtml(item.title)}')">删除</button>
        </div>
      </div>
    </div>
  `;
}

function selectAssetCat(catDir) {
  assetLibState.activeCat = assetLibState.activeCat === catDir && catDir !== 'ALL' ? 'ALL' : catDir;
  assetLibState.limit = 24;
  renderAssetLibraryView();
}

function toggleAssetTag(tag) {
  assetLibState.activeTag = assetLibState.activeTag === tag ? '' : tag;
  assetLibState.limit = 24;
  renderAssetLibraryView();
}

async function refreshAssetLibrary() {
  await loadAssetLibrary(true);
  renderAssetLibraryView();
  showToast('已重新扫描 11_素材中心');
}

function mountAssetVideo(el, relPath) {
  const wrap = el.closest('.al-video-stage');
  if (!wrap) return;
  wrap.innerHTML = `<video controls autoplay style="width:100%;height:100%;background:#111;" src="/api/assets-lib/file?path=${encodeURIComponent(relPath)}"></video>`;
}

function openAssetImageLightbox(relPath, title) {
  const modal = document.getElementById('pb-lightbox-modal');
  pbState.lightboxPhoto = '';
  document.getElementById('pb-lb-img').src = `/api/assets-lib/file?path=${encodeURIComponent(relPath)}`;
  document.getElementById('pb-lb-title').textContent = `🖼️ ${title}`;
  document.getElementById('pb-lb-meta').textContent = `11_素材中心/${relPath}`;
  modal.classList.add('open');
}

async function handleAssetDrop(event, catDir) {
  event.preventDefault();
  event.currentTarget.classList.remove('dragover');
  await uploadAssetFiles(event.dataTransfer.files, catDir);
}

async function uploadAssetFiles(fileList, catDir) {
  if (!fileList || !fileList.length) return;
  showToast(`正在上传 ${fileList.length} 个素材到 ${catDir}...`);
  let lastData = null;
  for (const file of fileList) {
    const resp = await fetch(`/api/assets-lib/upload-raw?category=${encodeURIComponent(catDir)}&filename=${encodeURIComponent(file.name)}`, {
      method: 'POST',
      body: file
    });
    if (resp.ok) lastData = await resp.json();
    else showToast(`上传 ${file.name} 失败`);
  }
  if (lastData) applyAssetLibData(lastData);
  else await loadAssetLibrary(true);
  renderAssetLibraryView();
  showToast(`已上传 ${fileList.length} 个素材！`);
}

function openAssetExternalModal() {
  const sel = document.getElementById('ae-category');
  sel.innerHTML = assetLibState.categories.map((c) => `<option value="${c.dir}">${c.icon} ${c.name}</option>`).join('');
  sel.value = assetLibState.activeCat !== 'ALL' ? assetLibState.activeCat : '05_大语言与AI模型';
  document.getElementById('ae-title').value = '';
  document.getElementById('ae-source-type').value = 'opensource';
  document.getElementById('ae-specs').value = '';
  document.getElementById('ae-license').value = '';
  document.getElementById('ae-url').value = '';
  document.getElementById('ae-local-path').value = '';
  document.getElementById('ae-tags').value = '';
  document.getElementById('ae-note').value = '';
  document.getElementById('asset-external-modal').classList.add('open');
}

async function submitAssetExternal() {
  const title = document.getElementById('ae-title').value.trim();
  if (!title) return alert('请填写素材或模型名称');
  try {
    const res = await api('/api/assets-lib/external', {
      method: 'POST',
      body: JSON.stringify({
        category: document.getElementById('ae-category').value,
        title,
        sourceType: document.getElementById('ae-source-type').value,
        specs: document.getElementById('ae-specs').value.trim(),
        license: document.getElementById('ae-license').value.trim(),
        sourceUrl: document.getElementById('ae-url').value.trim(),
        localPath: document.getElementById('ae-local-path').value.trim(),
        tags: document.getElementById('ae-tags').value.split(/[,，]/).map((s) => s.trim()).filter(Boolean),
        note: document.getElementById('ae-note').value.trim()
      })
    });
    applyAssetLibData(res);
    document.getElementById('asset-external-modal').classList.remove('open');
    renderAssetLibraryView();
    showToast(`已登记素材：${title}`);
  } catch (err) {
    alert(err.message);
  }
}

function openAssetEditModal(id) {
  const item = assetLibState.items.find((x) => x.id === id);
  if (!item) return;
  assetLibState.editingId = id;
  document.getElementById('amed-title').value = item.title || '';
  document.getElementById('amed-source-type').value = item.sourceType || 'opensource';
  document.getElementById('amed-specs').value = item.specs || '';
  document.getElementById('amed-license').value = item.license || '';
  document.getElementById('amed-url').value = item.sourceUrl || '';
  document.getElementById('amed-local-path').value = item.localPath || '';
  document.getElementById('amed-local-path').disabled = !item.isExternal;
  document.getElementById('amed-tags').value = (item.tags || []).join(', ');
  document.getElementById('amed-note').value = item.note || '';
  document.getElementById('asset-edit-modal').classList.add('open');
}

async function submitAssetEdit() {
  if (!assetLibState.editingId) return;
  try {
    const res = await api('/api/assets-lib/meta', {
      method: 'PATCH',
      body: JSON.stringify({
        id: assetLibState.editingId,
        title: document.getElementById('amed-title').value.trim(),
        sourceType: document.getElementById('amed-source-type').value,
        specs: document.getElementById('amed-specs').value.trim(),
        license: document.getElementById('amed-license').value.trim(),
        sourceUrl: document.getElementById('amed-url').value.trim(),
        localPath: document.getElementById('amed-local-path').value.trim(),
        tags: document.getElementById('amed-tags').value.split(/[,，]/).map((s) => s.trim()).filter(Boolean),
        note: document.getElementById('amed-note').value.trim()
      })
    });
    applyAssetLibData(res);
    document.getElementById('asset-edit-modal').classList.remove('open');
    renderAssetLibraryView();
    showToast('已更新素材元数据');
  } catch (err) {
    alert(err.message);
  }
}

async function toggleAssetFavorite(id, fav) {
  const res = await api('/api/assets-lib/meta', {
    method: 'PATCH',
    body: JSON.stringify({ id, favorite: fav })
  });
  applyAssetLibData(res);
  renderAssetLibraryView();
}

async function deleteAssetItem(id, title) {
  const isLocal = id.startsWith('local:');
  if (!confirm(`确定删除${isLocal ? '本地文件/目录' : '外部索引'}「${title}」吗？`)) return;
  const res = await api(`/api/assets-lib/item?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
  applyAssetLibData(res);
  renderAssetLibraryView();
  showToast('已删除素材');
}

async function openAssetDir(relPath = '') {
  try {
    const res = await api('/api/assets-lib/open', { method: 'POST', body: JSON.stringify({ relPath }) });
    showToast(`已打开：${res.path}`);
  } catch (err) {
    showToast('打开失败：' + err.message);
  }
}

async function openAssetItem(relPath, localPath) {
  try {
    const res = await api('/api/assets-lib/open', {
      method: 'POST',
      body: JSON.stringify({ relPath, localPath, reveal: true })
    });
    showToast(`已定位：${res.path}`);
  } catch (err) {
    showToast('打开失败：' + err.message);
  }
}

async function copyAssetPath(p) {
  try {
    await navigator.clipboard.writeText(p);
    showToast('已复制本地路径！');
  } catch {
    prompt('请复制路径：', p);
  }
}
