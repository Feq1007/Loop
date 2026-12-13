/**
 * Video Studio Category Hub (03_视频制作)
 * Mounts inside #plugin-hub-view via WorkPlatform v2 Plugin Host.
 */

function ensureStyles() {
  if (document.getElementById('vs-plugin-styles')) return;
  const style = document.createElement('style');
  style.id = 'vs-plugin-styles';
  style.textContent = `
    .vs-shell { display:flex; flex-direction:column; gap:14px; }
    .vs-bar { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px; background:var(--surface); border:1px solid var(--border); border-radius:var(--radius); padding:12px 16px; box-shadow:var(--shadow-xs); }
    .vs-env-row { display:flex; flex-wrap:wrap; gap:6px; align-items:center; font-size:12px; }
    .vs-chip { display:inline-flex; align-items:center; gap:5px; padding:3px 9px; border-radius:99px; font-size:11.5px; border:1px solid var(--border); background:var(--surface-warm); color:var(--ink-2); }
    .vs-chip.ok { background:var(--pine-soft); color:var(--pine); border-color:#bce3d4; }
    .vs-chip.warn { background:var(--ochre-soft); color:var(--ochre); border-color:#f3d8a8; }
    .vs-grid { display:grid; grid-template-columns:minmax(0, 1fr) 320px; gap:16px; align-items:start; }
    @media (max-width: 1100px) { .vs-grid { grid-template-columns:1fr; } }
    .vs-card-grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(280px, 1fr)); gap:12px; }
    .vs-proj-card { background:var(--surface); border:1px solid var(--border); border-radius:var(--radius); overflow:hidden; box-shadow:var(--shadow-xs); transition:transform .15s ease, box-shadow .15s ease, border-color .15s ease; cursor:pointer; display:flex; flex-direction:column; }
    .vs-proj-card:hover { transform:translateY(-2px); box-shadow:var(--shadow-sm); border-color:var(--border-strong); }
    .vs-proj-cover { height:132px; background:linear-gradient(135deg, #292524 0%, #44403c 100%); position:relative; display:flex; align-items:center; justify-content:center; color:rgba(255,255,255,0.65); overflow:hidden; }
    .vs-proj-cover img { width:100%; height:100%; object-fit:cover; display:block; }
    .vs-stage-pill { position:absolute; top:8px; left:8px; padding:3px 9px; border-radius:99px; font-size:11px; font-weight:600; background:rgba(28,25,23,0.82); color:#fff; backdrop-filter:blur(4px); }
    .vs-proj-body { padding:12px 14px; display:flex; flex-direction:column; gap:7px; flex:1; }
    .vs-idea-panel { background:var(--surface); border:1px solid var(--border); border-radius:var(--radius); padding:14px; box-shadow:var(--shadow-xs); }
    .vs-idea-item { border:1px solid var(--border); border-radius:var(--radius-sm); padding:10px; background:var(--surface-warm); display:flex; flex-direction:column; gap:6px; }
    .vs-create-box { background:var(--surface); border:1px solid var(--border-strong); border-radius:var(--radius); padding:14px 16px; box-shadow:var(--shadow-sm); }
    .vs-plat-btn { border:1px solid var(--border-strong); background:var(--surface-warm); color:var(--ink-2); padding:4px 10px; border-radius:99px; font-size:12px; cursor:pointer; display:inline-flex; align-items:center; gap:4px; }
    .vs-plat-btn.active { background:var(--ink); color:#fff; border-color:var(--ink); }
  `;
  document.head.appendChild(style);
}

export async function mount(container, ctx) {
  ensureStyles();
  const esc = ctx.escapeHtml;
  const API_BASE = ctx.plugin.baseApiUrl;

  let data = ctx.getCachedHubData ? ctx.getCachedHubData(ctx.plugin.id) : null;
  let showCreateForm = false;
  let selectedPlatforms = new Set(['bilibili', 'douyin', 'xiaohongshu']);
  let destroyed = false;

  async function loadOverview(force = false) {
    if (!data) {
      container.innerHTML = ctx.renderLoadingSkeleton
        ? ctx.renderLoadingSkeleton('正在加载视频创作工作台...')
        : '<div class="wp-loading-card">⏳ 正在加载视频创作工作台...</div>';
    }
    const fresh = await ctx.api(`${API_BASE}/overview${force ? '?force=1' : ''}`);
    data = fresh;
    if (ctx.setCachedHubData) ctx.setCachedHubData(ctx.plugin.id, fresh);
    if (!destroyed) render();
  }

  function toggleTaskBoardMode(showTasks) {
    window.__pluginHubTaskMode = window.__pluginHubTaskMode || {};
    window.__pluginHubTaskMode[ctx.plugin.id] = Boolean(showTasks);
    const taskBoardEl = document.getElementById('task-board-section');
    if (taskBoardEl) taskBoardEl.style.display = showTasks ? 'block' : 'none';
    if (showTasks) {
      if (typeof window.renderParentFilter === 'function') window.renderParentFilter();
      if (typeof window.renderTasksBoard === 'function') window.renderTasksBoard();
    }
    render();
  }

  async function promoteIdea(ideaId, ideaTitle) {
    try {
      const res = await ctx.api(`${API_BASE}/projects`, {
        method: 'POST',
        body: JSON.stringify({
          sourceIdeaId: ideaId,
          targetPlatforms: Array.from(selectedPlatforms)
        })
      });
      ctx.toast(`已将「${ideaTitle}」立项为视频项目 ${res.task.id}`);
      await ctx.refreshState(true);
      ctx.enterTask(res.task.id);
    } catch (err) {
      ctx.toast('立项失败：' + err.message);
    }
  }

  async function createFreshProject() {
    const titleEl = container.querySelector('#vs-new-title');
    const goalEl = container.querySelector('#vs-new-goal');
    const tagsEl = container.querySelector('#vs-new-tags');
    const title = (titleEl?.value || '').trim();
    if (!title) {
      ctx.toast('请输入视频项目标题');
      return;
    }
    try {
      const res = await ctx.api(`${API_BASE}/projects`, {
        method: 'POST',
        body: JSON.stringify({
          title,
          goal: (goalEl?.value || '').trim(),
          tags: (tagsEl?.value || '').trim(),
          targetPlatforms: Array.from(selectedPlatforms)
        })
      });
      showCreateForm = false;
      ctx.toast(`已创建视频项目 ${res.task.id}`);
      await ctx.refreshState(true);
      ctx.enterTask(res.task.id);
    } catch (err) {
      ctx.toast('创建失败：' + err.message);
    }
  }

  function stageLabel(stageId) {
    const found = (data?.stages || []).find((s) => s.id === stageId);
    return found ? `${found.step}. ${found.label}` : stageId;
  }

  function render() {
    if (!data) {
      container.innerHTML = '<div class="wp-loading-card">⏳ 正在加载视频创作工作台...</div>';
      return;
    }

    const showTasks = Boolean(window.__pluginHubTaskMode?.[ctx.plugin.id]);
    const env = data.env || {};
    const platforms = data.platforms || [];
    const platMap = new Map(platforms.map((p) => [p.id, p]));
    const projects = data.projects || [];
    const openIdeas = data.openIdeas || [];

    container.innerHTML = `
      <div class="vs-shell">
        <div class="vs-bar">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <strong style="font-size:15px;">🎬 视频创作工作台 · 7 阶段流水线</strong>
            <div style="display:flex;gap:6px;">
              <button class="btn btn-sm ${!showTasks ? 'btn-primary' : ''}" data-action="mode-hub">🎬 创作指挥台</button>
              <button class="btn btn-sm ${showTasks ? 'btn-primary' : ''}" data-action="mode-tasks">📋 原任务看板</button>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-sm" data-action="refresh-env">🔄 体检工具</button>
            <button class="btn btn-sm btn-primary" data-action="toggle-create">${showCreateForm ? '收起表单' : '＋ 新建视频项目'}</button>
          </div>
        </div>

        <div class="vs-env-row">
          <span style="color:var(--ink-3);font-weight:600;">底层工具体检：</span>
          <span class="vs-chip ${env.ytDlp?.ready ? 'ok' : 'warn'}">${env.ytDlp?.ready ? '✓' : '!'} yt-dlp ${esc(env.ytDlp?.version || '未安装')}</span>
          <span class="vs-chip ${env.ffmpeg?.ready ? 'ok' : 'warn'}">${env.ffmpeg?.ready ? '✓' : '!'} ffmpeg</span>
          <span class="vs-chip ${env.ffprobe?.ready ? 'ok' : 'warn'}">${env.ffprobe?.ready ? '✓' : '!'} ffprobe</span>
          <span class="vs-chip ${env.douyinOpenCli?.ready ? 'ok' : ''}">${env.douyinOpenCli?.ready ? '✓' : '·'} douyin-open-cli</span>
          <span class="vs-chip ${env.localTools?.['tiktok-downloader'] ? 'ok' : ''}">${env.localTools?.['tiktok-downloader'] ? '✓' : '·'} TikTokDownloader</span>
          <span class="vs-chip ${env.localTools?.['sensevoice-asr'] ? 'ok' : ''}">${env.localTools?.['sensevoice-asr'] ? '✓' : '·'} SenseVoice</span>
          <span class="vs-chip ${env.localTools?.['cosyvoice-v2'] ? 'ok' : ''}">${env.localTools?.['cosyvoice-v2'] ? '✓' : '·'} CosyVoice</span>
          <span class="vs-chip ${env.localTools?.['opencut'] ? 'ok' : ''}">${env.localTools?.['opencut'] ? '✓' : '·'} OpenCut</span>
        </div>

        ${showCreateForm ? `
          <div class="vs-create-box">
            <div style="font-weight:700;margin-bottom:10px;">✨ 新建视频项目（自动初始化 7 阶段 studio.json 与对标目录）</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
              <div>
                <div class="field-label">视频标题 *</div>
                <input class="input" id="vs-new-title" style="width:100%;" placeholder="例如：用本地 AI 搭建全自动视频工作台" />
              </div>
              <div>
                <div class="field-label">标签（逗号分隔）</div>
                <input class="input" id="vs-new-tags" style="width:100%;" placeholder="AI, 效率工具, 实战" />
              </div>
            </div>
            <div style="margin-bottom:10px;">
              <div class="field-label">核心选题目标 / 卖点</div>
              <textarea class="textarea" id="vs-new-goal" rows="2" style="width:100%;" placeholder="这条视频想讲清楚什么，观众看完能带走什么？"></textarea>
            </div>
            <div style="margin-bottom:12px;">
              <div class="field-label">目标发布平台（与麦田 7 平台一致）</div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px;">
                ${platforms.map((p) => `
                  <button type="button" class="vs-plat-btn ${selectedPlatforms.has(p.id) ? 'active' : ''}" data-plat="${esc(p.id)}">
                    <span>${p.icon}</span><span>${esc(p.name)}</span>
                  </button>
                `).join('')}
              </div>
            </div>
            <div style="display:flex;justify-content:flex-end;gap:8px;">
              <button class="btn btn-sm" data-action="toggle-create">取消</button>
              <button class="btn btn-sm btn-primary" data-action="submit-create">创建并进入流水线 →</button>
            </div>
          </div>
        ` : ''}

        ${!showTasks ? `
          <div class="vs-grid">
            <div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                <strong style="font-size:14px;">🎞️ 视频项目列表 (${projects.length})</strong>
                <span style="font-size:12px;color:var(--ink-3);">点击任意项目进入 7 阶段专属工作台</span>
              </div>
              ${projects.length ? `
                <div class="vs-card-grid">
                  ${projects.map((p) => `
                    <div class="vs-proj-card" data-open-task="${esc(p.id)}">
                      <div class="vs-proj-cover">
                        ${p.coverThumbUrl
                          ? `<img src="${esc(p.coverThumbUrl)}" loading="lazy" decoding="async" alt="" />`
                          : `<div style="text-align:center;"><div style="font-size:30px;">🎬</div><div style="font-size:11.5px;margin-top:4px;">待拉取对标视频</div></div>`}
                        <span class="vs-stage-pill">${esc(stageLabel(p.stage))}</span>
                      </div>
                      <div class="vs-proj-body">
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                          <span class="id-badge" style="font-size:10.5px;">${esc(p.id)}</span>
                          <span style="font-size:11px;color:var(--ink-3);">对标 ${p.referencesCount} · 待拆解 ${p.selectedBreakdownCount}</span>
                        </div>
                        <div style="font-weight:700;font-size:14.5px;line-height:1.35;">${esc(p.title)}</div>
                        ${p.goal ? `<div style="font-size:12px;color:var(--ink-2);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${esc(p.goal)}</div>` : ''}
                        <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:auto;padding-top:4px;">
                          ${(p.targetPlatforms || []).map((pid) => {
                            const pm = platMap.get(pid);
                            return pm ? `<span class="mini-tag">${pm.icon} ${esc(pm.name)}</span>` : '';
                          }).join('')}
                          ${p.sourceTaskId ? `<span class="mini-tag" style="background:var(--ochre-soft);color:var(--ochre);">🔗 ${esc(p.sourceTaskId)}</span>` : ''}
                        </div>
                      </div>
                    </div>
                  `).join('')}
                </div>
              ` : `
                <div class="wp-loading-card">
                  <div style="font-size:28px;margin-bottom:8px;">🎬</div>
                  <div style="font-weight:700;margin-bottom:4px;">还没有视频创作项目</div>
                  <div style="font-size:12.5px;color:var(--ink-3);margin-bottom:12px;">你可以点击上方「＋ 新建视频项目」，或直接从右侧「Idea 孵化池」挑一条灵感一键转立项。</div>
                  <button class="btn btn-primary btn-sm" data-action="toggle-create">＋ 创建第一个视频项目</button>
                </div>
              `}
            </div>

            <aside class="vs-idea-panel">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                <strong style="font-size:13.5px;">💡 Idea 一键转视频 (${openIdeas.length})</strong>
                <button class="btn btn-xs" onclick="selectCategory('01_idea记录')">全部 Idea</button>
              </div>
              <div style="font-size:11.5px;color:var(--ink-3);margin-bottom:10px;">
                点击立项会自动继承原 Idea 的目标、结论与参考来源，并关闭原 Idea 形成闭环。
              </div>
              <div style="display:flex;flex-direction:column;gap:8px;max-height:560px;overflow-y:auto;">
                ${openIdeas.length ? openIdeas.map((it) => `
                  <div class="vs-idea-item">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                      <span class="id-badge" style="font-size:10px;">${esc(it.id)}</span>
                      ${it.conclusionsCount ? `<span style="font-size:11px;color:var(--ochre);">💎 ${it.conclusionsCount} 结论</span>` : ''}
                    </div>
                    <div style="font-weight:700;font-size:13px;">${esc(it.title)}</div>
                    ${it.goal ? `<div style="font-size:11.5px;color:var(--ink-2);">${esc(it.goal.slice(0, 75))}</div>` : ''}
                    <div style="display:flex;gap:6px;margin-top:2px;">
                      <button class="btn btn-xs btn-primary" style="flex:1;justify-content:center;" data-promote-id="${esc(it.id)}" data-promote-title="${esc(it.title)}">🚀 立项为视频</button>
                      <button class="btn btn-xs" data-open-task="${esc(it.id)}">查看</button>
                    </div>
                  </div>
                `).join('') : '<div style="font-size:12px;color:var(--ink-3);text-align:center;padding:18px 0;">暂无待孵化 Idea，可点击左下角「💡 速记」添加</div>'}
              </div>
            </aside>
          </div>
        ` : ''}
      </div>
    `;

    // Bind delegated clicks cleanly inside plugin container
    container.onclick = (ev) => {
      const btn = ev.target.closest('[data-action], [data-plat], [data-promote-id], [data-open-task]');
      if (!btn) return;
      if (btn.dataset.plat) {
        const pid = btn.dataset.plat;
        if (selectedPlatforms.has(pid)) selectedPlatforms.delete(pid);
        else selectedPlatforms.add(pid);
        render();
        return;
      }
      if (btn.dataset.promoteId) {
        ev.stopPropagation();
        promoteIdea(btn.dataset.promoteId, btn.dataset.promoteTitle || btn.dataset.promoteId);
        return;
      }
      if (btn.dataset.openTask) {
        ctx.enterTask(btn.dataset.openTask);
        return;
      }
      const action = btn.dataset.action;
      if (action === 'mode-hub') toggleTaskBoardMode(false);
      else if (action === 'mode-tasks') toggleTaskBoardMode(true);
      else if (action === 'toggle-create') { showCreateForm = !showCreateForm; render(); }
      else if (action === 'submit-create') createFreshProject();
      else if (action === 'refresh-env') loadOverview(true);
    };
  }

  if (data) {
    render();
    loadOverview(false).catch(() => {});
  } else {
    await loadOverview(false);
  }

  return () => {
    destroyed = true;
    container.onclick = null;
  };
}
