// ==================== PERSONAL BOARD (00_个人看板) ====================
// Scientific 6-Dimension Personal Profile & Media Showcase
// Frameworks: Self-Concept & Big Five, PERMA Well-Being, Flow Theory, Autobiographical Memory

const pbState = {
  loaded: false,
  profile: null,
  photos: [],
  videos: [],
  photoAlbums: [],
  videoAlbums: [],
  photoTags: [],
  videoTags: [],
  favoriteFiles: [],
  readme: '',
  dir: '',
  activeTab: 'overview', // overview | favorites | identity | culture | aesthetics | media | vitality | connections
  cultureFilter: 'ALL',
  aestheticsFilter: 'ALL',
  mediaFilter: 'photos', // photos | videos
  mediaAlbum: 'ALL', // ALL | __UNCAT__ | <albumName>
  mediaTag: '',
  mediaQuery: '',
  mediaLimit: 24,
  editingMediaRelPath: '',
  favFilter: 'ALL',
  favTag: '',
  favQuery: '',
  lightboxPhoto: null
};

const FAVORITE_KINDS = {
  article: { label: '文章', icon: '📄', color: '#1e6b52' },
  website: { label: '网站链接', icon: '🌐', color: '#255c99' },
  video: { label: '视频链接', icon: '🎬', color: '#c84b31' },
  file: { label: '文件', icon: '📎', color: '#b4690e' }
};

const BROWSER_PREVIEW_EXTS = new Set([
  '.pdf', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.avif',
  '.mp4', '.webm', '.mov', '.mp3', '.wav', '.txt', '.md', '.json', '.html', '.htm', '.csv'
]);

const CULTURE_KINDS = {
  book: { label: '书籍', icon: '📖', color: '#255c99' },
  movie: { label: '影视/纪录片', icon: '🎬', color: '#c84b31' },
  podcast: { label: '播客/音频', icon: '🎙️', color: '#7c3aed' },
  article: { label: '文章/论文', icon: '📄', color: '#1e6b52' },
  quote: { label: '金句/格言', icon: '❝', color: '#b4690e' }
};

const AESTHETIC_DOMAINS = {
  music: { label: '音乐/歌单', icon: '🎵' },
  visual: { label: '视觉与美学', icon: '🎨' },
  food: { label: '美食与饮品', icon: '☕' },
  travel: { label: '旅行与城市', icon: '🗺️' },
  gear: { label: '日常好物', icon: '🎒' },
  like: { label: '偏爱清单', icon: '❤️' },
  dislike: { label: '雷区/不喜欢', icon: '🚫' }
};

const VITALITY_KINDS = {
  flow: { label: '心流活动', icon: '🌊', desc: '忘我投入、越做越有能量的事' },
  recharge: { label: '充电方式', icon: '🔋', desc: '疲惫时快速恢复精力的习惯' },
  sport: { label: '运动与体能', icon: '🏃', desc: '长期坚持的身体锻炼' },
  reset: { label: '低谷调节', icon: '🧘', desc: '情绪低落或卡壳时的重启动作' }
};

const PERSONALITY_SECTIONS = [
  { key: 'drivers', label: '核心驱动力与价值权重', icon: '🎯', color: '#255c99', desc: '决定长期选择与硬约束的底层动机' },
  { key: 'assumptions', label: '暴露出的隐性假设', icon: '🔍', color: '#b4690e', desc: '潜意识里默认成立、但值得审视的前提' },
  { key: 'tensions', label: '思维盲区与内在张力', icon: '⚡', color: '#c84b31', desc: '理智与行为之间的摩擦与惯性逃避点' },
  { key: 'insights', label: '可沉淀的深层自我认知', icon: '💎', color: '#1e6b52', desc: '可直接作为 AI 协作上下文的第一人称准则' }
];

async function loadPersonalBoard(force = false) {
  if (pbState.loaded && !force) return;
  const data = await api('/api/personal');
  pbState.profile = data.profile;
  pbState.photos = data.photos || [];
  pbState.videos = data.videos || [];
  pbState.photoAlbums = data.photoAlbums || [];
  pbState.videoAlbums = data.videoAlbums || [];
  pbState.photoTags = data.photoTags || [];
  pbState.videoTags = data.videoTags || [];
  pbState.favoriteFiles = data.favoriteFiles || [];
  pbState.readme = data.readme || '';
  pbState.dir = data.dir || '';
  pbState.loaded = true;
}

function getAllFavorites() {
  const saved = Array.isArray(pbState.profile?.favorites) ? pbState.profile.favorites : [];
  const indexedPaths = new Set(saved.map((f) => f.filePath).filter(Boolean));
  const autoItems = (pbState.favoriteFiles || [])
    .filter((f) => !indexedPaths.has(f.relPath))
    .map((f) => ({
      id: 'auto_' + encodeURIComponent(f.relPath),
      kind: 'file',
      title: f.name.replace(/\.[^.]+$/, '') || f.name,
      url: '',
      filePath: f.relPath,
      isLocalUpload: true,
      isAutoScanned: true,
      fileSize: f.size,
      fileExt: f.ext,
      note: '',
      tags: [],
      pinned: false,
      createdAt: f.mtime
    }));
  return [...saved, ...autoItems].sort((a, b) => {
    if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });
}

async function renderPersonalBoardView() {
  const root = document.getElementById('personal-board-view');
  if (!root) return;
  if (!pbState.loaded) {
    root.innerHTML = '<div style="padding:48px;text-align:center;color:var(--ink-3);">正在加载个人看板档案...</div>';
    try {
      await loadPersonalBoard(true);
    } catch (err) {
      root.innerHTML = `<div style="padding:36px;text-align:center;color:var(--danger);">加载个人看板失败：${escapeHtml(err.message)}<br/><small>如果刚升级代码，请重启本地服务。</small></div>`;
      return;
    }
  }

  const p = pbState.profile;
  const id = p.identity || {};
  const avatarUrl = id.avatar ? `/api/personal/media?path=${encodeURIComponent(id.avatar)}&t=${Date.now()}` : '';

  const pluginTabs = (window.WP?.plugins?.getPersonalTabPlugins?.() || []).map((pl) => ({
    id: `plugin:${pl.id}`,
    pluginId: pl.id,
    label: pl.personalTab.label || `${pl.icon || '🧩'} ${pl.name}`
  }));

  const tabs = [
    { id: 'overview', label: '◈ 全景总览' },
    { id: 'favorites', label: `⭐ 我的收藏 (${getAllFavorites().length})` },
    { id: 'identity', label: '🧭 身份与价值观' },
    { id: 'culture', label: `📚 精神食粮 (${(p.culture || []).length})` },
    { id: 'aesthetics', label: `🎨 审美与喜好 (${(p.aesthetics || []).length})` },
    { id: 'media', label: `🎞️ 时光影像 (${pbState.photos.length + pbState.videos.length})` },
    ...pluginTabs,
    { id: 'vitality', label: `⚡ 心流与能量 (${(p.vitality || []).length})` },
    { id: 'connections', label: `🌟 关系与高光 (${(p.connections || []).length})` }
  ];

  root.innerHTML = `
    <div class="pb-hero">
      <div class="pb-hero-main">
        <div class="pb-avatar-wrap" onclick="document.getElementById('pb-avatar-input').click()" title="点击更换头像">
          ${avatarUrl
            ? `<img src="${avatarUrl}" alt="avatar" />`
            : `<span style="font-family:var(--font-display);font-size:34px;font-weight:700;">${escapeHtml((id.name || '我').slice(0, 1))}</span>`}
          <div class="pb-avatar-mask">更换头像</div>
          <input type="file" id="pb-avatar-input" accept="image/*" style="display:none;" onchange="uploadPersonalAvatar(this.files[0])" />
        </div>
        <div class="pb-hero-info">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <h2 class="pb-name">${escapeHtml(id.name || '我的个人档案')}</h2>
            ${id.mbti ? `<span class="pb-pill-dark">${escapeHtml(id.mbti)}</span>` : ''}
            ${id.location ? `<span class="pb-pill-dark">📍 ${escapeHtml(id.location)}</span>` : ''}
          </div>
          <div class="pb-handle">${escapeHtml(id.handle || '')}</div>
          <div class="pb-motto">“${escapeHtml(id.motto || '保持好奇，持续创造，认真生活。')}”</div>
          <div class="pb-bio">${escapeHtml(id.bio || '')}</div>
          <div class="pb-tags">
            ${(id.tags || []).map((t) => `<span class="pb-tag">#${escapeHtml(t)}</span>`).join('')}
          </div>
        </div>
      </div>

      <div class="pb-hero-right">
        <div class="pb-radar-box">
          ${renderBigFiveRadarSvg(id.bigFive || {})}
          <div style="font-size:11px;color:#c8bfb2;text-align:center;margin-top:2px;">大五人格画像 (Big Five)</div>
        </div>
        <div class="pb-hero-actions">
          <button class="btn btn-sm btn-primary" onclick="switchPersonalTab('identity')">✏️ 编辑名片与人格</button>
          <button class="btn btn-sm" style="background:rgba(255,255,255,0.12);color:#fff;border-color:rgba(255,255,255,0.22);" onclick="copyPersonalManual()">📋 复制个人说明书给 AI</button>
          <button class="btn btn-sm" style="background:rgba(255,255,255,0.08);color:#e5dfd3;border-color:rgba(255,255,255,0.16);" onclick="openPersonalDir()">📁 打开 00_个人看板</button>
        </div>
      </div>
    </div>

    <div class="pb-tabs-bar">
      <div class="pb-tabs">
        ${tabs.map((t) => `<button class="ws-tab ${pbState.activeTab === t.id ? 'active' : ''}" onclick="switchPersonalTab('${t.id}')" ${t.pluginId ? `onmouseenter="window.WP?.plugins?.prefetchPersonalTab('${escapeHtml(t.pluginId)}')"` : ''}>${escapeHtml(t.label)}</button>`).join('')}
      </div>
      <button class="btn btn-xs" onclick="refreshPersonalBoard()">🔄 重新扫描本地媒体</button>
    </div>

    <div id="pb-tab-body">${renderPersonalTabBody()}</div>
  `;

  if (String(pbState.activeTab || '').startsWith('plugin:')) {
    const pid = pbState.activeTab.slice('plugin:'.length);
    const hostEl = document.getElementById('pb-plugin-tab-host');
    if (hostEl && window.WP?.plugins?.mountPersonalTab) {
      window.WP.plugins.mountPersonalTab(pid, hostEl);
    }
  } else {
    window.WP?.plugins?.unmountPersonalTab?.();
  }
}

function switchPersonalTab(tabId) {
  if (pbState.activeTab !== tabId && String(pbState.activeTab || '').startsWith('plugin:')) {
    window.WP?.plugins?.unmountPersonalTab?.();
  }
  pbState.activeTab = tabId;
  renderPersonalBoardView();
}

window.openPersonalPluginTab = function openPersonalPluginTab(pluginId) {
  pbState.activeTab = `plugin:${pluginId}`;
  if (window.selectedCategory !== '__PERSONAL__') {
    window.selectCategory('__PERSONAL__');
  } else {
    renderPersonalBoardView();
  }
};

async function refreshPersonalBoard() {
  await loadPersonalBoard(true);
  renderPersonalBoardView();
  showToast('已同步 00_个人看板 本地档案与媒体');
}

function renderBigFiveRadarSvg(bf) {
  const dims = [
    { key: 'openness', label: '开放' },
    { key: 'conscientiousness', label: '尽责' },
    { key: 'extraversion', label: '外向' },
    { key: 'agreeableness', label: '宜人' },
    { key: 'stability', label: '稳定' }
  ];
  const cx = 78, cy = 74, r = 48;
  const pt = (idx, ratio) => {
    const angle = (-Math.PI / 2) + (idx * 2 * Math.PI) / dims.length;
    return [cx + Math.cos(angle) * r * ratio, cy + Math.sin(angle) * r * ratio];
  };
  const rings = [0.33, 0.66, 1].map((ratio) => {
    const pts = dims.map((_, i) => pt(i, ratio).map((n) => n.toFixed(1)).join(',')).join(' ');
    return `<polygon points="${pts}" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="1" />`;
  }).join('');
  const axes = dims.map((d, i) => {
    const [x, y] = pt(i, 1);
    const [lx, ly] = pt(i, 1.32);
    return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="rgba(255,255,255,0.14)" stroke-width="1" />` +
      `<text x="${lx.toFixed(1)}" y="${(ly + 3).toFixed(1)}" text-anchor="middle" fill="#dfd8cc" font-size="10">${d.label}</text>`;
  }).join('');
  const dataPts = dims.map((d, i) => {
    const val = Math.max(5, Math.min(100, Number(bf[d.key] ?? 50))) / 100;
    return pt(i, val).map((n) => n.toFixed(1)).join(',');
  }).join(' ');

  return `
    <svg width="156" height="148" viewBox="0 0 156 148">
      ${rings}
      ${axes}
      <polygon points="${dataPts}" fill="rgba(200, 75, 49, 0.36)" stroke="#f59e0b" stroke-width="1.8" />
    </svg>
  `;
}

function renderPersonalTabBody() {
  if (String(pbState.activeTab || '').startsWith('plugin:')) {
    return '<div id="pb-plugin-tab-host"></div>';
  }
  switch (pbState.activeTab) {
    case 'favorites': return renderPbFavoritesTab();
    case 'identity': return renderPbIdentityTab();
    case 'culture': return renderPbCultureTab();
    case 'aesthetics': return renderPbAestheticsTab();
    case 'media': return renderPbMediaTab();
    case 'vitality': return renderPbVitalityTab();
    case 'connections': return renderPbConnectionsTab();
    default: return renderPbOverviewTab();
  }
}

// ---------- TAB 0: OVERVIEW BENTO ----------
function renderPbOverviewTab() {
  const p = pbState.profile;
  const id = p.identity || {};
  const books = (p.culture || []).slice(0, 6);
  const aes = (p.aesthetics || []).slice(0, 8);
  const vit = (p.vitality || []).slice(0, 6);
  const conns = (p.connections || []).slice(0, 5);
  const favs = getAllFavorites().slice(0, 6);
  const recentPhotos = pbState.photos.slice(0, 6);

  return `
    <div class="pb-bento-grid">
      <div class="pb-card">
        <div class="pb-card-head">
          <span>🧭 核心价值观与人生原则</span>
          <button class="btn btn-xs btn-ghost" onclick="switchPersonalTab('identity')">编辑 →</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:7px;">
          ${(id.values || []).length
            ? id.values.map((v, i) => `<div class="pb-value-row"><span class="pb-num">0${i + 1}</span><span>${escapeHtml(v)}</span></div>`).join('')
            : '<div class="pb-empty">暂无核心价值观，点击右上角编辑</div>'}
        </div>
      </div>

      <div class="pb-card">
        <div class="pb-card-head">
          <span>📚 精神食粮精选（书 / 影 / 金句）</span>
          <button class="btn btn-xs btn-ghost" onclick="switchPersonalTab('culture')">全部 (${(p.culture || []).length}) →</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:7px;">
          ${books.length ? books.map((c) => {
            const meta = CULTURE_KINDS[c.kind] || CULTURE_KINDS.book;
            return `
              <div class="pb-mini-row">
                <span>${meta.icon} <strong>${escapeHtml(c.title)}</strong>${c.creator ? ` <span style="color:var(--ink-3);">· ${escapeHtml(c.creator)}</span>` : ''}</span>
                <span style="color:var(--ochre);font-size:12px;">${c.rating ? '★'.repeat(c.rating) : ''}</span>
              </div>
            `;
          }).join('') : '<div class="pb-empty">还没有记录喜欢的书籍、影视或金句，去「精神食粮」添加吧</div>'}
        </div>
      </div>

      <div class="pb-card">
        <div class="pb-card-head">
          <span>🎨 审美与个人喜好</span>
          <button class="btn btn-xs btn-ghost" onclick="switchPersonalTab('aesthetics')">全部 (${(p.aesthetics || []).length}) →</button>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:7px;">
          ${aes.length ? aes.map((a) => {
            const d = AESTHETIC_DOMAINS[a.domain] || AESTHETIC_DOMAINS.like;
            return `<span class="pb-aes-chip ${a.domain === 'dislike' ? 'dislike' : ''}">${d.icon} ${escapeHtml(a.title)}</span>`;
          }).join('') : '<div class="pb-empty">记录你喜欢的音乐、食物、城市、日常好物或雷区</div>'}
        </div>
      </div>

      <div class="pb-card">
        <div class="pb-card-head">
          <span>⚡ 心流与能量来源</span>
          <button class="btn btn-xs btn-ghost" onclick="switchPersonalTab('vitality')">全部 (${(p.vitality || []).length}) →</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:7px;">
          ${vit.length ? vit.map((v) => {
            const m = VITALITY_KINDS[v.kind] || VITALITY_KINDS.flow;
            return `<div class="pb-mini-row"><span>${m.icon} <strong>${escapeHtml(v.title)}</strong></span><span style="font-size:11.5px;color:var(--ink-3);">${escapeHtml(v.frequency || m.label)}</span></div>`;
          }).join('') : '<div class="pb-empty">记录让你进入心流的活动和日常充电习惯</div>'}
        </div>
      </div>
    </div>

    ${renderPbDossierOverviewCard(p.dossier || {})}

    ${renderPbPersonalityOverviewCard(p.personalityAnalysis || {})}

    <div class="pb-card" style="margin-top:14px;">
      <div class="pb-card-head">
        <span>⭐ 我的收藏精选（文章 / 网站 / 视频 / 文件）</span>
        <button class="btn btn-xs btn-primary" onclick="switchPersonalTab('favorites')">全部收藏 (${getAllFavorites().length}) →</button>
      </div>
      ${favs.length ? `
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:10px;">
          ${favs.map((f) => {
            const m = FAVORITE_KINDS[f.kind] || FAVORITE_KINDS.website;
            const host = extractFavHost(f.url);
            return `
              <div class="pb-mini-row" style="align-items:flex-start;cursor:pointer;" onclick="openPbFavoriteItem('${escapeHtml(f.id)}')">
                <div style="min-width:0;flex:1;">
                  <div style="display:flex;align-items:center;gap:6px;margin-bottom:2px;">
                    <span>${f.pinned ? '⭐' : m.icon}</span>
                    <strong style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(f.title)}</strong>
                  </div>
                  <div style="font-size:11.5px;color:var(--ink-3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                    ${escapeHtml(host || f.filePath || f.note || m.label)}
                  </div>
                </div>
                <span class="id-badge" style="flex-shrink:0;">${m.label}</span>
              </div>
            `;
          }).join('')}
        </div>
      ` : '<div class="pb-empty">还没有收藏内容，去「我的收藏」保存你喜欢的文章、网站链接、视频链接或本地文件吧！</div>'}
    </div>

    <div class="pb-card" style="margin-top:14px;">
      <div class="pb-card-head">
        <span>🎞️ 时光影像精选（照片 ${pbState.photos.length} · 视频 ${pbState.videos.length}）</span>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${pbState.photos.length ? `<button class="btn btn-xs btn-3d-showcase" onclick="launchPhotoShowcase3D('', 'ALL')">✨ 3D 沉浸展示</button>` : ''}
          <button class="btn btn-xs btn-primary" onclick="switchPersonalTab('media')">进入影像画廊 / 上传 →</button>
        </div>
      </div>
      ${recentPhotos.length ? `
        <div class="pb-photo-strip">
          ${recentPhotos.map((ph) => `
            <div class="pb-photo-thumb" onclick="openPhotoLightbox('${escapeHtml(ph.relPath)}')">
              <img src="/api/personal/thumb?path=${encodeURIComponent(ph.relPath)}&w=360" loading="lazy" decoding="async" alt="${escapeHtml(ph.title)}" />
              <div class="pb-photo-cap">${escapeHtml(ph.title)}</div>
            </div>
          `).join('')}
        </div>
      ` : '<div class="pb-empty">暂无照片，可在「时光影像」拖拽上传，或直接把照片/视频放入 <code>00_个人看板/photos</code> 和 <code>videos</code> 目录。</div>'}
    </div>

    <div class="pb-card" style="margin-top:14px;">
      <div class="pb-card-head">
        <span>🌟 人生高光与重要连接</span>
        <button class="btn btn-xs btn-ghost" onclick="switchPersonalTab('connections')">全部 (${(p.connections || []).length}) →</button>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px;">
        ${conns.length ? conns.map((c) => `
          <div class="pb-milestone-mini">
            <div style="font-family:var(--font-mono);font-size:11.5px;color:var(--accent);font-weight:700;">${escapeHtml(c.year || (c.kind === 'person' ? '重要的人' : '高光时刻'))}</div>
            <div style="font-weight:600;margin:2px 0;">${escapeHtml(c.title)}</div>
            <div style="font-size:12px;color:var(--ink-2);">${escapeHtml(c.note || c.role || '')}</div>
          </div>
        `).join('') : '<div class="pb-empty">记录人生重要节点、里程碑和影响深远的人</div>'}
      </div>
    </div>
  `;
}

// ---------- TAB: MY FAVORITES (我的收藏) ----------
function formatFavBytes(bytes) {
  const n = Number(bytes || 0);
  if (!n) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function extractFavHost(urlStr) {
  if (!urlStr) return '';
  try {
    return new URL(urlStr).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function autoDetectFavKind(val) {
  const s = String(val || '').trim();
  const sel = document.getElementById('pb-f-kind');
  if (!s || !sel || sel.dataset.userLocked === '1') return;
  const lower = s.toLowerCase();
  if (/^[a-z]:[\\/]|^\/|^\\\\/.test(s) || /^favorites\//i.test(s)) {
    sel.value = 'file';
  } else if (/bilibili\.com|b23\.tv|youtube\.com|youtu\.be|douyin\.com|v\.qq\.com|vimeo\.com|ixigua\.com|tiktok\.com/.test(lower)) {
    sel.value = 'video';
  } else if (/mp\.weixin\.qq\.com|zhuanlan\.zhihu\.com|juejin\.cn|medium\.com|substack\.com|sspai\.com|ruanyifeng\.com|blog\.|\/posts\/|\/article/.test(lower)) {
    sel.value = 'article';
  } else if (/^https?:\/\//.test(lower)) {
    sel.value = 'website';
  }
}

function renderPbFavoritesTab() {
  const all = getAllFavorites();
  const pinnedCount = all.filter((x) => x.pinned).length;
  const tagCounts = new Map();
  for (const f of all) {
    for (const t of (f.tags || [])) {
      tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
    }
  }
  const topTags = Array.from(tagCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 16);

  return `
    <div class="pb-card" style="margin-bottom:14px;">
      <div class="pb-card-head">
        <span>＋ 添加到我的收藏（文章 / 网站链接 / 视频链接 / 文件）</span>
        <button class="btn btn-xs" onclick="openPbFavoritesDir()">📁 打开本地收藏文件夹</button>
      </div>
      <div style="display:grid;grid-template-columns:130px 1.2fr 1.6fr;gap:8px;margin-bottom:8px;">
        <select class="select" id="pb-f-kind" onchange="this.dataset.userLocked='1'">
          ${Object.entries(FAVORITE_KINDS).map(([k, v]) => `<option value="${k}">${v.icon} ${v.label}</option>`).join('')}
        </select>
        <input class="input" id="pb-f-title" placeholder="标题（留空则自动从链接/文件名提取）" />
        <input class="input" id="pb-f-target" placeholder="粘贴链接 https://... 或本地文件路径 D:\\..." oninput="autoDetectFavKind(this.value)" />
      </div>
      <div style="display:grid;grid-template-columns:1.5fr 1fr auto;gap:8px;margin-bottom:10px;">
        <input class="input" id="pb-f-note" placeholder="收藏理由 / 内容摘要 / 个人备注..." />
        <input class="input" id="pb-f-tags" placeholder="标签（逗号分隔，如 AI, 效率, 必看）" />
        <button class="btn btn-primary" onclick="addPbFavorite()">＋ 加入收藏</button>
      </div>
      <div class="pb-fav-drop"
        ondragover="event.preventDefault();this.classList.add('dragover')"
        ondragleave="this.classList.remove('dragover')"
        ondrop="handlePbFavoriteDrop(event)"
        onclick="document.getElementById('pb-fav-file-input').click()">
        📎 拖拽任意文件（PDF / Markdown / Office 文档 / 图片 / 压缩包等）到此处上传收藏，或点击选择文件（自动保存到 <code>00_个人看板/favorites/</code>）
        <input type="file" id="pb-fav-file-input" multiple style="display:none;" onchange="uploadPbFavoriteFiles(this.files)" />
      </div>
    </div>

    <div class="pb-fav-toolbar">
      <div class="status-pills">
        <span class="pill ${pbState.favFilter === 'ALL' ? 'active' : ''}" onclick="pbState.favFilter='ALL';renderPersonalBoardView();">全部 (${all.length})</span>
        <span class="pill ${pbState.favFilter === 'PINNED' ? 'active' : ''}" onclick="pbState.favFilter='PINNED';renderPersonalBoardView();">⭐ 置顶 (${pinnedCount})</span>
        ${Object.entries(FAVORITE_KINDS).map(([k, v]) => {
          const cnt = all.filter((x) => x.kind === k).length;
          return `<span class="pill ${pbState.favFilter === k ? 'active' : ''}" onclick="pbState.favFilter='${k}';renderPersonalBoardView();">${v.icon} ${v.label} (${cnt})</span>`;
        }).join('')}
      </div>
      <input class="input pb-fav-search" id="pb-fav-search" value="${escapeHtml(pbState.favQuery || '')}" placeholder="🔍 搜索标题、链接、备注或标签..." oninput="onPbFavSearchInput(this.value)" />
    </div>

    ${topTags.length ? `
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:12px;">
        <span style="font-size:11.5px;color:var(--ink-3);">标签筛选：</span>
        ${pbState.favTag ? `<span class="tag-chip active" onclick="pbState.favTag='';renderPersonalBoardView();">#${escapeHtml(pbState.favTag)} ✕</span>` : ''}
        ${topTags.filter(([t]) => t !== pbState.favTag).map(([t, cnt]) => `<span class="tag-chip" onclick="setPbFavTag('${encodeURIComponent(t)}')">#${escapeHtml(t)} (${cnt})</span>`).join('')}
      </div>
    ` : ''}

    <div id="pb-fav-list-wrap">${renderPbFavoritesListHtml()}</div>
  `;
}

function onPbFavSearchInput(val) {
  pbState.favQuery = val;
  const wrap = document.getElementById('pb-fav-list-wrap');
  if (wrap) wrap.innerHTML = renderPbFavoritesListHtml();
}

function renderPbFavoritesListHtml() {
  const q = String(pbState.favQuery || '').trim().toLowerCase();
  const list = getAllFavorites().filter((f) => {
    if (pbState.favFilter === 'PINNED' && !f.pinned) return false;
    if (pbState.favFilter !== 'ALL' && pbState.favFilter !== 'PINNED' && f.kind !== pbState.favFilter) return false;
    if (pbState.favTag && !(f.tags || []).includes(pbState.favTag)) return false;
    if (q) {
      const hay = `${f.title || ''} ${f.url || ''} ${f.filePath || ''} ${f.note || ''} ${(f.tags || []).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (!list.length) {
    return '<div class="pb-empty" style="background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);">暂无符合条件的收藏记录，快添加你喜欢的文章、网站、视频或文件吧！</div>';
  }

  return `
    <div class="pb-card-grid">
      ${list.map((f) => {
        const m = FAVORITE_KINDS[f.kind] || FAVORITE_KINDS.website;
        const host = extractFavHost(f.url);
        const ext = (f.fileExt || (f.filePath ? (f.filePath.match(/\.[^./\\]+$/) || [''])[0].toLowerCase() : '')).toLowerCase();
        const isUploaded = Boolean(f.filePath && f.filePath.startsWith('favorites/'));
        const canBrowserPreview = isUploaded && BROWSER_PREVIEW_EXTS.has(ext);
        const sizeLabel = formatFavBytes(f.fileSize);
        const dateStr = f.createdAt ? String(f.createdAt).slice(0, 10) : '';
        return `
          <div class="pb-fav-card ${f.pinned ? 'pinned' : ''}" style="border-top:3px solid ${m.color};">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
              <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;min-width:0;">
                <span class="id-badge">${m.icon} ${m.label}</span>
                ${host ? `<span class="mini-tag" style="font-family:var(--font-mono);">${escapeHtml(host)}</span>` : ''}
                ${ext ? `<span class="mini-tag" style="font-family:var(--font-mono);">${escapeHtml(ext.toUpperCase())}${sizeLabel ? ' · ' + sizeLabel : ''}</span>` : ''}
                ${f.isAutoScanned ? '<span class="mini-tag" style="background:var(--ochre-soft);color:var(--ochre);">目录扫描</span>' : ''}
              </div>
              <div style="display:flex;align-items:center;gap:2px;flex-shrink:0;">
                <button class="btn btn-xs btn-ghost" title="${f.pinned ? '取消置顶' : '置顶收藏'}" onclick="togglePbFavoritePin('${escapeHtml(f.id)}')">${f.pinned ? '⭐' : '☆'}</button>
                <button class="btn btn-xs btn-ghost" title="编辑" onclick="openPbFavoriteEdit('${escapeHtml(f.id)}')">✏️</button>
                <button class="btn btn-xs btn-ghost" title="删除" onclick="deletePbFavorite('${escapeHtml(f.id)}')">删除</button>
              </div>
            </div>

            <div class="pb-fav-title" onclick="openPbFavoriteItem('${escapeHtml(f.id)}')">${escapeHtml(f.title)}</div>

            ${f.url ? `<div class="pb-fav-url" title="${escapeHtml(f.url)}">🔗 ${escapeHtml(f.url)}</div>` : ''}
            ${f.filePath ? `<div class="pb-fav-url" title="${escapeHtml(f.filePath)}">📁 ${escapeHtml(f.filePath)}</div>` : ''}
            ${f.note ? `<div class="pb-fav-note">${escapeHtml(f.note)}</div>` : ''}

            ${(f.tags || []).length ? `
              <div style="display:flex;gap:4px;flex-wrap:wrap;">
                ${f.tags.map((t) => `<span class="mini-tag" style="cursor:pointer;" onclick="setPbFavTag('${encodeURIComponent(t)}')">#${escapeHtml(t)}</span>`).join('')}
              </div>
            ` : ''}

            <div class="pb-fav-footer">
              <div style="display:flex;gap:5px;flex-wrap:wrap;">
                ${f.url ? `
                  <a class="btn btn-xs btn-cobalt" href="${escapeHtml(f.url)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">↗ 打开链接</a>
                  <button class="btn btn-xs" onclick="copyPbFavoriteUrl('${escapeHtml(f.id)}')">📋 复制</button>
                ` : ''}
                ${f.filePath ? `
                  ${canBrowserPreview ? `<a class="btn btn-xs btn-cobalt" href="/api/personal/media?path=${encodeURIComponent(f.filePath)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">👁️ 预览</a>` : ''}
                  <button class="btn btn-xs" onclick="openPbFavoriteFileById('${escapeHtml(f.id)}', false)">📂 打开</button>
                  <button class="btn btn-xs" onclick="openPbFavoriteFileById('${escapeHtml(f.id)}', true)">📁 定位</button>
                  ${isUploaded ? `<a class="btn btn-xs" href="/api/personal/media?path=${encodeURIComponent(f.filePath)}&download=1" style="text-decoration:none;">⬇ 下载</a>` : ''}
                ` : ''}
              </div>
              <span style="font-size:11px;color:var(--ink-3);font-family:var(--font-mono);">${dateStr}</span>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

async function addPbFavorite() {
  const kind = document.getElementById('pb-f-kind').value;
  let title = document.getElementById('pb-f-title').value.trim();
  const target = document.getElementById('pb-f-target').value.trim();
  const note = document.getElementById('pb-f-note').value.trim();
  const tags = document.getElementById('pb-f-tags').value.split(/[,，]/).map((s) => s.trim()).filter(Boolean);

  let url = '';
  let filePath = '';
  if (target) {
    if (/^https?:\/\//i.test(target)) {
      url = target;
    } else if (kind === 'file' || /^[a-z]:[\\/]|^\/|^\\\\|^favorites\//i.test(target)) {
      filePath = target;
    } else if (/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(target)) {
      url = 'https://' + target;
    } else {
      filePath = target;
    }
  }

  if (!title) {
    if (url) {
      title = extractFavHost(url) || url;
    } else if (filePath) {
      title = filePath.split(/[\\/]/).pop() || filePath;
    }
  }
  if (!title) return alert('请至少填写标题、链接或文件路径');

  const item = {
    id: 'fav_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    kind,
    title,
    url,
    filePath,
    isLocalUpload: filePath.startsWith('favorites/'),
    note,
    tags,
    pinned: false,
    createdAt: new Date().toISOString()
  };
  await savePersonalProfile({ favorites: [item, ...(pbState.profile.favorites || [])] }, '已加入我的收藏');
}

async function handlePbFavoriteDrop(event) {
  event.preventDefault();
  event.currentTarget.classList.remove('dragover');
  await uploadPbFavoriteFiles(event.dataTransfer.files);
}

async function uploadPbFavoriteFiles(fileList) {
  if (!fileList || !fileList.length) return;
  showToast(`正在上传 ${fileList.length} 个收藏文件...`);
  const added = [];
  for (const file of fileList) {
    const resp = await fetch(`/api/personal/media/upload-raw?kind=favorites&filename=${encodeURIComponent(file.name)}`, {
      method: 'POST',
      body: file
    });
    if (!resp.ok) {
      showToast(`上传 ${file.name} 失败`);
      continue;
    }
    const info = await resp.json();
    const ext = (info.ext || '').toLowerCase();
    const isDocArticle = ['.md', '.txt', '.html', '.htm'].includes(ext);
    added.push({
      id: 'fav_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      kind: isDocArticle ? 'article' : 'file',
      title: file.name.replace(/\.[^.]+$/, '') || file.name,
      url: '',
      filePath: info.relPath,
      isLocalUpload: true,
      fileSize: info.size,
      fileExt: ext,
      note: '',
      tags: [],
      pinned: false,
      createdAt: new Date().toISOString()
    });
  }
  if (added.length) {
    await savePersonalProfile(
      { favorites: [...added, ...(pbState.profile.favorites || [])] },
      `成功收藏 ${added.length} 个文件！`
    );
  }
}

async function togglePbFavoritePin(id) {
  const all = getAllFavorites();
  const target = all.find((x) => x.id === id);
  if (!target) return;
  const saved = [...(pbState.profile.favorites || [])];
  if (target.isAutoScanned) {
    const promoted = { ...target, id: 'fav_' + Date.now(), isAutoScanned: false, pinned: true };
    await savePersonalProfile({ favorites: [promoted, ...saved] }, '已置顶收藏');
  } else {
    const next = saved.map((x) => (x.id === id ? { ...x, pinned: !x.pinned } : x));
    await savePersonalProfile({ favorites: next }, target.pinned ? '已取消置顶' : '已置顶收藏');
  }
}

function openPbFavoriteEdit(id) {
  const target = getAllFavorites().find((x) => x.id === id);
  if (!target) return;
  document.getElementById('pb-fav-edit-id').value = target.id;
  document.getElementById('pb-fav-edit-kind').value = target.kind || 'website';
  document.getElementById('pb-fav-edit-title').value = target.title || '';
  document.getElementById('pb-fav-edit-url').value = target.url || '';
  document.getElementById('pb-fav-edit-file').value = target.filePath || '';
  document.getElementById('pb-fav-edit-note').value = target.note || '';
  document.getElementById('pb-fav-edit-tags').value = (target.tags || []).join(', ');
  document.getElementById('pb-fav-modal').classList.add('open');
}

async function savePbFavoriteEdit() {
  const id = document.getElementById('pb-fav-edit-id').value;
  const title = document.getElementById('pb-fav-edit-title').value.trim();
  if (!title) return alert('请填写标题');
  const kind = document.getElementById('pb-fav-edit-kind').value;
  const url = document.getElementById('pb-fav-edit-url').value.trim();
  const filePath = document.getElementById('pb-fav-edit-file').value.trim();
  const note = document.getElementById('pb-fav-edit-note').value.trim();
  const tags = document.getElementById('pb-fav-edit-tags').value.split(/[,，]/).map((s) => s.trim()).filter(Boolean);

  const saved = [...(pbState.profile.favorites || [])];
  const existsIdx = saved.findIndex((x) => x.id === id);
  if (existsIdx >= 0) {
    saved[existsIdx] = {
      ...saved[existsIdx],
      kind, title, url, filePath,
      isLocalUpload: filePath.startsWith('favorites/'),
      note, tags
    };
  } else {
    const autoItem = getAllFavorites().find((x) => x.id === id) || {};
    saved.unshift({
      ...autoItem,
      id: 'fav_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      isAutoScanned: false,
      kind, title, url, filePath,
      isLocalUpload: filePath.startsWith('favorites/'),
      note, tags,
      createdAt: autoItem.createdAt || new Date().toISOString()
    });
  }
  document.getElementById('pb-fav-modal').classList.remove('open');
  await savePersonalProfile({ favorites: saved }, '已更新收藏条目');
}

async function deletePbFavorite(id) {
  const target = getAllFavorites().find((x) => x.id === id);
  if (!target) return;
  const isUploaded = Boolean(target.filePath && target.filePath.startsWith('favorites/'));
  const msg = isUploaded
    ? `确定删除收藏「${target.title}」及本地文件 ${target.filePath} 吗？`
    : `确定删除收藏「${target.title}」吗？`;
  if (!confirm(msg)) return;

  if (isUploaded) {
    try {
      await api(`/api/personal/media?path=${encodeURIComponent(target.filePath)}`, { method: 'DELETE' });
    } catch {
      // ignore if file already removed
    }
  }
  if (!target.isAutoScanned) {
    const next = (pbState.profile.favorites || []).filter((x) => x.id !== id);
    await savePersonalProfile({ favorites: next }, '已删除收藏');
  } else {
    await loadPersonalBoard(true);
    renderPersonalBoardView();
    showToast('已删除收藏文件');
  }
}

function openPbFavoriteItem(id) {
  const f = getAllFavorites().find((x) => x.id === id);
  if (!f) return;
  if (f.url) {
    window.open(f.url, '_blank', 'noopener,noreferrer');
    return;
  }
  if (f.filePath) {
    const isUploaded = f.filePath.startsWith('favorites/');
    const ext = (f.fileExt || (f.filePath.match(/\.[^./\\]+$/) || [''])[0].toLowerCase()).toLowerCase();
    if (isUploaded && BROWSER_PREVIEW_EXTS.has(ext)) {
      window.open(`/api/personal/media?path=${encodeURIComponent(f.filePath)}`, '_blank', 'noopener,noreferrer');
    } else {
      openPbFavoriteFile(f.filePath, isUploaded, false);
    }
  }
}

async function openPbFavoriteFile(filePath, isUploaded, reveal = false) {
  try {
    const payload = isUploaded ? { relPath: filePath, reveal } : { localPath: filePath, reveal };
    const res = await api('/api/personal/favorites/open', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    showToast(reveal ? `已在资源管理器中定位：${res.path}` : `已打开：${res.path}`);
  } catch (err) {
    showToast(`打开失败：${err.message}`);
  }
}

async function openPbFavoritesDir() {
  const res = await api('/api/personal/favorites/open', {
    method: 'POST',
    body: JSON.stringify({ relPath: 'favorites' })
  });
  showToast(`已打开 ${res.path}`);
}

function setPbFavTag(encodedTag) {
  pbState.favTag = decodeURIComponent(encodedTag || '');
  renderPersonalBoardView();
}

async function openPbFavoriteFileById(id, reveal = false) {
  const f = getAllFavorites().find((x) => x.id === id);
  if (!f || !f.filePath) return;
  const isUploaded = f.filePath.startsWith('favorites/');
  await openPbFavoriteFile(f.filePath, isUploaded, reveal);
}

async function copyPbFavoriteUrl(id) {
  const f = getAllFavorites().find((x) => x.id === id);
  if (!f || !f.url) return;
  await copyPbFavoriteText(f.url);
}

async function copyPbFavoriteText(text) {
  try {
    await navigator.clipboard.writeText(text);
    showToast('已复制链接到剪贴板');
  } catch {
    prompt('请手动复制链接：', text);
  }
}

// ---------- TAB 1: IDENTITY & BIG FIVE ----------
function renderPbIdentityTab() {
  const id = pbState.profile.identity || {};
  const bf = id.bigFive || {};
  const sliders = [
    { key: 'openness', label: '开放性 (Openness)', desc: '好奇心、创造力、对新体验与抽象思想的接纳度' },
    { key: 'conscientiousness', label: '尽责性 (Conscientiousness)', desc: '自律、条理性、目标导向与执行坚持度' },
    { key: 'extraversion', label: '外向性 (Extraversion)', desc: '社交能量、主动表达与外部刺激偏好' },
    { key: 'agreeableness', label: '宜人性 (Agreeableness)', desc: '共情力、合作倾向与人际温和度' },
    { key: 'stability', label: '情绪稳定性 (Emotional Stability)', desc: '抗压韧性、冷静度与情绪恢复速度' }
  ];

  return `
    <div class="pb-bento-grid">
      <div class="pb-card">
        <div class="pb-card-head"><span>🧭 自我概念与名片档案</span></div>
        <div class="two-col">
          <div class="field"><div class="field-label">昵称 / 姓名</div><input class="input" id="pb-id-name" value="${escapeHtml(id.name || '')}" /></div>
          <div class="field"><div class="field-label">身份定位 / 签名</div><input class="input" id="pb-id-handle" value="${escapeHtml(id.handle || '')}" /></div>
        </div>
        <div class="two-col">
          <div class="field"><div class="field-label">MBTI / 人格类型</div><input class="input" id="pb-id-mbti" value="${escapeHtml(id.mbti || '')}" placeholder="如 INTJ / ENFP" /></div>
          <div class="field"><div class="field-label">常驻城市</div><input class="input" id="pb-id-location" value="${escapeHtml(id.location || '')}" placeholder="如 上海 / 北京" /></div>
        </div>
        <div class="field"><div class="field-label">座右铭 / 人生信条</div><input class="input" id="pb-id-motto" value="${escapeHtml(id.motto || '')}" /></div>
        <div class="field"><div class="field-label">个人简介</div><textarea class="textarea" id="pb-id-bio" rows="3">${escapeHtml(id.bio || '')}</textarea></div>
        <div class="field"><div class="field-label">个人标签（逗号分隔）</div><input class="input" id="pb-id-tags" value="${escapeHtml((id.tags || []).join(', '))}" /></div>
        <div class="field"><div class="field-label">核心价值观与原则（每行一条）</div><textarea class="textarea" id="pb-id-values" rows="4">${escapeHtml((id.values || []).join('\n'))}</textarea></div>
        <button class="btn btn-primary" onclick="savePbIdentity()">💾 保存身份与人格档案</button>
      </div>

      <div class="pb-card">
        <div class="pb-card-head"><span>📊 大五人格五维自评 (Big Five OCEAN)</span></div>
        <div style="display:flex;flex-direction:column;gap:12px;">
          ${sliders.map((s) => `
            <div>
              <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:600;">
                <span>${s.label}</span>
                <span id="pb-bf-val-${s.key}" style="font-family:var(--font-mono);color:var(--accent);">${bf[s.key] ?? 50}</span>
              </div>
              <div style="font-size:11.5px;color:var(--ink-3);margin-bottom:4px;">${s.desc}</div>
              <input type="range" min="0" max="100" id="pb-bf-${s.key}" value="${bf[s.key] ?? 50}" style="width:100%;" oninput="document.getElementById('pb-bf-val-${s.key}').textContent=this.value" />
            </div>
          `).join('')}
        </div>
        <div style="margin-top:16px;padding-top:12px;border-top:1px solid var(--border);">
          <div class="pb-card-head" style="margin-bottom:6px;"><span>📖 自动同步的个人说明书 (README.md)</span><button class="btn btn-xs btn-cobalt" onclick="copyPersonalManual()">📋 复制全文</button></div>
          <div class="md-body" style="max-height:220px;overflow-y:auto;padding:10px 12px;background:var(--surface-warm);border-radius:8px;border:1px solid var(--border);font-size:12.5px;">
            ${typeof renderMarkdown === 'function' ? renderMarkdown(pbState.readme) : escapeHtml(pbState.readme)}
          </div>
        </div>
      </div>
    </div>

    ${renderPbDossierSection(pbState.profile.dossier || {})}

    ${renderPbPersonalitySection(pbState.profile.personalityAnalysis || {})}
  `;
}

function renderPbDossierOverviewCard(ds) {
  const goals = ds.goals || {};
  const shortTerm = Array.isArray(goals.shortTerm) ? goals.shortTerm : [];
  const caps = Array.isArray(ds.capabilities) ? ds.capabilities : [];
  const cogs = Array.isArray(ds.cognition) ? ds.cognition : [];
  const doList = Array.isArray(ds.aiPlaybook?.do) ? ds.aiPlaybook.do : [];
  const dontList = Array.isArray(ds.aiPlaybook?.dont) ? ds.aiPlaybook.dont : [];
  if (!shortTerm.length && !caps.length && !cogs.length && !doList.length && !dontList.length) return '';

  return `
    <div class="pb-card" style="margin-top:14px;">
      <div class="pb-card-head">
        <span>📋 个人全维度档案与 AI 协作指南</span>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
          <button class="btn btn-xs btn-cobalt" onclick="copyAiPlaybook()">🤖 复制 AI 协作指南</button>
          <button class="btn btn-xs btn-ghost" onclick="openPbDossierSection()">查看完整档案 →</button>
        </div>
      </div>
      <div class="pb-pa-insight-grid">
        <div class="pb-pa-insight-item" style="border-left:3px solid #255c99;">
          <div class="pb-pa-item-title">🎯 短期核心目标（3–6 个月）</div>
          <div class="pb-pa-item-detail">
            ${shortTerm.map((g) => `<div>• <strong>${escapeHtml(g.title)}</strong>：${escapeHtml(g.detail)}</div>`).join('')}
          </div>
        </div>
        <div class="pb-pa-insight-item" style="border-left:3px solid #1e6b52;">
          <div class="pb-pa-item-title">🤖 AI 协作红绿灯（Do ${doList.length} · Don't ${dontList.length}）</div>
          <div class="pb-pa-item-detail">
            <div><strong style="color:#1e6b52;">Do：</strong>${doList.map((x) => escapeHtml(x.title)).join(' · ')}</div>
            <div style="margin-top:4px;"><strong style="color:#c84b31;">Don't：</strong>${dontList.map((x) => escapeHtml(x.title)).join(' · ')}</div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function openPbDossierSection() {
  pbState.activeTab = 'identity';
  renderPersonalBoardView();
  setTimeout(() => {
    const el = document.getElementById('pb-dossier-section');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 40);
}

function renderPbDossierSection(ds) {
  const goals = ds.goals || {};
  const shortTerm = Array.isArray(goals.shortTerm) ? goals.shortTerm : [];
  const timeBlocks = Array.isArray(goals.timeBlocks) ? goals.timeBlocks : [];
  const caps = Array.isArray(ds.capabilities) ? ds.capabilities : [];
  const cogs = Array.isArray(ds.cognition) ? ds.cognition : [];
  const doList = Array.isArray(ds.aiPlaybook?.do) ? ds.aiPlaybook.do : [];
  const dontList = Array.isArray(ds.aiPlaybook?.dont) ? ds.aiPlaybook.dont : [];
  if (!shortTerm.length && !caps.length && !cogs.length && !doList.length && !dontList.length) return '';

  return `
    <div id="pb-dossier-section" style="margin-top:14px;">
      <div class="pb-bento-grid">
        <div class="pb-card" style="border-top:3px solid #255c99;">
          <div class="pb-card-head"><span>🎯 核心目标与可用时间块</span></div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${shortTerm.map((g) => `
              <div class="pb-pa-entry">
                <div class="pb-pa-item-title">${escapeHtml(g.title)}</div>
                <div class="pb-pa-item-detail">${escapeHtml(g.detail)}</div>
              </div>
            `).join('')}
            ${goals.longTerm ? `
              <div class="pb-pa-entry" style="border-left:3px solid #1e6b52;">
                <div class="pb-pa-item-title">🌱 长期愿景（1–3 年）</div>
                <div class="pb-pa-item-detail">${escapeHtml(goals.longTerm)}</div>
              </div>
            ` : ''}
            ${goals.constraints ? `
              <div class="pb-pa-entry" style="border-left:3px solid #c84b31;">
                <div class="pb-pa-item-title">⏳ 核心瓶颈与约束</div>
                <div class="pb-pa-item-detail">${escapeHtml(goals.constraints)}</div>
              </div>
            ` : ''}
            ${timeBlocks.length ? `
              <div class="pb-pa-entry">
                <div class="pb-pa-item-title">🕒 可用个人时间块</div>
                <div class="pb-pa-item-detail">
                  ${timeBlocks.map((t) => `<div><strong>${escapeHtml(t.label)}：</strong>${escapeHtml(t.detail)}</div>`).join('')}
                </div>
              </div>
            ` : ''}
          </div>
        </div>

        <div class="pb-card" style="border-top:3px solid #7c3aed;">
          <div class="pb-card-head"><span>🛠️ 能力图谱与工作流</span></div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${caps.map((c) => `
              <div class="pb-pa-entry">
                <div class="pb-pa-item-title">${escapeHtml(c.label)}</div>
                <div class="pb-pa-item-detail">${escapeHtml(c.detail)}</div>
              </div>
            `).join('')}
          </div>
        </div>

        <div class="pb-card" style="border-top:3px solid #b4690e;">
          <div class="pb-card-head"><span>🧩 思维与决策特征</span></div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${cogs.map((c) => `
              <div class="pb-pa-entry">
                <div class="pb-pa-item-title">${escapeHtml(c.title)}</div>
                <div class="pb-pa-item-detail">${escapeHtml(c.detail)}</div>
              </div>
            `).join('')}
          </div>
        </div>

        <div class="pb-card" style="border-top:3px solid #1e6b52;">
          <div class="pb-card-head">
            <span>🤖 AI 协作指南（Playbook）</span>
            <button class="btn btn-xs btn-cobalt" onclick="copyAiPlaybook()">📋 复制指南</button>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${doList.map((d) => `
              <div class="pb-pa-entry" style="border-left:3px solid #1e6b52;">
                <div class="pb-pa-item-title">✅ ${escapeHtml(d.title)}</div>
                <div class="pb-pa-item-detail">${escapeHtml(d.detail)}</div>
              </div>
            `).join('')}
            ${dontList.map((d) => `
              <div class="pb-pa-entry" style="border-left:3px solid #c84b31;background:#fef7f7;">
                <div class="pb-pa-item-title" style="color:#b91c1c;">🚫 ${escapeHtml(d.title)}</div>
                <div class="pb-pa-item-detail">${escapeHtml(d.detail)}</div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    </div>
  `;
}

async function copyAiPlaybook() {
  const pb = pbState.profile?.dossier?.aiPlaybook || {};
  const doList = Array.isArray(pb.do) ? pb.do : [];
  const dontList = Array.isArray(pb.dont) ? pb.dont : [];
  if (!doList.length && !dontList.length) return showToast('暂无 AI 协作指南');
  const text = [
    '【AI 协作指南（Playbook）】',
    '✅ 应该怎么做 (Do)：',
    ...doList.map((d, i) => `${i + 1}. ${d.title}：${d.detail}`),
    '',
    '🚫 绝对不要做 (Don\'t)：',
    ...dontList.map((d, i) => `${i + 1}. ${d.title}：${d.detail}`)
  ].join('\n');
  try {
    await navigator.clipboard.writeText(text);
    showToast('已复制 AI 协作指南（Do & Don\'t），可直接粘贴给 AI！');
  } catch {
    prompt('请手动复制 AI 协作指南：', text);
  }
}

function renderPbPersonalityOverviewCard(pa) {
  const insights = Array.isArray(pa.insights) ? pa.insights : [];
  const totalCount = PERSONALITY_SECTIONS.reduce((sum, s) => sum + ((pa[s.key] || []).length), 0);
  if (!totalCount) return '';
  return `
    <div class="pb-card" style="margin-top:14px;">
      <div class="pb-card-head">
        <span>🧠 个人性格深度分析与自我认知</span>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
          <button class="btn btn-xs btn-cobalt" onclick="copyPersonalInsights()">📋 复制 AI 认知上下文</button>
          <button class="btn btn-xs btn-ghost" onclick="openPbPersonalitySection()">查看完整分析 (${totalCount}) →</button>
        </div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
        ${PERSONALITY_SECTIONS.map((s) => `
          <span class="mini-tag" style="cursor:pointer;border-left:3px solid ${s.color};padding-left:7px;" onclick="openPbPersonalitySection()">${s.icon} ${s.label} (${(pa[s.key] || []).length})</span>
        `).join('')}
      </div>
      ${insights.length ? `
        <div class="pb-pa-insight-grid">
          ${insights.map((item, i) => `
            <div class="pb-pa-insight-item">
              <div class="pb-pa-item-title"><span class="pb-num">0${i + 1}</span> ${escapeHtml(item.title)}</div>
              <div class="pb-pa-item-detail">${escapeHtml(item.detail)}</div>
            </div>
          `).join('')}
        </div>
      ` : '<div class="pb-empty">点击右上角查看完整性格深度分析</div>'}
    </div>
  `;
}

function openPbPersonalitySection() {
  pbState.activeTab = 'identity';
  renderPersonalBoardView();
  setTimeout(() => {
    const el = document.getElementById('pb-personality-section');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 40);
}

function renderPbPersonalitySection(pa) {
  return `
    <div id="pb-personality-section" style="margin-top:14px;">
      <div class="pb-card" style="margin-bottom:14px;">
        <div class="pb-card-head">
          <span>🧠 个人性格深度分析（驱动力 / 隐性假设 / 内在张力 / 深层自我认知）</span>
          <button class="btn btn-xs btn-cobalt" onclick="copyPersonalInsights()">📋 复制 4 条 AI 自我认知上下文</button>
        </div>
        <div style="display:grid;grid-template-columns:190px 1.2fr 2fr auto;gap:8px;">
          <select class="select" id="pb-pa-sec">
            ${PERSONALITY_SECTIONS.map((s) => `<option value="${s.key}">${s.icon} ${s.label}</option>`).join('')}
          </select>
          <input class="input" id="pb-pa-title" placeholder="标题 / 核心命题 *" />
          <input class="input" id="pb-pa-detail" placeholder="具体分析或第一人称自我认知陈述..." />
          <button class="btn btn-primary" onclick="addPbPersonalityItem()">＋ 补充条目</button>
        </div>
      </div>

      <div class="pb-bento-grid">
        ${PERSONALITY_SECTIONS.map((sec) => {
          const items = Array.isArray(pa[sec.key]) ? pa[sec.key] : [];
          return `
            <div class="pb-card" style="border-top:3px solid ${sec.color};">
              <div class="pb-card-head" style="margin-bottom:6px;">
                <span>${sec.icon} ${sec.label} (${items.length})</span>
              </div>
              <div style="font-size:12px;color:var(--ink-3);margin-bottom:10px;">${sec.desc}</div>
              <div style="display:flex;flex-direction:column;gap:9px;">
                ${items.length ? items.map((item, idx) => `
                  <div class="pb-pa-entry">
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                      <div class="pb-pa-item-title">${escapeHtml(item.title)}</div>
                      <button class="btn btn-xs btn-ghost" title="删除" onclick="removePbPersonalityItem('${sec.key}', ${idx})">✕</button>
                    </div>
                    <div class="pb-pa-item-detail">${escapeHtml(item.detail)}</div>
                  </div>
                `).join('') : '<div class="pb-empty">暂无条目，可在上方补充</div>'}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

async function addPbPersonalityItem() {
  const secKey = document.getElementById('pb-pa-sec').value;
  const title = document.getElementById('pb-pa-title').value.trim();
  const detail = document.getElementById('pb-pa-detail').value.trim();
  if (!title) return alert('请填写标题或核心命题');
  const cur = pbState.profile.personalityAnalysis || { drivers: [], assumptions: [], tensions: [], insights: [] };
  const next = {
    ...cur,
    [secKey]: [...(cur[secKey] || []), { title, detail }]
  };
  await savePersonalProfile({ personalityAnalysis: next }, '已补充到个人性格分析，并同步 README.md');
}

async function removePbPersonalityItem(secKey, idx) {
  const cur = pbState.profile.personalityAnalysis || { drivers: [], assumptions: [], tensions: [], insights: [] };
  const arr = [...(cur[secKey] || [])];
  arr.splice(idx, 1);
  await savePersonalProfile({ personalityAnalysis: { ...cur, [secKey]: arr } }, '已删除性格分析条目');
}

async function copyPersonalInsights() {
  const pa = pbState.profile?.personalityAnalysis || {};
  const insights = Array.isArray(pa.insights) ? pa.insights : [];
  if (!insights.length) return showToast('暂无可复制的深层自我认知条目');
  const text = '【个人深层自我认知（AI 协作上下文）】\n' +
    insights.map((item, i) => `${i + 1}. ${item.title}：${item.detail}`).join('\n');
  try {
    await navigator.clipboard.writeText(text);
    showToast('已复制 4 条深层自我认知，可直接粘贴给 AI 作为上下文！');
  } catch {
    prompt('请手动复制自我认知上下文：', text);
  }
}

async function savePbIdentity() {
  const next = {
    ...pbState.profile.identity,
    name: document.getElementById('pb-id-name').value.trim() || '我的个人档案',
    handle: document.getElementById('pb-id-handle').value.trim(),
    mbti: document.getElementById('pb-id-mbti').value.trim(),
    location: document.getElementById('pb-id-location').value.trim(),
    motto: document.getElementById('pb-id-motto').value.trim(),
    bio: document.getElementById('pb-id-bio').value.trim(),
    tags: document.getElementById('pb-id-tags').value.split(/[,，]/).map((s) => s.trim()).filter(Boolean),
    values: document.getElementById('pb-id-values').value.split('\n').map((s) => s.trim()).filter(Boolean),
    bigFive: {
      openness: Number(document.getElementById('pb-bf-openness').value),
      conscientiousness: Number(document.getElementById('pb-bf-conscientiousness').value),
      extraversion: Number(document.getElementById('pb-bf-extraversion').value),
      agreeableness: Number(document.getElementById('pb-bf-agreeableness').value),
      stability: Number(document.getElementById('pb-bf-stability').value)
    }
  };
  await savePersonalProfile({ identity: next }, '已保存身份与人格档案，并同步 README.md');
}

// ---------- TAB 2: INTELLECTUAL & CULTURE ----------
function renderPbCultureTab() {
  const list = (pbState.profile.culture || []).filter((c) => pbState.cultureFilter === 'ALL' || c.kind === pbState.cultureFilter);
  return `
    <div class="pb-card" style="margin-bottom:14px;">
      <div class="pb-card-head"><span>＋ 收藏新的精神食粮（书籍 / 影视 / 播客 / 文章 / 金句）</span></div>
      <div style="display:grid;grid-template-columns:130px 1.4fr 1fr 90px;gap:8px;margin-bottom:8px;">
        <select class="select" id="pb-c-kind">
          ${Object.entries(CULTURE_KINDS).map(([k, v]) => `<option value="${k}">${v.icon} ${v.label}</option>`).join('')}
        </select>
        <input class="input" id="pb-c-title" placeholder="书名 / 片名 / 金句内容 *" />
        <input class="input" id="pb-c-creator" placeholder="作者 / 导演 / 出处" />
        <select class="select" id="pb-c-rating">
          <option value="5">★★★★★</option>
          <option value="4">★★★★</option>
          <option value="3">★★★</option>
          <option value="2">★★</option>
          <option value="1">★</option>
        </select>
      </div>
      <div style="display:grid;grid-template-columns:1.5fr 1fr auto;gap:8px;">
        <input class="input" id="pb-c-note" placeholder="一句话短评 / 为什么喜欢 / 带给我的启发..." />
        <input class="input" id="pb-c-tags" placeholder="标签（逗号分隔，如 哲学, 传记）" />
        <button class="btn btn-primary" onclick="addPbCulture()">＋ 加入藏馆</button>
      </div>
    </div>

    <div class="status-pills" style="margin-bottom:12px;">
      <span class="pill ${pbState.cultureFilter === 'ALL' ? 'active' : ''}" onclick="pbState.cultureFilter='ALL';renderPersonalBoardView();">全部 (${(pbState.profile.culture || []).length})</span>
      ${Object.entries(CULTURE_KINDS).map(([k, v]) => {
        const cnt = (pbState.profile.culture || []).filter((x) => x.kind === k).length;
        return `<span class="pill ${pbState.cultureFilter === k ? 'active' : ''}" onclick="pbState.cultureFilter='${k}';renderPersonalBoardView();">${v.icon} ${v.label} (${cnt})</span>`;
      }).join('')}
    </div>

    <div class="pb-card-grid">
      ${list.length ? list.map((c) => {
        const m = CULTURE_KINDS[c.kind] || CULTURE_KINDS.book;
        return `
          <div class="pb-item-card" style="border-top:3px solid ${m.color};">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <span class="id-badge">${m.icon} ${m.label}</span>
              <span style="color:var(--ochre);font-size:12px;">${'★'.repeat(c.rating || 5)}</span>
            </div>
            <div style="font-family:var(--font-display);font-size:16px;font-weight:700;margin-bottom:3px;">${escapeHtml(c.title)}</div>
            ${c.creator ? `<div style="font-size:12px;color:var(--ink-3);margin-bottom:6px;">${escapeHtml(c.creator)}</div>` : ''}
            ${c.note ? `<div style="font-size:12.5px;color:var(--ink-2);line-height:1.6;margin-bottom:8px;">${escapeHtml(c.note)}</div>` : ''}
            <div style="display:flex;justify-content:space-between;align-items:center;margin-top:auto;padding-top:8px;border-top:1px solid var(--border);">
              <div style="display:flex;gap:4px;flex-wrap:wrap;">${(c.tags || []).map((t) => `<span class="mini-tag">#${escapeHtml(t)}</span>`).join('')}</div>
              <button class="btn btn-xs btn-ghost" onclick="removePbListItem('culture','${c.id}')">删除</button>
            </div>
          </div>
        `;
      }).join('') : '<div class="pb-empty" style="grid-column:1/-1;">暂无收藏记录，快添加你最喜欢的书、电影或金句吧！</div>'}
    </div>
  `;
}

async function addPbCulture() {
  const title = document.getElementById('pb-c-title').value.trim();
  if (!title) return alert('请填写名称或内容');
  const item = {
    id: 'cul_' + Date.now(),
    kind: document.getElementById('pb-c-kind').value,
    title,
    creator: document.getElementById('pb-c-creator').value.trim(),
    rating: Number(document.getElementById('pb-c-rating').value) || 5,
    note: document.getElementById('pb-c-note').value.trim(),
    tags: document.getElementById('pb-c-tags').value.split(/[,，]/).map((s) => s.trim()).filter(Boolean),
    createdAt: new Date().toISOString()
  };
  await savePersonalProfile({ culture: [item, ...(pbState.profile.culture || [])] }, '已添加到精神食粮藏馆');
}

// ---------- TAB 3: AESTHETICS & TASTES ----------
function renderPbAestheticsTab() {
  const list = (pbState.profile.aesthetics || []).filter((a) => pbState.aestheticsFilter === 'ALL' || a.domain === pbState.aestheticsFilter);
  return `
    <div class="pb-card" style="margin-bottom:14px;">
      <div class="pb-card-head"><span>＋ 记录个人喜好、审美偏好或避雷项</span></div>
      <div style="display:grid;grid-template-columns:140px 1.2fr 1fr 1.4fr auto;gap:8px;">
        <select class="select" id="pb-a-domain">
          ${Object.entries(AESTHETIC_DOMAINS).map(([k, v]) => `<option value="${k}">${v.icon} ${v.label}</option>`).join('')}
        </select>
        <input class="input" id="pb-a-title" placeholder="名称（如 坂本龙一 / 京都 / 手冲咖啡）*" />
        <input class="input" id="pb-a-sub" placeholder="关键词/品牌/风格" />
        <input class="input" id="pb-a-note" placeholder="喜欢的原因或使用体验..." />
        <button class="btn btn-primary" onclick="addPbAesthetic()">＋ 添加</button>
      </div>
    </div>

    <div class="status-pills" style="margin-bottom:12px;">
      <span class="pill ${pbState.aestheticsFilter === 'ALL' ? 'active' : ''}" onclick="pbState.aestheticsFilter='ALL';renderPersonalBoardView();">全部 (${(pbState.profile.aesthetics || []).length})</span>
      ${Object.entries(AESTHETIC_DOMAINS).map(([k, v]) => {
        const cnt = (pbState.profile.aesthetics || []).filter((x) => x.domain === k).length;
        return `<span class="pill ${pbState.aestheticsFilter === k ? 'active' : ''}" onclick="pbState.aestheticsFilter='${k}';renderPersonalBoardView();">${v.icon} ${v.label} (${cnt})</span>`;
      }).join('')}
    </div>

    <div class="pb-card-grid">
      ${list.length ? list.map((a) => {
        const d = AESTHETIC_DOMAINS[a.domain] || AESTHETIC_DOMAINS.like;
        return `
          <div class="pb-item-card" style="${a.domain === 'dislike' ? 'background:#fef7f7;border-color:#f5d0d0;' : ''}">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <span class="id-badge">${d.icon} ${d.label}</span>
              <button class="btn btn-xs btn-ghost" onclick="removePbListItem('aesthetics','${a.id}')">删除</button>
            </div>
            <div style="font-weight:700;font-size:15px;">${escapeHtml(a.title)}</div>
            ${a.subtitle ? `<div style="font-size:12px;color:var(--ink-3);margin-top:2px;">${escapeHtml(a.subtitle)}</div>` : ''}
            ${a.note ? `<div style="font-size:12.5px;color:var(--ink-2);margin-top:6px;">${escapeHtml(a.note)}</div>` : ''}
          </div>
        `;
      }).join('') : '<div class="pb-empty" style="grid-column:1/-1;">暂无个人喜好记录</div>'}
    </div>
  `;
}

async function addPbAesthetic() {
  const title = document.getElementById('pb-a-title').value.trim();
  if (!title) return alert('请填写名称');
  const item = {
    id: 'aes_' + Date.now(),
    domain: document.getElementById('pb-a-domain').value,
    title,
    subtitle: document.getElementById('pb-a-sub').value.trim(),
    note: document.getElementById('pb-a-note').value.trim(),
    createdAt: new Date().toISOString()
  };
  await savePersonalProfile({ aesthetics: [item, ...(pbState.profile.aesthetics || [])] }, '已记录到审美与喜好清单');
}

// ---------- TAB 4: VISUAL MEMORY ARCHIVE (PHOTOS & VIDEOS) ----------
function switchMediaKind(kind) {
  pbState.mediaFilter = kind;
  pbState.mediaAlbum = 'ALL';
  pbState.mediaTag = '';
  pbState.mediaQuery = '';
  pbState.mediaLimit = 24;
  renderPersonalBoardView();
}

function toggleMediaTag(tag) {
  pbState.mediaTag = pbState.mediaTag === tag ? '' : tag;
  pbState.mediaLimit = 24;
  renderPersonalBoardView();
}

function loadMoreMedia() {
  pbState.mediaLimit = (pbState.mediaLimit || 24) + 24;
  renderPersonalBoardView();
}

function mountVideoPlayer(el, relPath) {
  const wrap = el.closest('.pb-video-stage');
  if (!wrap) return;
  wrap.innerHTML = `<video controls autoplay style="width:100%;max-height:260px;background:#111;border-radius:8px;" src="/api/personal/media?path=${encodeURIComponent(relPath)}"></video>`;
}

function renderPbMediaTab() {
  const isPhotos = pbState.mediaFilter === 'photos';
  const allItems = isPhotos ? pbState.photos : pbState.videos;
  const albums = isPhotos ? (pbState.photoAlbums || []) : (pbState.videoAlbums || []);
  const tags = isPhotos ? (pbState.photoTags || []) : (pbState.videoTags || []);
  const uncatCount = allItems.filter((x) => !x.album).length;
  const q = (pbState.mediaQuery || '').trim().toLowerCase();

  const isFolderBrowserRoot = pbState.mediaAlbum === 'ALL' && !pbState.mediaTag && !q;

  const filtered = allItems.filter((x) => {
    if (isFolderBrowserRoot) return !x.album;
    if (pbState.mediaAlbum === '__UNCAT__' && x.album) return false;
    if (pbState.mediaAlbum !== 'ALL' && pbState.mediaAlbum !== '__UNCAT__' && x.album !== pbState.mediaAlbum) return false;
    if (pbState.mediaTag && !(x.tags || []).includes(pbState.mediaTag)) return false;
    if (q) {
      const hay = `${x.title} ${x.album} ${x.location} ${x.caption} ${(x.tags || []).join(' ')} ${x.date}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const activeAlbumLabel = pbState.mediaAlbum === 'ALL'
    ? (isPhotos ? 'photos/' : 'videos/')
    : (pbState.mediaAlbum === '__UNCAT__' ? (isPhotos ? 'photos/（未分类）' : 'videos/（未分类）') : `${isPhotos ? 'photos' : 'videos'}/${pbState.mediaAlbum}/`);

  const folderCardsHtml = isFolderBrowserRoot && albums.length ? albums.map((al) => {
    const inside = allItems.filter((x) => x.album === al);
    const cover = inside[0];
    return `
      <div class="pb-folder-card" onclick="pbState.mediaAlbum='${escapeHtml(al)}';pbState.mediaLimit=24;renderPersonalBoardView();">
        <div class="pb-folder-cover">
          ${cover
            ? `<img src="/api/personal/thumb?path=${encodeURIComponent(cover.relPath)}&w=480" loading="lazy" decoding="async" alt="${escapeHtml(al)}" onerror="this.style.display='none'" />`
            : `<span style="font-size:44px;opacity:0.45;">📁</span>`}
          <span class="pb-folder-badge">${inside.length} ${isPhotos ? '张' : '段'}</span>
        </div>
        <div class="pb-folder-info">
          <div style="font-weight:700;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">📂 ${escapeHtml(al)}</div>
          ${inside.length === 0
            ? `<button class="btn btn-xs btn-ghost" onclick="event.stopPropagation();deletePersonalAlbum('${isPhotos ? 'photos' : 'videos'}','${escapeHtml(al)}')">删除</button>`
            : (isPhotos
              ? `<button class="btn btn-xs btn-3d-showcase" onclick="event.stopPropagation();launchPhotoShowcase3D('', '${escapeHtml(al)}')">✨ 3D 展示</button>`
              : `<span style="font-size:12px;color:var(--ink-3);">打开 →</span>`)}
        </div>
      </div>
    `;
  }).join('') : '';

  const breadcrumbHtml = pbState.mediaAlbum !== 'ALL' ? `
    <div class="pb-breadcrumb">
      <button class="btn btn-xs" onclick="pbState.mediaAlbum='ALL';pbState.mediaLimit=24;renderPersonalBoardView();">← 返回上级</button>
      <span style="color:var(--ink-3);cursor:pointer;" onclick="pbState.mediaAlbum='ALL';pbState.mediaLimit=24;renderPersonalBoardView();">${isPhotos ? '📷 照片库' : '🎬 视频库'}</span>
      <span style="color:var(--ink-3);">/</span>
      <strong>${pbState.mediaAlbum === '__UNCAT__' ? '未分类' : '📂 ' + escapeHtml(pbState.mediaAlbum)}</strong>
      <span style="margin-left:auto;font-family:var(--font-mono);font-size:11.5px;color:var(--ink-3);">共 ${filtered.length} ${isPhotos ? '张' : '段'}</span>
      ${isPhotos && filtered.length ? `<button class="btn btn-xs btn-3d-showcase" onclick="launchPhotoShowcase3D('', pbState.mediaAlbum)">✨ 3D 展示本相册</button>` : ''}
    </div>
  ` : '';

  return `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:12px;">
      <div class="status-pills">
        <span class="pill ${isPhotos ? 'active' : ''}" onclick="switchMediaKind('photos')">📷 精选照片墙 (${pbState.photos.length})</span>
        <span class="pill ${!isPhotos ? 'active' : ''}" onclick="switchMediaKind('videos')">🎬 个人视频集 (${pbState.videos.length})</span>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        ${isPhotos && pbState.photos.length ? `<button class="btn btn-sm btn-3d-showcase" onclick="launchPhotoShowcase3D('', pbState.mediaAlbum)">✨ 3D 沉浸展示</button>` : ''}
        <input type="text" class="input" style="width:200px;padding:5px 10px;font-size:12.5px;" placeholder="搜索标题 / 地点 / 标签..." value="${escapeHtml(pbState.mediaQuery)}" oninput="pbState.mediaQuery=this.value;pbState.mediaLimit=24;renderPersonalBoardView();" />
        <button class="btn btn-sm" onclick="openCurrentMediaFolder()">📁 打开当前目录</button>
        <button class="btn btn-sm" onclick="createPersonalAlbum('${isPhotos ? 'photos' : 'videos'}')">＋ 新建${isPhotos ? '相册文件夹' : '视频文件夹'}</button>
        <button class="btn btn-sm btn-primary" onclick="document.getElementById('pb-media-upload-input').click()">⬆ 上传${isPhotos ? '照片' : '视频'}</button>
        <input type="file" id="pb-media-upload-input" multiple accept="${isPhotos ? 'image/*' : 'video/*'}" style="display:none;" onchange="uploadPersonalMediaFiles(this.files,'${isPhotos ? 'photos' : 'videos'}')" />
      </div>
    </div>

    <!-- Album / Category Filter Bar -->
    <div class="pb-card" style="padding:11px 14px;margin-bottom:12px;">
      <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
        <span style="font-size:12px;font-weight:600;color:var(--ink-2);">📁 ${isPhotos ? '相册文件夹' : '视频文件夹'}：</span>
        <span class="parent-chip ${pbState.mediaAlbum === 'ALL' ? 'active' : ''}" onclick="pbState.mediaAlbum='ALL';pbState.mediaLimit=24;renderPersonalBoardView();">全部 (${albums.length}个文件夹)</span>
        <span class="parent-chip ${pbState.mediaAlbum === '__UNCAT__' ? 'active' : ''}" onclick="pbState.mediaAlbum='__UNCAT__';pbState.mediaLimit=24;renderPersonalBoardView();">未分类 (${uncatCount})</span>
        ${albums.map((al) => {
          const cnt = allItems.filter((x) => x.album === al).length;
          return `
            <span class="parent-chip ${pbState.mediaAlbum === al ? 'active' : ''}" style="display:inline-flex;align-items:center;gap:5px;" onclick="pbState.mediaAlbum='${escapeHtml(al)}';pbState.mediaLimit=24;renderPersonalBoardView();">
              <span>📂 ${escapeHtml(al)} (${cnt})</span>
              ${cnt === 0 ? `<span title="删除空分类" onclick="event.stopPropagation();deletePersonalAlbum('${isPhotos ? 'photos' : 'videos'}','${escapeHtml(al)}')" style="opacity:0.65;cursor:pointer;">✕</span>` : ''}
            </span>
          `;
        }).join('')}
      </div>

      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:9px;padding-top:9px;border-top:1px dashed var(--border);">
        <span style="font-size:12px;font-weight:600;color:var(--ink-2);">🏷️ 标签过滤：</span>
        ${tags.length ? `
          <span class="tag-chip ${!pbState.mediaTag ? 'active' : ''}" onclick="pbState.mediaTag='';pbState.mediaLimit=24;renderPersonalBoardView();">全部标签</span>
          ${tags.map((t) => `<span class="tag-chip ${pbState.mediaTag === t ? 'active' : ''}" onclick="toggleMediaTag('${escapeHtml(t)}')">#${escapeHtml(t)}</span>`).join('')}
        ` : '<span style="font-size:12px;color:var(--ink-3);">暂无标签，点击照片或视频的「✏️ 分类/标签」即可打标签</span>'}
      </div>
    </div>

    ${breadcrumbHtml}

    <div class="wt-dropzone" style="margin-bottom:16px;padding:15px;"
      ondragover="event.preventDefault();this.classList.add('dragover')"
      ondragleave="this.classList.remove('dragover')"
      ondrop="handlePbMediaDrop(event,'${isPhotos ? 'photos' : 'videos'}')"
      onclick="document.getElementById('pb-media-upload-input').click()">
      拖拽${isPhotos ? '照片 (JPG / PNG / WebP)' : '视频 (MP4 / WebM / MOV)'}到此处，将直接上传至 <code>00_个人看板/${escapeHtml(activeAlbumLabel)}</code>（也可在本地文件夹建子目录分类后刷新）
    </div>

    ${isPhotos ? `
      <div class="pb-gallery">
        ${folderCardsHtml}
        ${(filtered.length || folderCardsHtml) ? filtered.slice(0, pbState.mediaLimit || 24).map((ph) => `
          <div class="pb-photo-card">
            <div class="pb-photo-img-wrap" onclick="openPhotoLightbox('${escapeHtml(ph.relPath)}')">
              <img src="/api/personal/thumb?path=${encodeURIComponent(ph.relPath)}&w=480" loading="lazy" decoding="async" alt="${escapeHtml(ph.title)}" />
            </div>
            <div class="pb-photo-info">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
                <div style="font-weight:600;font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(ph.title)}</div>
                ${ph.album ? `<span class="id-badge" style="font-size:10.5px;cursor:pointer;" onclick="pbState.mediaAlbum='${escapeHtml(ph.album)}';pbState.mediaLimit=24;renderPersonalBoardView();">📂 ${escapeHtml(ph.album)}</span>` : ''}
              </div>
              <div style="font-size:11.5px;color:var(--ink-3);margin-top:2px;">${escapeHtml(ph.date)}${ph.location ? ` · 📍 ${escapeHtml(ph.location)}` : ''}</div>
              ${ph.caption ? `<div style="font-size:12px;color:var(--ink-2);margin-top:4px;">${escapeHtml(ph.caption)}</div>` : ''}
              ${(ph.tags || []).length ? `<div class="mini-tags">${ph.tags.map((t) => `<span class="mini-tag" style="cursor:pointer;" onclick="toggleMediaTag('${escapeHtml(t)}')">#${escapeHtml(t)}</span>`).join('')}</div>` : ''}
              <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:8px;">
                <button class="btn btn-xs" onclick="openMediaFolder('${escapeHtml(ph.relPath)}',true)" title="在资源管理器中定位该照片">📁 定位</button>
                <button class="btn btn-xs" onclick="editMediaMeta('${escapeHtml(ph.relPath)}')">✏️ 分类/标签</button>
                <button class="btn btn-xs btn-danger" onclick="deletePersonalMedia('${escapeHtml(ph.relPath)}')">删除</button>
              </div>
            </div>
          </div>
        `).join('') : '<div class="pb-empty" style="grid-column:1/-1;">当前目录或标签下暂无照片，拖拽照片进来或新建文件夹吧！</div>'}
      </div>
      ${filtered.length > (pbState.mediaLimit || 24) ? `
        <div style="text-align:center;margin-top:18px;">
          <button class="btn btn-primary" onclick="loadMoreMedia()">加载更多照片（已显示 ${pbState.mediaLimit || 24} / 共 ${filtered.length} 张）</button>
        </div>
      ` : ''}
    ` : `
      ${folderCardsHtml ? `<div class="pb-gallery" style="margin-bottom:16px;">${folderCardsHtml}</div>` : ''}
      <div class="pb-video-grid">
        ${filtered.length ? filtered.slice(0, pbState.mediaLimit || 24).map((v) => `
          <div class="pb-video-card">
            <div class="pb-video-stage" style="position:relative;aspect-ratio:16/9;background:#171513;border-radius:8px;overflow:hidden;cursor:pointer;" onclick="mountVideoPlayer(this,'${escapeHtml(v.relPath)}')">
              <img src="/api/personal/thumb?path=${encodeURIComponent(v.relPath)}&w=480" loading="lazy" decoding="async" style="width:100%;height:100%;object-fit:cover;opacity:0.88;" onerror="this.style.display='none'" />
              <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,0.22);">
                <div style="width:52px;height:52px;border-radius:50%;background:rgba(28,25,23,0.78);color:#fff;display:flex;align-items:center;justify-content:center;font-size:20px;box-shadow:0 4px 16px rgba(0,0,0,0.4);">▶</div>
              </div>
            </div>
            <div style="margin-top:10px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <strong style="font-size:14px;">${escapeHtml(v.title)}</strong>
                <div style="display:flex;align-items:center;gap:6px;">
                  ${v.album ? `<span class="id-badge" style="font-size:10.5px;cursor:pointer;" onclick="pbState.mediaAlbum='${escapeHtml(v.album)}';pbState.mediaLimit=24;renderPersonalBoardView();">📂 ${escapeHtml(v.album)}</span>` : ''}
                  <span style="font-family:var(--font-mono);font-size:11px;color:var(--ink-3);">${(v.size / 1024 / 1024).toFixed(1)} MB</span>
                </div>
              </div>
              <div style="font-size:11.5px;color:var(--ink-3);margin-top:2px;">${escapeHtml(v.date)}${v.location ? ` · 📍 ${escapeHtml(v.location)}` : ''}</div>
              ${v.caption ? `<div style="font-size:12.5px;color:var(--ink-2);margin-top:5px;">${escapeHtml(v.caption)}</div>` : ''}
              ${(v.tags || []).length ? `<div class="mini-tags">${v.tags.map((t) => `<span class="mini-tag" style="cursor:pointer;" onclick="toggleMediaTag('${escapeHtml(t)}')">#${escapeHtml(t)}</span>`).join('')}</div>` : ''}
              <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:8px;">
                <button class="btn btn-xs" onclick="openMediaFolder('${escapeHtml(v.relPath)}',true)" title="在资源管理器中定位该视频">📁 定位</button>
                <button class="btn btn-xs" onclick="editMediaMeta('${escapeHtml(v.relPath)}')">✏️ 分类/标签</button>
                <button class="btn btn-xs btn-danger" onclick="deletePersonalMedia('${escapeHtml(v.relPath)}')">删除</button>
              </div>
            </div>
          </div>
        `).join('') : (!folderCardsHtml ? '<div class="pb-empty" style="grid-column:1/-1;">当前目录或标签下暂无视频，支持拖拽 MP4 / WebM / MOV 上传。</div>' : '')}
      </div>
      ${filtered.length > (pbState.mediaLimit || 24) ? `
        <div style="text-align:center;margin-top:18px;">
          <button class="btn btn-primary" onclick="loadMoreMedia()">加载更多视频（已显示 ${pbState.mediaLimit || 24} / 共 ${filtered.length} 段）</button>
        </div>
      ` : ''}
    `}
  `;
}

// ---------- TAB 5: VITALITY & FLOW ----------
function renderPbVitalityTab() {
  const list = pbState.profile.vitality || [];
  return `
    <div class="pb-card" style="margin-bottom:14px;">
      <div class="pb-card-head"><span>＋ 添加心流活动、充电方式或运动习惯</span></div>
      <div style="display:grid;grid-template-columns:140px 1.2fr 1fr 1.4fr auto;gap:8px;">
        <select class="select" id="pb-v-kind">
          ${Object.entries(VITALITY_KINDS).map(([k, v]) => `<option value="${k}">${v.icon} ${v.label}</option>`).join('')}
        </select>
        <input class="input" id="pb-v-title" placeholder="活动名称（如 深夜写代码 / 晨跑 5km）*" />
        <input class="input" id="pb-v-freq" placeholder="频率/触发时机（如 每周3次）" />
        <input class="input" id="pb-v-note" placeholder="感受与能量变化..." />
        <button class="btn btn-primary" onclick="addPbVitality()">＋ 添加</button>
      </div>
    </div>

    <div class="pb-bento-grid">
      ${Object.entries(VITALITY_KINDS).map(([k, meta]) => {
        const items = list.filter((x) => x.kind === k);
        return `
          <div class="pb-card">
            <div class="pb-card-head"><span>${meta.icon} ${meta.label} (${items.length})</span><span style="font-size:11px;color:var(--ink-3);font-weight:400;">${meta.desc}</span></div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${items.length ? items.map((x) => `
                <div class="pb-mini-row" style="align-items:flex-start;">
                  <div>
                    <div style="font-weight:600;">${escapeHtml(x.title)} ${x.frequency ? `<span class="id-badge">${escapeHtml(x.frequency)}</span>` : ''}</div>
                    ${x.note ? `<div style="font-size:12px;color:var(--ink-2);margin-top:2px;">${escapeHtml(x.note)}</div>` : ''}
                  </div>
                  <button class="btn btn-xs btn-ghost" onclick="removePbListItem('vitality','${x.id}')">✕</button>
                </div>
              `).join('') : '<div class="pb-empty">暂无条目</div>'}
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

async function addPbVitality() {
  const title = document.getElementById('pb-v-title').value.trim();
  if (!title) return alert('请填写活动名称');
  const item = {
    id: 'vit_' + Date.now(),
    kind: document.getElementById('pb-v-kind').value,
    title,
    frequency: document.getElementById('pb-v-freq').value.trim(),
    note: document.getElementById('pb-v-note').value.trim(),
    createdAt: new Date().toISOString()
  };
  await savePersonalProfile({ vitality: [item, ...(pbState.profile.vitality || [])] }, '已添加到心流与能量档案');
}

// ---------- TAB 6: CONNECTIONS & MILESTONES ----------
function renderPbConnectionsTab() {
  const list = pbState.profile.connections || [];
  const milestones = list.filter((x) => x.kind !== 'person').sort((a, b) => String(b.year || '').localeCompare(String(a.year || '')));
  const people = list.filter((x) => x.kind === 'person');
  return `
    <div class="pb-card" style="margin-bottom:14px;">
      <div class="pb-card-head"><span>＋ 记录人生高光时刻或重要的人</span></div>
      <div style="display:grid;grid-template-columns:130px 100px 1.2fr 1.6fr auto;gap:8px;">
        <select class="select" id="pb-n-kind">
          <option value="milestone">🏆 人生高光</option>
          <option value="person">🤝 重要的人/导师</option>
        </select>
        <input class="input" id="pb-n-year" placeholder="年份/关系" />
        <input class="input" id="pb-n-title" placeholder="事件标题 / 人物称呼 *" />
        <input class="input" id="pb-n-note" placeholder="发生了什么 / 带给我的深远影响..." />
        <button class="btn btn-primary" onclick="addPbConnection()">＋ 记录</button>
      </div>
    </div>

    <div class="pb-bento-grid">
      <div class="pb-card">
        <div class="pb-card-head"><span>🏆 人生高光时间轴 (${milestones.length})</span></div>
        <div style="display:flex;flex-direction:column;gap:10px;">
          ${milestones.length ? milestones.map((m) => `
            <div class="pb-timeline-item">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <span class="id-badge" style="background:var(--accent-soft);color:var(--accent);">${escapeHtml(m.year || '高光')}</span>
                <button class="btn btn-xs btn-ghost" onclick="removePbListItem('connections','${m.id}')">删除</button>
              </div>
              <div style="font-weight:700;font-size:14.5px;margin:4px 0 2px;">${escapeHtml(m.title)}</div>
              ${m.note ? `<div style="font-size:12.5px;color:var(--ink-2);">${escapeHtml(m.note)}</div>` : ''}
            </div>
          `).join('') : '<div class="pb-empty">暂无高光记录</div>'}
        </div>
      </div>

      <div class="pb-card">
        <div class="pb-card-head"><span>🤝 重要的人与思想导师 (${people.length})</span></div>
        <div style="display:flex;flex-direction:column;gap:10px;">
          ${people.length ? people.map((p) => `
            <div class="pb-mini-row" style="align-items:flex-start;">
              <div>
                <div style="font-weight:700;">${escapeHtml(p.title)} ${p.year ? `<span class="id-badge">${escapeHtml(p.year)}</span>` : ''}</div>
                ${p.note ? `<div style="font-size:12.5px;color:var(--ink-2);margin-top:3px;">${escapeHtml(p.note)}</div>` : ''}
              </div>
              <button class="btn btn-xs btn-ghost" onclick="removePbListItem('connections','${p.id}')">删除</button>
            </div>
          `).join('') : '<div class="pb-empty">暂无人物记录</div>'}
        </div>
      </div>
    </div>
  `;
}

async function addPbConnection() {
  const title = document.getElementById('pb-n-title').value.trim();
  if (!title) return alert('请填写标题或称呼');
  const item = {
    id: 'con_' + Date.now(),
    kind: document.getElementById('pb-n-kind').value,
    year: document.getElementById('pb-n-year').value.trim(),
    title,
    note: document.getElementById('pb-n-note').value.trim(),
    createdAt: new Date().toISOString()
  };
  await savePersonalProfile({ connections: [item, ...(pbState.profile.connections || [])] }, '已添加到关系与高光档案');
}

// ---------- SHARED PERSISTENCE & MEDIA ACTIONS ----------
async function savePersonalProfile(partial, toastMsg = '已保存') {
  const res = await api('/api/personal', {
    method: 'PUT',
    body: JSON.stringify(partial)
  });
  pbState.profile = res.profile;
  pbState.photos = res.photos || pbState.photos;
  pbState.videos = res.videos || pbState.videos;
  pbState.favoriteFiles = res.favoriteFiles || pbState.favoriteFiles;
  pbState.readme = res.readme || pbState.readme;
  renderPersonalBoardView();
  showToast(toastMsg);
}

async function removePbListItem(field, itemId) {
  const next = (pbState.profile[field] || []).filter((x) => x.id !== itemId);
  await savePersonalProfile({ [field]: next }, '已删除条目');
}

async function uploadPersonalAvatar(file) {
  if (!file) return;
  const resp = await fetch(`/api/personal/media/upload-raw?kind=avatar&filename=${encodeURIComponent(file.name)}`, {
    method: 'POST',
    body: file
  });
  if (!resp.ok) return showToast('头像上传失败');
  await loadPersonalBoard(true);
  renderPersonalBoardView();
  showToast('头像已更新');
}

async function handlePbMediaDrop(event, kind) {
  event.preventDefault();
  event.currentTarget.classList.remove('dragover');
  await uploadPersonalMediaFiles(event.dataTransfer.files, kind);
}

async function createPersonalAlbum(kind) {
  const name = prompt(`请输入新的${kind === 'videos' ? '视频分类' : '相册分类'}名称（如：旅行、生活日常、作品集）：`, '');
  if (!name || !name.trim()) return;
  try {
    const res = await api('/api/personal/albums', {
      method: 'POST',
      body: JSON.stringify({ kind, name: name.trim() })
    });
    applyPersonalResponse(res);
    pbState.mediaAlbum = res.name;
    renderPersonalBoardView();
    showToast(`已创建分类：${res.name}`);
  } catch (err) {
    alert(err.message);
  }
}

async function deletePersonalAlbum(kind, name) {
  if (!confirm(`确定删除空分类「${name}」吗？`)) return;
  try {
    const res = await api('/api/personal/albums', {
      method: 'DELETE',
      body: JSON.stringify({ kind, name })
    });
    applyPersonalResponse(res);
    if (pbState.mediaAlbum === name) pbState.mediaAlbum = 'ALL';
    renderPersonalBoardView();
    showToast(`已删除分类：${name}`);
  } catch (err) {
    alert(err.message);
  }
}

function applyPersonalResponse(res) {
  if (res.profile) pbState.profile = res.profile;
  if (res.photos) pbState.photos = res.photos;
  if (res.videos) pbState.videos = res.videos;
  if (res.photoAlbums) pbState.photoAlbums = res.photoAlbums;
  if (res.videoAlbums) pbState.videoAlbums = res.videoAlbums;
  if (res.photoTags) pbState.photoTags = res.photoTags;
  if (res.videoTags) pbState.videoTags = res.videoTags;
  if (res.favoriteFiles) pbState.favoriteFiles = res.favoriteFiles;
  if (res.readme !== undefined) pbState.readme = res.readme;
}

async function uploadPersonalMediaFiles(fileList, kind) {
  if (!fileList || !fileList.length) return;
  const albumParam = (pbState.mediaAlbum && pbState.mediaAlbum !== 'ALL' && pbState.mediaAlbum !== '__UNCAT__')
    ? `&album=${encodeURIComponent(pbState.mediaAlbum)}`
    : '';
  showToast(`正在上传 ${fileList.length} 个文件...`);
  for (const file of fileList) {
    const resp = await fetch(`/api/personal/media/upload-raw?kind=${encodeURIComponent(kind)}&filename=${encodeURIComponent(file.name)}${albumParam}`, {
      method: 'POST',
      body: file
    });
    if (!resp.ok) {
      showToast(`上传 ${file.name} 失败`);
    }
  }
  await loadPersonalBoard(true);
  renderPersonalBoardView();
  showToast(`成功上传 ${fileList.length} 个${kind === 'videos' ? '视频' : '照片'}！`);
}

function editMediaMeta(relPath) {
  const all = [...pbState.photos, ...pbState.videos];
  const cur = all.find((x) => x.relPath === relPath);
  if (!cur) return;
  const isVideo = relPath.startsWith('videos/');
  const albums = isVideo ? (pbState.videoAlbums || []) : (pbState.photoAlbums || []);
  const tags = isVideo ? (pbState.videoTags || []) : (pbState.photoTags || []);

  pbState.editingMediaRelPath = relPath;
  document.getElementById('pb-me-title').value = cur.title || '';
  document.getElementById('pb-me-date').value = cur.date || '';
  document.getElementById('pb-me-location').value = cur.location || '';
  document.getElementById('pb-me-caption').value = cur.caption || '';
  document.getElementById('pb-me-tags').value = (cur.tags || []).join(', ');
  document.getElementById('pb-me-new-album').value = '';

  const sel = document.getElementById('pb-me-album');
  sel.innerHTML = '<option value="">（未分类 / 根目录）</option>' +
    albums.map((a) => `<option value="${escapeHtml(a)}">📂 ${escapeHtml(a)}</option>`).join('');
  sel.value = cur.album || '';

  const hints = document.getElementById('pb-me-tag-hints');
  hints.innerHTML = tags.length
    ? tags.map((t) => `<span class="tag-chip" onclick="appendMediaTagHint('${escapeHtml(t)}')">+${escapeHtml(t)}</span>`).join('')
    : '<span style="font-size:11.5px;color:var(--ink-3);">输入逗号分隔的多个标签，如：旅行, 日本, 2026</span>';

  document.getElementById('pb-media-edit-modal').classList.add('open');
}

function appendMediaTagHint(tag) {
  const inp = document.getElementById('pb-me-tags');
  const parts = inp.value.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
  if (!parts.includes(tag)) parts.push(tag);
  inp.value = parts.join(', ');
}

async function submitMediaMetaEdit() {
  const relPath = pbState.editingMediaRelPath;
  if (!relPath) return;
  const newAlbumInput = document.getElementById('pb-me-new-album').value.trim();
  const album = newAlbumInput || document.getElementById('pb-me-album').value;
  const tags = document.getElementById('pb-me-tags').value.split(/[,，]/).map((s) => s.trim()).filter(Boolean);

  try {
    const res = await api('/api/personal/media/meta', {
      method: 'PATCH',
      body: JSON.stringify({
        relPath,
        album,
        title: document.getElementById('pb-me-title').value.trim(),
        date: document.getElementById('pb-me-date').value.trim(),
        location: document.getElementById('pb-me-location').value.trim(),
        caption: document.getElementById('pb-me-caption').value.trim(),
        tags
      })
    });
    applyPersonalResponse(res);
    document.getElementById('pb-media-edit-modal').classList.remove('open');
    renderPersonalBoardView();
    showToast('已保存媒体分类、标签与说明');
  } catch (err) {
    alert(err.message);
  }
}

async function deletePersonalMedia(relPath) {
  if (!confirm(`确定删除本地媒体文件 ${relPath} 吗？`)) return;
  await api(`/api/personal/media?path=${encodeURIComponent(relPath)}`, { method: 'DELETE' });
  await loadPersonalBoard(true);
  renderPersonalBoardView();
  showToast('已删除媒体文件');
}

function launchPhotoShowcase3D(startRelPath = '', albumOverride = null) {
  if (!pbState.photos || !pbState.photos.length) {
    showToast('当前暂无可展示的照片');
    return;
  }
  let initialAlbum = albumOverride !== null ? albumOverride : (pbState.mediaAlbum || 'ALL');
  if (startRelPath && albumOverride === null) {
    const clicked = pbState.photos.find((x) => x.relPath === startRelPath);
    if (clicked && pbState.mediaAlbum === 'ALL' && clicked.album) {
      initialAlbum = clicked.album;
    }
  }
  if (typeof window.openPhotoShowcase3D === 'function') {
    window.openPhotoShowcase3D({
      photos: pbState.photos,
      albums: pbState.photoAlbums || [],
      initialAlbum,
      startRelPath,
      initialMode: 'ring',
      autoPlay: 'step'
    });
  } else {
    openPhotoLightboxFallback(startRelPath || pbState.photos[0].relPath);
  }
}

function openPhotoLightbox(relPath) {
  if (typeof window.openPhotoShowcase3D === 'function') {
    launchPhotoShowcase3D(relPath, null);
    return;
  }
  openPhotoLightboxFallback(relPath);
}

function openPhotoLightboxFallback(relPath) {
  const ph = pbState.photos.find((x) => x.relPath === relPath);
  if (!ph) return;
  pbState.lightboxPhoto = relPath;
  const modal = document.getElementById('pb-lightbox-modal');
  document.getElementById('pb-lb-img').src = `/api/personal/media?path=${encodeURIComponent(ph.relPath)}`;
  document.getElementById('pb-lb-title').textContent = ph.title;
  document.getElementById('pb-lb-meta').textContent = `${ph.date}${ph.location ? ' · 📍 ' + ph.location : ''}${ph.caption ? ' — ' + ph.caption : ''}`;
  modal.classList.add('open');
}

async function openMediaFolder(relPath, reveal = false) {
  try {
    const res = await api('/api/personal/favorites/open', {
      method: 'POST',
      body: JSON.stringify({ relPath, reveal })
    });
    showToast(`已打开：${res.path}`);
  } catch (err) {
    showToast('打开失败：' + err.message);
  }
}

function openCurrentMediaFolder() {
  const base = pbState.mediaFilter === 'videos' ? 'videos' : 'photos';
  const rel = (pbState.mediaAlbum && pbState.mediaAlbum !== 'ALL' && pbState.mediaAlbum !== '__UNCAT__')
    ? `${base}/${pbState.mediaAlbum}`
    : base;
  openMediaFolder(rel, false);
}

async function copyPersonalManual() {
  try {
    await navigator.clipboard.writeText(pbState.readme || '');
    showToast('已复制「个人说明书 (README.md)」，可直接粘贴给 Antigravity 或任意 AI！');
  } catch {
    prompt('请手动复制个人说明书：', pbState.readme || '');
  }
}

async function openPersonalDir() {
  const res = await api('/api/personal/open', { method: 'POST' });
  showToast(`已打开 ${res.path}`);
}
