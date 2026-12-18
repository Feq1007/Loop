/**
 * Video Studio Single-Task 7-Stage Pipeline Workspace Slot
 * Mounts inside #ws-plugin-stage when opening any task under 03_视频制作.
 */

function ensureWsStyles() {
  if (document.getElementById('vs-ws-styles')) return;
  const style = document.createElement('style');
  style.id = 'vs-ws-styles';
  style.textContent = `
    .vsw-wrap { display:flex; flex-direction:column; gap:14px; max-width:1280px; margin:0 auto; }
    .vsw-stepper { display:grid; grid-template-columns:repeat(7, minmax(0, 1fr)); gap:6px; background:var(--surface); border:1px solid var(--border); border-radius:var(--radius); padding:8px; box-shadow:var(--shadow-xs); }
    @media (max-width: 980px) { .vsw-stepper { grid-template-columns:repeat(4, minmax(0, 1fr)); } }
    .vsw-step { border:1px solid var(--border); background:var(--surface-warm); border-radius:var(--radius-sm); padding:8px 8px; cursor:pointer; text-align:left; display:flex; flex-direction:column; gap:2px; transition:all .15s ease; }
    .vsw-step:hover { border-color:var(--border-strong); background:var(--surface); }
    .vsw-step.active { background:var(--ink); color:#fff; border-color:var(--ink); }
    .vsw-step.future { opacity:0.72; }
    .vsw-step-num { font-family:var(--font-mono); font-size:10.5px; opacity:0.72; }
    .vsw-step-name { font-size:12.5px; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .vsw-card { background:var(--surface); border:1px solid var(--border); border-radius:var(--radius); padding:16px 18px; box-shadow:var(--shadow-xs); }
    .vsw-card-head { display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:12px; }
    .vsw-plat-pill { border:1px solid var(--border-strong); background:var(--surface-warm); color:var(--ink-2); padding:5px 11px; border-radius:99px; font-size:12px; cursor:pointer; display:inline-flex; align-items:center; gap:5px; }
    .vsw-plat-pill.active { background:var(--ink); color:#fff; border-color:var(--ink); }
    .vsw-ref-grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(290px, 1fr)); gap:12px; }
    .vsw-ref-card { background:var(--surface); border:1px solid var(--border); border-radius:var(--radius); overflow:hidden; display:flex; flex-direction:column; box-shadow:var(--shadow-xs); }
    .vsw-ref-card.selected { border-color:var(--ochre); box-shadow:0 0 0 1px var(--ochre); }
    .vsw-media-box { position:relative; height:172px; background:#1c1917; display:flex; align-items:center; justify-content:center; cursor:pointer; overflow:hidden; }
    .vsw-media-box img { width:100%; height:100%; object-fit:cover; display:block; }
    .vsw-media-box video { width:100%; height:100%; object-fit:contain; background:#000; }
    .vsw-play-overlay { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; background:rgba(0,0,0,0.22); transition:background .15s; }
    .vsw-media-box:hover .vsw-play-overlay { background:rgba(0,0,0,0.42); }
    .vsw-play-circle { width:44px; height:44px; border-radius:50%; background:rgba(255,255,255,0.92); color:#1c1917; display:flex; align-items:center; justify-content:center; font-size:16px; font-weight:700; padding-left:3px; box-shadow:0 4px 12px rgba(0,0,0,0.28); }
    .vsw-plat-badge { position:absolute; top:8px; left:8px; padding:2px 8px; border-radius:99px; font-size:11px; font-weight:600; background:rgba(28,25,23,0.84); color:#fff; }
    .vsw-dur-badge { position:absolute; bottom:8px; right:8px; padding:2px 7px; border-radius:6px; font-size:11px; font-family:var(--font-mono); background:rgba(0,0,0,0.75); color:#fff; }
    .vsw-ref-body { padding:11px 13px; display:flex; flex-direction:column; gap:7px; flex:1; }
    .vsw-dropzone { border:1.5px dashed var(--border-strong); border-radius:var(--radius-sm); padding:16px; text-align:center; background:var(--surface-warm); cursor:pointer; transition:border-color .15s, background .15s; }
    .vsw-dropzone:hover, .vsw-dropzone.over { border-color:var(--accent); background:var(--accent-soft); }
    .vsw-job-strip { display:flex; flex-direction:column; gap:8px; margin-top:10px; }
    .vsw-bd-tabs { display:flex; gap:8px; flex-wrap:wrap; }
    .vsw-bd-tab { display:inline-flex; align-items:center; gap:6px; padding:6px 11px; border-radius:9px; border:1px solid var(--border); background:var(--surface-warm); font-size:12.5px; cursor:pointer; max-width:260px; }
    .vsw-bd-tab.active { border-color:var(--accent); background:var(--surface); font-weight:700; box-shadow:0 0 0 1px var(--accent); }
    .vsw-ai-grid { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:10px; }
    @media (max-width:820px) { .vsw-ai-grid { grid-template-columns:1fr; } }
    .vsw-ai-box { background:var(--surface-warm); border:1px solid var(--border); border-radius:9px; padding:9px 11px; display:flex; flex-direction:column; gap:5px; }
    .vsw-ai-box label { font-size:11.5px; font-weight:600; color:var(--ink-2); }
    .vsw-shot-row { display:grid; grid-template-columns:168px minmax(0,1fr); gap:12px; border:1px solid var(--border); border-radius:10px; padding:10px; background:var(--surface-warm); }
    @media (max-width:720px) { .vsw-shot-row { grid-template-columns:1fr; } }
    .vsw-shot-frame { position:relative; aspect-ratio:16/9; border-radius:8px; overflow:hidden; background:#18181b; }
    .vsw-shot-frame img { width:100%; height:100%; object-fit:cover; display:block; }
    .vsw-shot-time { position:absolute; bottom:5px; left:5px; background:rgba(0,0,0,0.78); color:#fff; font-family:var(--font-mono); font-size:10.5px; padding:2px 6px; border-radius:5px; }
  `;
  document.head.appendChild(style);
}

function fmtDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  if (!s) return '--:--';
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function fmtNum(n) {
  const v = Number(n) || 0;
  if (!v) return '';
  if (v >= 10000) return `${(v / 10000).toFixed(1)}w`;
  return v.toLocaleString('zh-CN');
}

function fmtBytes(b) {
  const v = Number(b) || 0;
  if (!v) return '';
  if (v >= 1024 * 1024) return `${(v / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.round(v / 1024)} KB`;
}

const projectDataCache = new Map();

export async function mount(container, ctx) {
  ensureWsStyles();
  const esc = ctx.escapeHtml;
  const API_BASE = ctx.plugin.baseApiUrl;
  const taskId = ctx.task.id;

  let payload = projectDataCache.get(taskId) || null;
  let activeStage = payload?.studio?.stage || 'references';
  let refFilter = 'all'; // 'all' | 'selected' | platformId
  let importTab = 'url'; // 'url' | 'upload' | 'local'
  let cookieMode = 'none';
  let qualityMode = '1080p';
  let isSubmittingFetch = false;
  let activeJobs = new Map(); // jobId -> job
  let bdSelectedRefId = '';
  const bdCache = new Map(); // refId -> breakdown
  let bdJob = null;
  let bdPollTimer = null;
  const unwatchFns = [];
  let destroyed = false;

  async function loadProject() {
    if (!payload) {
      container.innerHTML = ctx.renderLoadingSkeleton
        ? ctx.renderLoadingSkeleton('正在加载视频流水线数据...')
        : '<div class="wp-loading-card">⏳ 正在加载视频流水线数据...</div>';
    }
    const fresh = await ctx.api(`${API_BASE}/projects/${encodeURIComponent(taskId)}`);
    payload = fresh;
    projectDataCache.set(taskId, fresh);
    activeStage = payload.studio?.stage || 'references';
    for (const j of (payload.jobs || [])) {
      if (j.status === 'running' || j.status === 'queued') {
        trackJob(j);
      }
    }
    if (!destroyed) render();
  }

  function trackJob(job) {
    if (!job || !job.id) return;
    activeJobs.set(job.id, job);
    const unwatch = ctx.watchJob(job.id, async (updated) => {
      if (destroyed) return;
      activeJobs.set(updated.id, updated);
      if (updated.status === 'completed') {
        ctx.toast(`对标视频拉取完成：${updated.result?.title || updated.title}`);
        await loadProject();
        return;
      }
      if (updated.status === 'failed') {
        ctx.toast(`拉取失败：${updated.error || updated.message}`);
      }
      renderJobsInline();
    });
    unwatchFns.push(unwatch);
  }

  async function saveStage(nextStage) {
    activeStage = nextStage;
    render();
    try {
      await ctx.api(`${API_BASE}/projects/${encodeURIComponent(taskId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ stage: nextStage })
      });
      if (payload?.studio) payload.studio.stage = nextStage;
    } catch {}
  }

  async function saveBrief() {
    const angle = container.querySelector('#vsw-brief-angle')?.value || '';
    const audience = container.querySelector('#vsw-brief-audience')?.value || '';
    const targetDurationSec = Number(container.querySelector('#vsw-brief-dur')?.value || 60);
    const hookIdeas = container.querySelector('#vsw-brief-hooks')?.value || '';
    const prediction = container.querySelector('#vsw-brief-pred')?.value || '';
    const targetPlatforms = payload.studio.brief.targetPlatforms || [];

    try {
      const res = await ctx.api(`${API_BASE}/projects/${encodeURIComponent(taskId)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          brief: { angle, audience, targetDurationSec, targetPlatforms, hookIdeas, prediction }
        })
      });
      payload.studio = res.studio;
      ctx.toast('立项定调已保存到 studio.json');
    } catch (err) {
      ctx.toast('保存失败：' + err.message);
    }
  }

  async function submitFetchUrls() {
    if (isSubmittingFetch) return;
    const raw = container.querySelector('#vsw-fetch-urls')?.value || '';
    const cMode = container.querySelector('#vsw-cookie-mode')?.value || 'none';
    const cFile = container.querySelector('#vsw-cookie-file')?.value || '';
    const platHint = container.querySelector('#vsw-platform-hint')?.value || 'auto';
    const qMode = container.querySelector('#vsw-quality-mode')?.value || '1080p';
    cookieMode = cMode;
    qualityMode = qMode;

    if (!raw.trim()) {
      ctx.toast('请先粘贴至少 1 条视频链接或抖音/小红书分享文案');
      return;
    }

    isSubmittingFetch = true;
    const btn = container.querySelector('[data-action="submit-fetch"]');
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<span class="wp-spin"></span> 正在创建拉取任务...';
    }

    // Show immediate pending feedback box so user gets instant confirmation
    const jobBox = container.querySelector('#vsw-inline-jobs');
    if (jobBox) {
      const pendingHtml = `
        <div class="wp-job-card" id="vsw-temp-pending" style="border-color:var(--cobalt);background:var(--cobalt-soft);">
          <div style="display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--cobalt);font-weight:700;">
            <span class="wp-spin"></span> 正在解析链接并启动后台下载任务，请稍候...
          </div>
        </div>
      `;
      jobBox.insertAdjacentHTML('afterbegin', pendingHtml);
    }

    try {
      const res = await ctx.api(`${API_BASE}/projects/${encodeURIComponent(taskId)}/references/fetch`, {
        method: 'POST',
        body: JSON.stringify({ urls: raw, cookieMode: cMode, cookieFile: cFile, platformHint: platHint, quality: qMode })
      });
      const urlsEl = container.querySelector('#vsw-fetch-urls');
      if (urlsEl) urlsEl.value = '';
      if (res.jobs?.length) {
        for (const j of res.jobs) trackJob(j);
        ctx.toast(`已启动 ${res.jobs.length} 个后台下载任务！可离开页面或随时查看进度`);
      }
      if (res.immediateRefs?.length) {
        ctx.toast(`已登记 ${res.immediateRefs.length} 条微信视频号对标，可直接拖入本地 MP4`);
        await loadProject();
        return;
      }
      renderJobsInline();
    } catch (err) {
      ctx.toast('提交拉取失败：' + err.message);
      container.querySelector('#vsw-temp-pending')?.remove();
    } finally {
      isSubmittingFetch = false;
      const btnNow = container.querySelector('[data-action="submit-fetch"]');
      if (btnNow) {
        btnNow.disabled = false;
        btnNow.innerHTML = '⬇️ 一键后台拉取';
      }
    }
  }

  async function uploadLocalFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const platform = container.querySelector('#vsw-upload-platform')?.value || 'channels';
    const sourceUrl = container.querySelector('#vsw-upload-url')?.value || '';
    const notes = container.querySelector('#vsw-upload-notes')?.value || '';

    let okCount = 0;
    for (const file of files) {
      try {
        ctx.toast(`正在上传并解析：${file.name}...`);
        const qs = new URLSearchParams({
          filename: file.name,
          platform,
          sourceUrl,
          title: file.name.replace(/\.[^.]+$/, ''),
          notes
        });
        const resp = await fetch(
          `${API_BASE}/projects/${encodeURIComponent(taskId)}/references/upload-raw?${qs.toString()}`,
          { method: 'POST', body: file }
        );
        const json = await resp.json();
        if (!resp.ok) throw new Error(json.error || '上传失败');
        okCount += 1;
      } catch (err) {
        ctx.toast(`上传 ${file.name} 失败：${err.message}`);
      }
    }
    if (okCount > 0) {
      ctx.toast(`成功入库 ${okCount} 个本地对标视频`);
      await loadProject();
    }
  }

  async function importLocalPath() {
    const localPath = (container.querySelector('#vsw-local-path')?.value || '').trim();
    const platform = container.querySelector('#vsw-local-platform')?.value || 'douyin';
    const sourceUrl = (container.querySelector('#vsw-local-url')?.value || '').trim();
    const title = (container.querySelector('#vsw-local-title')?.value || '').trim();
    const notes = (container.querySelector('#vsw-local-notes')?.value || '').trim();
    if (!localPath) {
      ctx.toast('请填写本地视频文件的完整路径');
      return;
    }
    try {
      ctx.toast('正在导入并生成缩略图...');
      const res = await ctx.api(`${API_BASE}/projects/${encodeURIComponent(taskId)}/references/import-local`, {
        method: 'POST',
        body: JSON.stringify({ localPath, platform, sourceUrl, title, notes })
      });
      payload.studio = res.studio;
      ctx.toast(`已导入本地视频：${res.reference.title}`);
      render();
    } catch (err) {
      ctx.toast('导入失败：' + err.message);
    }
  }

  async function toggleBreakdownFlag(refId, nextVal) {
    try {
      const res = await ctx.api(`${API_BASE}/projects/${encodeURIComponent(taskId)}/references/${encodeURIComponent(refId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ selectedForBreakdown: nextVal })
      });
      payload.studio = res.studio;
      render();
    } catch (err) {
      ctx.toast('更新失败：' + err.message);
    }
  }

  async function saveRefNotes(refId, notes) {
    try {
      const res = await ctx.api(`${API_BASE}/projects/${encodeURIComponent(taskId)}/references/${encodeURIComponent(refId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ notes })
      });
      payload.studio = res.studio;
      ctx.toast('拆解备注已保存');
    } catch (err) {
      ctx.toast('保存失败：' + err.message);
    }
  }

  async function deleteRef(refId) {
    if (!confirm('确定删除这条对标视频及本地缓存文件吗？')) return;
    try {
      const res = await ctx.api(`${API_BASE}/projects/${encodeURIComponent(taskId)}/references/${encodeURIComponent(refId)}`, {
        method: 'DELETE'
      });
      payload.studio = res.studio;
      ctx.toast('已删除对标视频');
      render();
    } catch (err) {
      ctx.toast('删除失败：' + err.message);
    }
  }

  function renderJobsInline() {
    const box = container.querySelector('#vsw-inline-jobs');
    if (!box) return;
    const list = Array.from(activeJobs.values()).slice(-6).reverse();
    if (!list.length) {
      box.innerHTML = '';
      return;
    }
    const statusText = { queued: '排队中', running: '下载中', completed: '已完成', failed: '失败', cancelled: '已取消' };
    box.innerHTML = list.map((j) => {
      const isLive = j.status === 'running' || j.status === 'queued';
      const barWidth = isLive ? Math.max(8, j.progress || 0) : (j.progress || 0);
      return `
        <div class="wp-job-card" style="${isLive ? 'border-color:#93c5fd;background:#f8fbff;' : ''}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="font-size:12.5px;display:inline-flex;align-items:center;gap:7px;">
              ${isLive ? '<span class="wp-spin" style="color:var(--cobalt);"></span>' : (j.status === 'completed' ? '✅' : '⚠️')}
              <span>${esc(j.title)}</span>
            </strong>
            <div style="display:flex;align-items:center;gap:6px;">
              <span class="id-badge" style="font-size:10.5px;${isLive ? 'background:var(--cobalt-soft);color:var(--cobalt);' : ''}">
                ${statusText[j.status] || esc(j.status)} · ${j.progress || 0}%
              </span>
              ${isLive ? `<button class="btn btn-xs btn-danger" data-cancel-job="${esc(j.id)}">取消</button>` : ''}
            </div>
          </div>
          <div class="wp-job-bar"><div class="wp-job-bar-fill ${esc(j.status)}" style="width:${barWidth}%;"></div></div>
          <div style="font-size:11.5px;color:var(--ink-2);display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <span>${esc(j.message || (isLive ? '后台执行中，可随时离开页面或刷新...' : ''))}</span>
            ${isLive ? '<span style="color:var(--cobalt);font-size:11px;">后台常驻运行 · 离开页面不中断</span>' : ''}
          </div>
          ${j.logs?.length ? `<div class="wp-job-logs">${esc(j.logs.slice(-5).join('\n'))}</div>` : ''}
        </div>
      `;
    }).join('');
  }

  function renderStageBody() {
    const studio = payload.studio;
    const platforms = payload.platforms || [];
    const platMap = new Map(platforms.map((p) => [p.id, p]));
    const refs = studio.references || [];
    const selectedRefs = refs.filter((r) => r.selectedForBreakdown);

    // STAGE 1: BRIEF
    if (activeStage === 'brief') {
      const b = studio.brief || {};
      const selSet = new Set(b.targetPlatforms || []);
      return `
        <div class="vsw-card">
          <div class="vsw-card-head">
            <div>
              <strong style="font-size:15px;">1. 立项定调与发布目标</strong>
              <div style="font-size:12px;color:var(--ink-3);margin-top:2px;">确定视频选题角度、目标受众与麦田 7 平台分发计划</div>
            </div>
            <div style="display:flex;gap:8px;">
              <button class="btn btn-sm" data-action="open-res-drawer">🔗 引用 Idea / 素材</button>
              <button class="btn btn-sm btn-primary" data-action="save-brief">💾 保存定调</button>
              <button class="btn btn-sm btn-ochre" data-goto-stage="references">下一步：拉取对标 →</button>
            </div>
          </div>

          ${payload.sourceIdea ? `
            <div style="padding:10px 12px;border-radius:8px;background:var(--ochre-soft);border:1px solid #f2d7a7;margin-bottom:14px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <strong style="font-size:12.5px;color:var(--ochre);">💡 源自灵感：${esc(payload.sourceIdea.id)} · ${esc(payload.sourceIdea.title)}</strong>
                <button class="btn btn-xs" data-open-task="${esc(payload.sourceIdea.id)}">查看原 Idea ↗</button>
              </div>
              ${(payload.sourceIdea.conclusions || []).length ? `
                <ul style="margin:6px 0 0 18px;font-size:12px;color:var(--ink-2);">
                  ${payload.sourceIdea.conclusions.map((c) => `<li>${esc(c.text || c)}</li>`).join('')}
                </ul>
              ` : ''}
            </div>
          ` : ''}

          <div style="margin-bottom:12px;">
            <div class="field-label">目标发布平台（与麦田 7 平台一致）</div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">
              ${platforms.map((p) => `
                <button type="button" class="vsw-plat-pill ${selSet.has(p.id) ? 'active' : ''}" data-brief-plat="${esc(p.id)}">
                  <span>${p.icon}</span><span>${esc(p.name)}</span>
                </button>
              `).join('')}
            </div>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr 160px;gap:12px;margin-bottom:12px;">
            <div>
              <div class="field-label">核心切入角度 / 一句话卖点</div>
              <input class="input" id="vsw-brief-angle" style="width:100%;" value="${esc(b.angle || '')}" placeholder="反常识观点 / 实战痛点 / 对比测评..." />
            </div>
            <div>
              <div class="field-label">目标观众画像</div>
              <input class="input" id="vsw-brief-audience" style="width:100%;" value="${esc(b.audience || '')}" placeholder="例如：独立开发者 / AI 效率玩家" />
            </div>
            <div>
              <div class="field-label">预期时长（秒）</div>
              <input class="input" id="vsw-brief-dur" type="number" min="10" style="width:100%;" value="${esc(b.targetDurationSec || 60)}" />
            </div>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
            <div>
              <div class="field-label">前 5 秒 Hook 构思</div>
              <textarea class="textarea" id="vsw-brief-hooks" rows="4" style="width:100%;" placeholder="先写 2~3 个开头钩子备选，也可以在右侧 AI 对话栏发散后粘贴过来...">${esc(b.hookIdeas || '')}</textarea>
            </div>
            <div>
              <div class="field-label">发布前预期与校准假设</div>
              <textarea class="textarea" id="vsw-brief-pred" rows="4" style="width:100%;" placeholder="预计完播/互动亮点与潜在风险（阶段 4 麦田数据回流后用于复盘）...">${esc(b.prediction || '')}</textarea>
            </div>
          </div>
        </div>
      `;
    }

    // STAGE 2: REFERENCES FETCH & LIBRARY
    if (activeStage === 'references') {
      const filtered = refs.filter((r) => {
        if (refFilter === 'selected') return Boolean(r.selectedForBreakdown);
        if (refFilter !== 'all') return r.platform === refFilter;
        return true;
      });

      return `
        <div class="vsw-card">
          <div class="vsw-card-head">
            <div>
              <strong style="font-size:15px;">2. 7 平台对标视频一键拉取与入库</strong>
              <div style="font-size:12px;color:var(--ink-3);margin-top:2px;">
                支持 B站 / 抖音 / 小红书 / 视频号 / YouTube / X / Instagram · 下载到本地 <code>02_素材/references/</code>
              </div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button class="btn btn-xs ${importTab === 'url' ? 'btn-primary' : ''}" data-import-tab="url">🔗 链接一键拉取</button>
              <button class="btn btn-xs ${importTab === 'upload' ? 'btn-primary' : ''}" data-import-tab="upload">⬆ 本地上传 / 视频号</button>
              <button class="btn btn-xs ${importTab === 'local' ? 'btn-primary' : ''}" data-import-tab="local">📂 导入本机路径</button>
              <button class="btn btn-xs" data-action="open-refs-dir">📁 打开目录</button>
            </div>
          </div>

          ${importTab === 'url' ? `
            <div style="display:flex;flex-direction:column;gap:10px;">
              <textarea class="textarea" id="vsw-fetch-urls" rows="3" style="width:100%;font-family:var(--font-mono);font-size:12.5px;" placeholder="粘贴 1 条或多条视频链接（每行一条；可直接粘贴抖音/小红书带文案的分享口令，系统会自动提取 URL）..."></textarea>
              <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">
                <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
                  <select class="select" id="vsw-platform-hint" style="font-size:12px;">
                    <option value="auto">平台：自动识别 (推荐)</option>
                    ${platforms.map((p) => `<option value="${esc(p.id)}">${p.icon} ${esc(p.name)}</option>`).join('')}
                  </select>
                  <select class="select" id="vsw-quality-mode" style="font-size:12px;" title="对标拆解推荐 1080p 或 720p，体积小下载快">
                    <option value="1080p" ${qualityMode === '1080p' ? 'selected' : ''}>画质：1080p 均衡 (推荐)</option>
                    <option value="720p" ${qualityMode === '720p' ? 'selected' : ''}>画质：720p 极速省空间</option>
                    <option value="best" ${qualityMode === 'best' ? 'selected' : ''}>画质：最高原画 (含 4K)</option>
                  </select>
                  <select class="select" id="vsw-cookie-mode" style="font-size:12px;">
                    <option value="none" ${cookieMode === 'none' ? 'selected' : ''}>Cookie：不使用</option>
                    <option value="edge" ${cookieMode === 'edge' ? 'selected' : ''}>Cookie：读取 Edge 登录态</option>
                    <option value="chrome" ${cookieMode === 'chrome' ? 'selected' : ''}>Cookie：读取 Chrome 登录态</option>
                    <option value="firefox" ${cookieMode === 'firefox' ? 'selected' : ''}>Cookie：读取 Firefox 登录态</option>
                    <option value="file" ${cookieMode === 'file' ? 'selected' : ''}>Cookie：本地 cookies.txt</option>
                  </select>
                  <input class="input" id="vsw-cookie-file" style="width:200px;font-size:12px;display:${cookieMode === 'file' ? 'inline-block' : 'none'};" placeholder="cookies.txt 绝对路径" />
                </div>
                <button class="btn btn-primary btn-sm" data-action="submit-fetch">⬇️ 一键后台拉取</button>
              </div>
              <div style="font-size:11.5px;color:var(--ink-3);">
                提示：下载任务在服务端后台运行，离开本页或刷新不会中断；B站 4K / 小红书 / 抖音 / Instagram 遇风控时，可切换为「读取 Edge/Chrome 登录态」。
              </div>
            </div>
          ` : ''}

          ${importTab === 'upload' ? `
            <div style="display:flex;flex-direction:column;gap:10px;">
              <div style="display:grid;grid-template-columns:160px 1fr 1fr;gap:8px;">
                <select class="select" id="vsw-upload-platform">
                  ${platforms.map((p) => `<option value="${esc(p.id)}" ${p.id === 'channels' ? 'selected' : ''}>${p.icon} ${esc(p.name)}</option>`).join('')}
                </select>
                <input class="input" id="vsw-upload-url" placeholder="来源链接（选填，方便溯源）" />
                <input class="input" id="vsw-upload-notes" placeholder="初步观察备注（选填）" />
              </div>
              <div class="vsw-dropzone" id="vsw-dropzone">
                <div style="font-size:22px;margin-bottom:4px;">📥</div>
                <div style="font-weight:700;font-size:13px;">点击选择或将本地视频拖到此处（.mp4 / .mov / .webm / .mkv）</div>
                <div style="font-size:11.5px;color:var(--ink-3);margin-top:3px;">微信视频号及任何无法直链下载的对标视频，均可在此快速归档并自动生成封面缩略图</div>
                <input type="file" id="vsw-file-input" accept="video/*" multiple style="display:none;" />
              </div>
            </div>
          ` : ''}

          ${importTab === 'local' ? `
            <div style="display:flex;flex-direction:column;gap:10px;">
              <div style="display:grid;grid-template-columns:160px 1fr;gap:8px;">
                <select class="select" id="vsw-local-platform">
                  ${platforms.map((p) => `<option value="${esc(p.id)}" ${p.id === 'douyin' ? 'selected' : ''}>${p.icon} ${esc(p.name)}</option>`).join('')}
                </select>
                <input class="input" id="vsw-local-path" placeholder="粘贴本机已下载视频完整路径（例如 D:\\Software\\Tools\\TikTokDownloader\\...\\video.mp4）" />
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;">
                <input class="input" id="vsw-local-title" placeholder="自定义标题（留空取文件名）" />
                <input class="input" id="vsw-local-url" placeholder="原视频链接（选填）" />
                <input class="input" id="vsw-local-notes" placeholder="备注（选填）" />
              </div>
              <div style="display:flex;justify-content:flex-end;">
                <button class="btn btn-primary btn-sm" data-action="import-local">📂 拷入项目对标库</button>
              </div>
            </div>
          ` : ''}

          <div class="vsw-job-strip" id="vsw-inline-jobs"></div>
        </div>

        <div class="vsw-card">
          <div class="vsw-card-head">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <strong style="font-size:14.5px;">📚 本项目对标素材库 (${refs.length})</strong>
              <span class="id-badge" style="color:var(--ochre);background:var(--ochre-soft);">⭐ 已选拆解 ${selectedRefs.length}</span>
            </div>
            <div style="display:flex;gap:5px;flex-wrap:wrap;">
              <button class="btn btn-xs ${refFilter === 'all' ? 'btn-primary' : ''}" data-ref-filter="all">全部 (${refs.length})</button>
              <button class="btn btn-xs ${refFilter === 'selected' ? 'btn-ochre' : ''}" data-ref-filter="selected">⭐ 仅看拆解对象 (${selectedRefs.length})</button>
              ${platforms.filter((p) => refs.some((r) => r.platform === p.id)).map((p) => `
                <button class="btn btn-xs ${refFilter === p.id ? 'btn-primary' : ''}" data-ref-filter="${esc(p.id)}">${p.icon} ${esc(p.name)}</button>
              `).join('')}
            </div>
          </div>

          ${filtered.length ? `
            <div class="vsw-ref-grid">
              ${filtered.map((r) => {
                const pm = platMap.get(r.platform) || { icon: '🎬', name: r.platform || '其他' };
                const thumbUrl = r.thumbRelPath
                  ? `${API_BASE}/projects/${encodeURIComponent(taskId)}/media?rel=${encodeURIComponent(r.thumbRelPath)}`
                  : '';
                const videoUrl = r.relPath
                  ? `${API_BASE}/projects/${encodeURIComponent(taskId)}/media?rel=${encodeURIComponent(r.relPath)}`
                  : '';
                return `
                  <div class="vsw-ref-card ${r.selectedForBreakdown ? 'selected' : ''}">
                    <div class="vsw-media-box" ${videoUrl ? `data-play-url="${esc(videoUrl)}"` : ''}>
                      ${thumbUrl
                        ? `<img src="${esc(thumbUrl)}" loading="lazy" decoding="async" alt="" />`
                        : `<div style="color:rgba(255,255,255,0.68);font-size:12px;text-align:center;padding:12px;">${videoUrl ? '🎬 点击流式播放' : '📎 仅登记链接（请上传本地 MP4）'}</div>`}
                      ${videoUrl ? `<div class="vsw-play-overlay"><div class="vsw-play-circle">▶</div></div>` : ''}
                      <span class="vsw-plat-badge">${pm.icon} ${esc(pm.name)}</span>
                      <span class="vsw-dur-badge">${fmtDuration(r.duration)}</span>
                    </div>
                    <div class="vsw-ref-body">
                      <div style="font-weight:700;font-size:13.5px;line-height:1.35;" title="${esc(r.title)}">${esc(r.title)}</div>
                      <div style="display:flex;flex-wrap:wrap;gap:6px;font-size:11.5px;color:var(--ink-3);">
                        ${r.author ? `<span>@${esc(r.author)}</span>` : ''}
                        ${r.viewCount ? `<span>👁 ${fmtNum(r.viewCount)}</span>` : ''}
                        ${r.likeCount ? `<span>❤ ${fmtNum(r.likeCount)}</span>` : ''}
                        ${r.width && r.height ? `<span>${r.width}×${r.height}</span>` : ''}
                        ${r.fileSize ? `<span>${fmtBytes(r.fileSize)}</span>` : ''}
                      </div>
                      <div style="display:flex;gap:5px;align-items:center;">
                        <input class="input" style="flex:1;padding:4px 8px;font-size:12px;" data-note-input="${esc(r.id)}" value="${esc(r.notes || '')}" placeholder="记录可借鉴的 Hook / 节奏 / 镜头..." />
                        <button class="btn btn-xs" data-save-note="${esc(r.id)}">存</button>
                      </div>
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-top:auto;padding-top:4px;">
                        <div style="display:flex;gap:4px;">
                          <button class="btn btn-xs ${r.selectedForBreakdown ? 'btn-ochre' : ''}" data-toggle-breakdown="${esc(r.id)}" data-next-val="${r.selectedForBreakdown ? '0' : '1'}">
                            ${r.selectedForBreakdown ? '⭐ 已选' : '☆ 选拆'}
                          </button>
                          ${r.relPath ? `<button class="btn btn-xs btn-primary" data-start-bd="${esc(r.id)}">${r.breakdownStatus === 'done' ? '📊 看拉片' : '🔬 拆解'}</button>` : ''}
                        </div>
                        <div style="display:flex;gap:4px;">
                          ${r.sourceUrl ? `<a class="btn btn-xs" href="${esc(r.sourceUrl)}" target="_blank" rel="noopener">原链 ↗</a>` : ''}
                          <button class="btn btn-xs btn-danger" data-delete-ref="${esc(r.id)}">删</button>
                        </div>
                      </div>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          ` : `
            <div style="text-align:center;color:var(--ink-3);padding:32px 12px;font-size:13px;">
              当前筛选下暂无对标视频。请在上方粘贴链接一键拉取，或拖入本地视频。
            </div>
          `}
        </div>
      `;
    }

    // STAGE 3: BREAKDOWN (Shot segmentation + SenseVoice ASR + AI analysis)
    if (activeStage === 'breakdown') {
      const sorted = [...refs].sort((a, b) => Number(Boolean(b.selectedForBreakdown)) - Number(Boolean(a.selectedForBreakdown)));
      if (!sorted.length) {
        return `
          <div class="vsw-card" style="text-align:center;padding:36px 20px;">
            <div style="font-size:28px;margin-bottom:8px;">🎞</div>
            <strong style="font-size:15px;">暂无可拆解的对标视频</strong>
            <p style="font-size:13px;color:var(--ink-2);margin:8px 0 14px;">请先在第 2 步拉取或上传至少 1 条对标视频。</p>
            <button class="btn btn-sm btn-primary" data-goto-stage="references">← 返回第 2 步拉取对标</button>
          </div>
        `;
      }
      if (!bdSelectedRefId || !sorted.some((r) => r.id === bdSelectedRefId)) {
        const pick = sorted.find((r) => r.breakdownStatus === 'done') || sorted.find((r) => r.selectedForBreakdown) || sorted[0];
        bdSelectedRefId = pick.id;
      }
      const activeRef = sorted.find((r) => r.id === bdSelectedRefId) || sorted[0];
      const bd = bdCache.get(activeRef.id);
      if (bd === undefined) {
        loadBreakdown(activeRef.id);
      }
      const ai = bd?.aiAnalysis || {};
      return `
        <div class="vsw-card" style="display:flex;flex-direction:column;gap:12px;">
          <div class="vsw-card-head" style="margin-bottom:0;">
            <div>
              <strong style="font-size:15px;">🔬 03. 对标视频拆解拉片</strong>
              <span style="font-size:12px;color:var(--ink-3);margin-left:8px;">调用工具中心 ffmpeg + sensevoice-asr + AI 总线</span>
            </div>
            <button class="btn btn-xs" data-goto-stage="references">← 返回对标库</button>
          </div>
          <div class="vsw-bd-tabs">
            ${sorted.map((r) => {
              const pm = platMap.get(r.platform) || { icon: '🌐' };
              const doneTag = (bdCache.get(r.id) || r.breakdownStatus === 'done') ? '✓' : '○';
              return `
                <button type="button" class="vsw-bd-tab ${r.id === activeRef.id ? 'active' : ''}" data-bd-select="${esc(r.id)}">
                  <span>${r.selectedForBreakdown ? '⭐' : pm.icon}</span>
                  <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(r.title || r.id)}</span>
                  <span style="font-family:var(--font-mono);font-size:11px;color:var(--ink-3);">${doneTag}</span>
                </button>
              `;
            }).join('')}
          </div>
          ${bdJob && bdJob.status === 'running' && bdJob.refId === activeRef.id ? `
            <div style="border:1px solid var(--border);border-radius:10px;padding:10px 12px;background:var(--surface-warm);display:flex;flex-direction:column;gap:6px;">
              <div style="display:flex;justify-content:space-between;font-size:12.5px;">
                <strong>⏳ 正在拆解：${esc(activeRef.title)}</strong>
                <span style="font-family:var(--font-mono);color:var(--accent);">${esc(bdJob.phase)} (${bdJob.progress}%)</span>
              </div>
              <div style="height:6px;background:var(--border);border-radius:999px;overflow:hidden;"><div style="height:100%;width:${bdJob.progress}%;background:var(--accent);transition:width .25s;"></div></div>
              ${bdJob.logs?.length ? `<div style="font-family:var(--font-mono);font-size:11px;color:var(--ink-3);white-space:pre-wrap;max-height:80px;overflow:auto;">${esc(bdJob.logs.slice(-6).join('\n'))}</div>` : ''}
            </div>
          ` : ''}
          ${bdJob && bdJob.status === 'error' && bdJob.refId === activeRef.id ? `
            <div style="color:var(--danger);font-size:12.5px;padding:8px 10px;border:1px solid var(--danger);border-radius:8px;">❌ ${esc(bdJob.error || '拆解失败')}</div>
          ` : ''}
        </div>

        ${!bd ? `
          <div class="vsw-card" style="text-align:center;padding:34px 20px;">
            <div style="font-size:30px;margin-bottom:8px;">🔬</div>
            <strong style="font-size:15px;">${esc(activeRef.title)}</strong>
            <p style="font-size:13px;color:var(--ink-2);max-width:520px;margin:8px auto 16px;line-height:1.6;">
              点击下方按钮后，将自动使用 <code>ffmpeg</code> 切分镜头并抽帧 + <code>sensevoice-asr</code> 提取带时间戳口播逐字稿 + AI 生成结构化拉片公式。
            </p>
            ${activeRef.relPath
              ? `<button class="btn btn-primary" data-bd-run="${esc(activeRef.id)}">🚀 一键开始拆解拉片</button>`
              : `<div style="color:var(--danger);font-size:12.5px;">该条目暂无本地视频文件，请先回第 2 步下载或拖入视频。</div>`
            }
          </div>
        ` : `
          <div class="vsw-card" style="display:flex;flex-direction:column;gap:12px;">
            <div class="vsw-card-head" style="margin-bottom:0;">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <strong style="font-size:14.5px;">🤖 AI 拉片洞察与复用公式</strong>
                <span class="badge" style="font-family:var(--font-mono);">镜头 ${bd.shots?.length || 0}</span>
                <span class="badge" style="font-family:var(--font-mono);">ASR: ${esc(bd.asrEngine || 'none')}</span>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button class="btn btn-xs ${bd.adopted ? 'btn-ochre' : ''}" data-bd-adopt="${esc(activeRef.id)}" data-next="${bd.adopted ? '0' : '1'}">${bd.adopted ? '⭐ 已采纳公式' : '☆ 采纳公式'}</button>
                <button class="btn btn-xs" data-bd-ai="${esc(activeRef.id)}">🤖 AI 深度拉片</button>
                <button class="btn btn-xs" data-bd-prompt="${esc(activeRef.id)}">📋 复制 Prompt</button>
                <button class="btn btn-xs btn-primary" data-bd-save="${esc(activeRef.id)}">💾 保存笔记</button>
                <button class="btn btn-xs" data-bd-run="${esc(activeRef.id)}">↻ 重拆</button>
              </div>
            </div>
            <div class="vsw-ai-grid">
              <div class="vsw-ai-box"><label>🎣 前 3-5 秒钩子（Hook）</label><textarea class="input" id="vsw-ai-hook" rows="2">${esc(ai.hookAnalysis || '')}</textarea></div>
              <div class="vsw-ai-box"><label>📐 叙事结构与段落</label><textarea class="input" id="vsw-ai-struct" rows="2">${esc(ai.structureSummary || '')}</textarea></div>
              <div class="vsw-ai-box"><label>⚡ 剪辑节奏与镜头特点</label><textarea class="input" id="vsw-ai-pace" rows="2">${esc(ai.pacingStyle || '')}</textarea></div>
              <div class="vsw-ai-box"><label>🧬 可复用爆款公式</label><textarea class="input" id="vsw-ai-formula" rows="2">${esc(ai.reusableFormula || '')}</textarea></div>
            </div>
          </div>

          <div class="vsw-card" style="display:flex;flex-direction:column;gap:10px;">
            <div class="vsw-card-head" style="margin-bottom:0;">
              <strong style="font-size:14px;">🎞 分镜时间轴 (${bd.shots?.length || 0} 镜头)</strong>
              <div style="display:flex;gap:6px;">
                <a class="btn btn-xs" href="/api/video/projects/${encodeURIComponent(taskId)}/breakdowns/${encodeURIComponent(activeRef.id)}/srt" style="text-decoration:none;">⬇ 下载 SRT</a>
                <button class="btn btn-xs" data-bd-copy-text="${esc(activeRef.id)}">📋 复制逐字稿</button>
              </div>
            </div>
            <div style="display:flex;flex-direction:column;gap:10px;">
              ${(bd.shots || []).map((s) => {
                const frameUrl = `/api/video/frame?taskId=${encodeURIComponent(taskId)}&refId=${encodeURIComponent(activeRef.id)}&file=${encodeURIComponent(s.frameFile)}`;
                return `
                  <div class="vsw-shot-row">
                    <div class="vsw-shot-frame">
                      <img src="${frameUrl}" loading="lazy" decoding="async" alt="shot ${s.index}" />
                      <span class="vsw-shot-time">#${s.index} · ${fmtDuration(s.start)}-${fmtDuration(s.end)}</span>
                    </div>
                    <div style="display:flex;flex-direction:column;gap:6px;">
                      <div style="font-size:13px;color:var(--ink);line-height:1.5;"><strong>口播：</strong>${esc(s.transcript || '（无语音/画面转场）')}</div>
                      <div style="display:grid;grid-template-columns:140px 1fr;gap:6px;">
                        <input type="text" class="input" id="vsw-shot-type-${s.index}" value="${esc(s.shotType || '')}" placeholder="景别/类型" />
                        <input type="text" class="input" id="vsw-shot-note-${s.index}" value="${esc(s.visualNote || '')}" placeholder="拉片笔记..." />
                      </div>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        `}
      `;
    }

    // STAGES 4 ~ 7 PLACEHOLDER WITH REAL CONTEXT PREVIEW
    const stageMeta = (payload.stages || []).find((s) => s.id === activeStage) || { step: '?', label: activeStage };
    const roadMap = {
      breakdown: {
        desc: '选中对标视频后，自动通过 ffmpeg/PySceneDetect 切镜抽帧 + SenseVoice 转逐字稿 + 通用 AI Bus (Vision/LLM) 输出结构化拉片分镜表。',
        readyHint: `当前已勾选 ${selectedRefs.length} 条对标视频等待拆解（Phase B · 阶段 2 即将点亮）。`
      },
      script: {
        desc: '基于拆解出的爆款结构模板，调用通用 AI 底座辅助生成口播文案、分镜表与首尾帧 Prompt。',
        readyHint: '可先使用右侧「🤖 AI 深度对话」构思脚本，或点击右上角「📄 切回通用工作区」在 01_文案脚本 中编写。'
      },
      voice: {
        desc: '按分镜脚本调用本机 CosyVoice / IndexTTS / edge-tts 生成配音并自动产出字级对齐字幕。',
        readyHint: `本机工具状态：CosyVoice ${payload.env?.localTools?.['cosyvoice-v2'] ? '已就绪' : '未检测'}。`
      },
      edit: {
        desc: '支持两种路线：通过 v2 Micro-App (iframe + postMessage) 协议挂载本地 OpenCut / Kanvis Studio 3.0，或一键生成剪映草稿 / HyperFrames 渲染导出。',
        readyHint: `本机工具状态：OpenCut ${payload.env?.localTools?.['opencut'] ? '已就绪' : '未检测'}，HyperFrames ${payload.env?.localTools?.['hyperframes'] ? '已就绪' : '未检测'}。`
      },
      publish: {
        desc: '将成片与多平台差异化标题/标签推送至麦田（mdldm-maitian）7 平台发布中控，并回流 T+1/T+3/T+7 播放与互动数据完成闭环复盘。',
        readyHint: `已设定目标发布平台 ${(studio.brief?.targetPlatforms || []).length} 个。`
      }
    };
    const info = roadMap[activeStage] || { desc: '即将按流水线逐步点亮。', readyHint: '' };
    return `
      <div class="vsw-card">
        <div class="vsw-card-head">
          <strong style="font-size:15px;">${stageMeta.step}. ${esc(stageMeta.label)}（下一阶段待点亮）</strong>
          <button class="btn btn-sm btn-primary" data-goto-stage="references">← 返回第 2 步：对标素材库</button>
        </div>
        <p style="font-size:13.5px;color:var(--ink-2);margin:0 0 10px;">${esc(info.desc)}</p>
        <div style="padding:10px 12px;border-radius:8px;background:var(--surface-warm);border:1px solid var(--border);font-size:12.5px;color:var(--ink-2);">
          ${esc(info.readyHint)}
        </div>
      </div>
    `;
  }

  function render() {
    if (!payload) {
      container.innerHTML = '<div class="wp-loading-card">⏳ 正在加载视频流水线数据...</div>';
      return;
    }
    const stages = payload.stages || [];
    const refsCount = (payload.studio?.references || []).length;

    container.innerHTML = `
      <div class="vsw-wrap">
        <div class="vsw-stepper">
          ${stages.map((s) => `
            <button type="button" class="vsw-step ${activeStage === s.id ? 'active' : ''} ${!s.ready ? 'future' : ''}" data-goto-stage="${esc(s.id)}">
              <span class="vsw-step-num">STEP 0${s.step}${s.id === 'references' && refsCount ? ` · ${refsCount}` : ''}</span>
              <span class="vsw-step-name">${esc(s.label)}</span>
            </button>
          `).join('')}
        </div>

        ${renderStageBody()}
      </div>
    `;

    renderJobsInline();

    // Wire cookie mode dropdown visibility
    const cSel = container.querySelector('#vsw-cookie-mode');
    if (cSel) {
      cSel.onchange = () => {
        cookieMode = cSel.value;
        const fileEl = container.querySelector('#vsw-cookie-file');
        if (fileEl) fileEl.style.display = cookieMode === 'file' ? 'inline-block' : 'none';
      };
    }

    // Wire local upload dropzone
    const dz = container.querySelector('#vsw-dropzone');
    const fi = container.querySelector('#vsw-file-input');
    if (dz && fi) {
      dz.onclick = () => fi.click();
      fi.onchange = () => uploadLocalFiles(fi.files);
      dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('over'); };
      dz.ondragleave = () => dz.classList.remove('over');
      dz.ondrop = (e) => {
        e.preventDefault();
        dz.classList.remove('over');
        uploadLocalFiles(e.dataTransfer?.files);
      };
    }

    container.onclick = (ev) => {
      // On-demand Range 206 video playback when clicking media cover
      const playBox = ev.target.closest('[data-play-url]');
      if (playBox && !playBox.querySelector('video')) {
        const url = playBox.dataset.playUrl;
        playBox.innerHTML = `<video src="${esc(url)}" controls autoplay playsinline preload="metadata"></video>`;
        return;
      }

      const el = ev.target.closest(
        '[data-goto-stage], [data-brief-plat], [data-import-tab], [data-ref-filter], [data-action], [data-toggle-breakdown], [data-save-note], [data-delete-ref], [data-cancel-job], [data-open-task], [data-start-bd], [data-bd-select], [data-bd-run], [data-bd-ai], [data-bd-prompt], [data-bd-save], [data-bd-adopt], [data-bd-copy-text]'
      );
      if (!el) return;

      if (el.dataset.startBd) {
        const rid = el.dataset.startBd;
        bdSelectedRefId = rid;
        saveStage('breakdown');
        const r = (payload.studio?.references || []).find((x) => x.id === rid);
        if (r && r.breakdownStatus !== 'done' && !bdCache.get(rid)) startBreakdownJob(rid);
        return;
      }
      if (el.dataset.bdSelect) { bdSelectedRefId = el.dataset.bdSelect; render(); return; }
      if (el.dataset.bdRun) { startBreakdownJob(el.dataset.bdRun); return; }
      if (el.dataset.bdAi) { runBdAiAnalyze(el.dataset.bdAi); return; }
      if (el.dataset.bdPrompt) { copyBdPrompt(el.dataset.bdPrompt); return; }
      if (el.dataset.bdSave) { saveBdEdits(el.dataset.bdSave); return; }
      if (el.dataset.bdAdopt) { toggleBdAdopt(el.dataset.bdAdopt, el.dataset.next === '1'); return; }
      if (el.dataset.bdCopyText) {
        const bd = bdCache.get(el.dataset.bdCopyText);
        if (bd?.fullText) navigator.clipboard.writeText(bd.fullText).then(() => ctx.toast('已复制完整逐字稿'));
        return;
      }

      if (el.dataset.gotoStage) { saveStage(el.dataset.gotoStage); return; }
      if (el.dataset.briefPlat) {
        const pid = el.dataset.briefPlat;
        const arr = new Set(payload.studio.brief.targetPlatforms || []);
        if (arr.has(pid)) arr.delete(pid);
        else arr.add(pid);
        payload.studio.brief.targetPlatforms = Array.from(arr);
        render();
        return;
      }
      if (el.dataset.importTab) { importTab = el.dataset.importTab; render(); return; }
      if (el.dataset.refFilter) { refFilter = el.dataset.refFilter; render(); return; }
      if (el.dataset.openTask) { ctx.enterTask(el.dataset.openTask); return; }
      if (el.dataset.toggleBreakdown) {
        toggleBreakdownFlag(el.dataset.toggleBreakdown, el.dataset.nextVal === '1');
        return;
      }
      if (el.dataset.saveNote) {
        const rid = el.dataset.saveNote;
        const inp = container.querySelector(`[data-note-input="${CSS.escape(rid)}"]`);
        saveRefNotes(rid, inp ? inp.value : '');
        return;
      }
      if (el.dataset.deleteRef) { deleteRef(el.dataset.deleteRef); return; }
      if (el.dataset.cancelJob) { window.WP?.jobs?.cancel(el.dataset.cancelJob); return; }

      const action = el.dataset.action;
      if (action === 'save-brief') saveBrief();
      else if (action === 'submit-fetch') submitFetchUrls();
      else if (action === 'import-local') importLocalPath();
      else if (action === 'open-res-drawer') ctx.openResourceDrawer({ tab: 'idea', category: '03_视频制作' });
      else if (action === 'open-refs-dir') {
        ctx.api(`${API_BASE}/projects/${encodeURIComponent(taskId)}/open-refs`, { method: 'POST' })
          .then(() => ctx.toast('已在资源管理器打开对标素材目录'))
          .catch((e) => ctx.toast(e.message));
      }
    };
  }

  if (payload) {
    render();
    loadProject().catch(() => {});
  } else {
    await loadProject();
  }

  async function loadBreakdown(refId) {
    if (!refId || bdCache.get(refId) === null) return;
    bdCache.set(refId, null);
    try {
      const res = await ctx.api(`/api/video/projects/${encodeURIComponent(taskId)}/breakdowns/${encodeURIComponent(refId)}`);
      bdCache.set(refId, res.breakdown || null);
      if (!destroyed) render();
    } catch {
      bdCache.set(refId, null);
    }
  }

  function pollBdJob() {
    if (bdPollTimer) clearTimeout(bdPollTimer);
    if (!bdJob || bdJob.status !== 'running' || destroyed) return;
    bdPollTimer = setTimeout(async () => {
      try {
        const res = await ctx.api(`/api/video/jobs/${encodeURIComponent(bdJob.id)}`);
        if (res.job) {
          bdJob = res.job;
          if (bdJob.status === 'done') {
            bdCache.set(bdJob.refId, bdJob.breakdown || null);
            await loadProject();
            ctx.toast('拆解拉片完成');
          } else if (bdJob.status === 'running') {
            pollBdJob();
          }
          if (!destroyed) render();
        }
      } catch {}
    }, 1500);
  }

  async function startBreakdownJob(refId) {
    try {
      const res = await ctx.api(`/api/video/projects/${encodeURIComponent(taskId)}/references/${encodeURIComponent(refId)}/breakdown`, {
        method: 'POST',
        body: JSON.stringify({})
      });
      if (res.job) {
        bdJob = res.job;
        ctx.toast('已启动镜头切分与 SenseVoice 拆解');
        render();
        pollBdJob();
      }
    } catch (e) {
      ctx.toast(e.message || '启动拆解失败');
    }
  }

  async function runBdAiAnalyze(refId) {
    ctx.toast('正在调用 AI 生成拉片洞察...');
    try {
      const res = await ctx.api(`/api/video/projects/${encodeURIComponent(taskId)}/breakdowns/${encodeURIComponent(refId)}/ai-analyze`, {
        method: 'POST',
        body: JSON.stringify({})
      });
      bdCache.set(refId, res.breakdown);
      render();
      ctx.toast('AI 深度拉片完成');
    } catch (e) {
      ctx.toast(e.message || 'AI 分析失败');
    }
  }

  async function copyBdPrompt(refId) {
    try {
      const res = await ctx.api(`/api/video/projects/${encodeURIComponent(taskId)}/breakdowns/${encodeURIComponent(refId)}/prompt`);
      await navigator.clipboard.writeText(res.prompt || '');
      ctx.toast('已复制拉片 Prompt');
    } catch (e) {
      ctx.toast(e.message || '复制失败');
    }
  }

  async function saveBdEdits(refId) {
    const bd = bdCache.get(refId);
    if (!bd) return;
    const shots = (bd.shots || []).map((s) => ({
      index: s.index,
      shotType: container.querySelector(`#vsw-shot-type-${s.index}`)?.value ?? s.shotType,
      visualNote: container.querySelector(`#vsw-shot-note-${s.index}`)?.value ?? s.visualNote
    }));
    try {
      const res = await ctx.api(`/api/video/projects/${encodeURIComponent(taskId)}/breakdowns/${encodeURIComponent(refId)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          aiAnalysis: {
            hookAnalysis: container.querySelector('#vsw-ai-hook')?.value ?? '',
            structureSummary: container.querySelector('#vsw-ai-struct')?.value ?? '',
            pacingStyle: container.querySelector('#vsw-ai-pace')?.value ?? '',
            reusableFormula: container.querySelector('#vsw-ai-formula')?.value ?? ''
          },
          shots
        })
      });
      bdCache.set(refId, res.breakdown);
      ctx.toast('拉片笔记已保存');
    } catch (e) {
      ctx.toast(e.message || '保存失败');
    }
  }

  async function toggleBdAdopt(refId, adopted) {
    try {
      const res = await ctx.api(`/api/video/projects/${encodeURIComponent(taskId)}/breakdowns/${encodeURIComponent(refId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ adopted })
      });
      bdCache.set(refId, res.breakdown);
      render();
      ctx.toast(adopted ? '已采纳为本片参考公式' : '已取消采纳');
    } catch (e) {
      ctx.toast(e.message);
    }
  }

  return () => {
    destroyed = true;
    if (bdPollTimer) clearTimeout(bdPollTimer);
    container.onclick = null;
    for (const fn of unwatchFns) {
      try { fn(); } catch {}
    }
  };
}
