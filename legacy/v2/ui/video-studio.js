/**
 * Video Creation Studio Hub (03_视频制作)
 * Phase 1: Idea -> Video Project + 7-Platform Benchmark Video Fetcher & Library
 */
(function () {
  const vsState = {
    mode: 'studio', // 'studio' | 'tasks'
    loading: false,
    loaded: false,
    overview: null,
    selectedProjectId: '',
    activeStage: 'references',
    platformFilter: 'ALL',
    onlySelectedBreakdown: false,
    jobs: {}, // jobId -> job
    pollTimer: null,
    previewRef: null,
    showCreateModal: false,
    createFromIdeaId: '',
    selectedRefForBd: '',
    breakdowns: {}, // `${taskId}:${refId}` -> breakdown
    bdLoading: false
  };

  window.vsState = vsState;

  function ensureStyles() {
    if (document.getElementById('video-studio-styles')) return;
    const style = document.createElement('style');
    style.id = 'video-studio-styles';
    style.textContent = `
      .vs-shell { display: flex; flex-direction: column; gap: 16px; }
      .vs-topbar {
        display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px;
        background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 14px 18px;
      }
      .vs-title-group { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
      .vs-title-group h2 { margin: 0; font-family: var(--font-display); font-size: 19px; color: var(--ink); }
      .vs-tool-pill {
        display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; font-family: var(--font-mono);
        padding: 3px 9px; border-radius: 999px; border: 1px solid var(--border); background: var(--surface-warm); color: var(--ink-2);
      }
      .vs-tool-pill.ok { border-color: rgba(45, 106, 79, 0.35); color: var(--pine); }
      .vs-tool-pill.bad { border-color: rgba(185, 28, 28, 0.35); color: var(--danger); }

      .vs-mode-switch { display: inline-flex; background: var(--surface-warm); border: 1px solid var(--border); border-radius: 10px; padding: 3px; gap: 3px; }
      .vs-mode-btn {
        border: none; background: transparent; padding: 6px 12px; border-radius: 7px; font-size: 12.5px;
        color: var(--ink-2); cursor: pointer; font-weight: 500;
      }
      .vs-mode-btn.active { background: var(--surface); color: var(--ink); box-shadow: 0 1px 3px rgba(0,0,0,0.08); font-weight: 600; }

      .vs-layout { display: grid; grid-template-columns: 270px minmax(0, 1fr); gap: 16px; align-items: start; }
      @media (max-width: 960px) { .vs-layout { grid-template-columns: 1fr; } }

      .vs-sidebar {
        display: flex; flex-direction: column; gap: 12px;
        background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 14px;
      }
      .vs-sec-head { display: flex; align-items: center; justify-content: space-between; font-size: 12px; font-weight: 600; color: var(--ink-2); letter-spacing: 0.03em; }
      .vs-proj-list { display: flex; flex-direction: column; gap: 8px; max-height: 400px; overflow-y: auto; }
      .vs-proj-item {
        border: 1px solid var(--border); border-radius: 10px; padding: 10px 11px; cursor: pointer;
        background: var(--bg); transition: border-color 0.15s, background 0.15s;
      }
      .vs-proj-item:hover { border-color: var(--accent); }
      .vs-proj-item.active { border-color: var(--accent); background: var(--surface-warm); box-shadow: 0 0 0 2px rgba(217, 119, 6, 0.12); }
      .vs-proj-id { font-family: var(--font-mono); font-size: 11px; color: var(--ink-3); }
      .vs-proj-title { font-size: 13.5px; font-weight: 600; color: var(--ink); margin: 3px 0 6px; line-height: 1.35; }
      .vs-proj-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 11px; color: var(--ink-3); }

      .vs-idea-list { display: flex; flex-direction: column; gap: 7px; max-height: 260px; overflow-y: auto; }
      .vs-idea-item {
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
        border: 1px dashed var(--border); border-radius: 9px; padding: 8px 10px; background: var(--surface-warm);
      }
      .vs-idea-name { font-size: 12.5px; color: var(--ink); font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

      .vs-main { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
      .vs-card { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 16px 18px; }

      .vs-pipeline {
        display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px;
        background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 10px;
      }
      @media (max-width: 1100px) { .vs-pipeline { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
      .vs-step {
        border: 1px solid var(--border); border-radius: 10px; padding: 8px 9px; cursor: pointer;
        background: var(--bg); text-align: left; transition: all 0.15s;
      }
      .vs-step.active { border-color: var(--accent); background: var(--surface-warm); }
      .vs-step.locked { opacity: 0.68; }
      .vs-step-num { font-family: var(--font-mono); font-size: 10.5px; color: var(--ink-3); display: flex; justify-content: space-between; }
      .vs-step-label { font-size: 12.5px; font-weight: 600; color: var(--ink); margin-top: 2px; }

      .vs-plat-pills { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
      .vs-plat-pill {
        display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 999px;
        font-size: 12px; border: 1px solid var(--border); background: var(--bg); color: var(--ink-2); cursor: pointer;
      }
      .vs-plat-pill.active { background: var(--ink); color: #fff; border-color: var(--ink); }

      .vs-fetch-box { display: flex; flex-direction: column; gap: 10px; }
      .vs-fetch-row { display: grid; grid-template-columns: 1fr auto auto; gap: 8px; align-items: center; }
      @media (max-width: 780px) { .vs-fetch-row { grid-template-columns: 1fr; } }
      .vs-dropzone {
        border: 1.5px dashed var(--border); border-radius: 10px; padding: 12px 14px;
        background: var(--surface-warm); display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
        font-size: 12.5px; color: var(--ink-2); transition: border-color 0.15s, background 0.15s;
      }
      .vs-dropzone.dragover { border-color: var(--accent); background: rgba(217, 119, 6, 0.08); }

      .vs-jobs { display: flex; flex-direction: column; gap: 8px; }
      .vs-job-row {
        border: 1px solid var(--border); border-radius: 10px; padding: 10px 12px; background: var(--bg);
        display: flex; flex-direction: column; gap: 6px;
      }
      .vs-progress-track { height: 6px; background: var(--border); border-radius: 999px; overflow: hidden; }
      .vs-progress-fill { height: 100%; background: var(--accent); transition: width 0.25s; }
      .vs-job-log {
        font-family: var(--font-mono); font-size: 11px; color: var(--ink-3); background: var(--surface);
        border: 1px solid var(--border); border-radius: 6px; padding: 6px 8px; max-height: 90px; overflow-y: auto; white-space: pre-wrap; word-break: break-all;
      }

      .vs-ref-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(270px, 1fr)); gap: 14px; }
      .vs-ref-card {
        border: 1px solid var(--border); border-radius: 12px; overflow: hidden; background: var(--bg);
        display: flex; flex-direction: column; transition: border-color 0.15s, transform 0.15s;
      }
      .vs-ref-card.selected { border-color: var(--ochre); box-shadow: 0 0 0 2px rgba(217, 119, 6, 0.18); }
      .vs-ref-thumb {
        position: relative; aspect-ratio: 16 / 9; background: #18181b; overflow: hidden;
        display: flex; align-items: center; justify-content: center; cursor: pointer;
      }
      .vs-ref-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
      .vs-ref-play {
        position: absolute; width: 42px; height: 42px; border-radius: 999px; background: rgba(0,0,0,0.62);
        color: #fff; display: flex; align-items: center; justify-content: center; font-size: 16px; border: 1.5px solid rgba(255,255,255,0.6);
      }
      .vs-ref-badge {
        position: absolute; top: 8px; left: 8px; padding: 2px 8px; border-radius: 999px;
        font-size: 11px; font-weight: 600; color: #fff; background: rgba(0,0,0,0.72);
      }
      .vs-ref-dur {
        position: absolute; bottom: 8px; right: 8px; padding: 2px 7px; border-radius: 6px;
        font-family: var(--font-mono); font-size: 11px; color: #fff; background: rgba(0,0,0,0.72);
      }
      .vs-ref-body { padding: 11px 12px; display: flex; flex-direction: column; gap: 7px; flex: 1; }
      .vs-ref-title { font-size: 13.5px; font-weight: 600; color: var(--ink); line-height: 1.38; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
      .vs-ref-stats { display: flex; flex-wrap: wrap; gap: 8px; font-size: 11.5px; color: var(--ink-3); font-family: var(--font-mono); }
      .vs-ref-actions { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-top: auto; padding-top: 6px; border-top: 1px solid var(--border); }

      .vs-modal-mask {
        position: fixed; inset: 0; z-index: 9999; background: rgba(15, 23, 42, 0.72);
        display: flex; align-items: center; justify-content: center; padding: 20px;
      }
      .vs-modal {
        background: var(--surface); border: 1px solid var(--border); border-radius: 16px;
        width: min(720px, 95vw); max-height: 90vh; overflow-y: auto; padding: 18px 20px; display: flex; flex-direction: column; gap: 12px;
      }
      .vs-video-player { width: 100%; max-height: 66vh; border-radius: 10px; background: #000; }

      .vs-bd-tabs { display: flex; gap: 8px; flex-wrap: wrap; }
      .vs-bd-tab {
        display: inline-flex; align-items: center; gap: 6px; padding: 7px 11px; border-radius: 10px;
        border: 1px solid var(--border); background: var(--bg); font-size: 12.5px; cursor: pointer; max-width: 260px;
      }
      .vs-bd-tab.active { border-color: var(--accent); background: var(--surface-warm); font-weight: 600; }
      .vs-bd-tab-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .vs-ai-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
      @media (max-width: 820px) { .vs-ai-grid { grid-template-columns: 1fr; } }
      .vs-ai-box { background: var(--surface-warm); border: 1px solid var(--border); border-radius: 10px; padding: 10px 12px; display: flex; flex-direction: column; gap: 5px; }
      .vs-ai-box label { font-size: 11.5px; font-weight: 600; color: var(--ink-2); }
      .vs-shot-list { display: flex; flex-direction: column; gap: 10px; }
      .vs-shot-row {
        display: grid; grid-template-columns: 160px minmax(0, 1fr); gap: 12px;
        border: 1px solid var(--border); border-radius: 11px; padding: 10px; background: var(--bg);
      }
      @media (max-width: 720px) { .vs-shot-row { grid-template-columns: 1fr; } }
      .vs-shot-frame { position: relative; aspect-ratio: 16 / 9; border-radius: 8px; overflow: hidden; background: #18181b; cursor: pointer; }
      .vs-shot-frame img { width: 100%; height: 100%; object-fit: cover; display: block; }
      .vs-shot-time {
        position: absolute; bottom: 5px; left: 5px; background: rgba(0,0,0,0.75); color: #fff;
        font-family: var(--font-mono); font-size: 10.5px; padding: 2px 6px; border-radius: 5px;
      }
    `;
    document.head.appendChild(style);
  }

  function fmtDuration(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    if (!s) return '--:--';
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    return h > 0
      ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
      : `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function fmtCount(n) {
    const num = Number(n) || 0;
    if (!num) return '';
    if (num >= 10000) return `${(num / 10000).toFixed(1)}万`;
    return String(num);
  }

  function fmtSize(bytes) {
    const b = Number(bytes) || 0;
    if (!b) return '';
    if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
    return `${Math.round(b / 1024)} KB`;
  }

  function getPlatformMeta(id) {
    const list = vsState.overview?.platforms || [];
    return list.find((p) => p.id === id) || { id: 'other', name: '其他', icon: '🌐', color: '#64748b' };
  }

  function getSelectedProject() {
    const list = vsState.overview?.projects || [];
    if (!list.length) return null;
    return list.find((p) => p.id === vsState.selectedProjectId) || list[0];
  }

  async function loadVideoOverview(forceTools = false) {
    vsState.loading = true;
    try {
      const data = await window.api(`/api/video/overview${forceTools ? '?forceTools=1' : ''}`);
      vsState.overview = data;
      vsState.loaded = true;
      if (!vsState.selectedProjectId && data.projects?.length) {
        vsState.selectedProjectId = data.projects[0].id;
      } else if (vsState.selectedProjectId && !data.projects?.some((p) => p.id === vsState.selectedProjectId)) {
        vsState.selectedProjectId = data.projects?.[0]?.id || '';
      }
    } finally {
      vsState.loading = false;
    }
  }

  function ensureJobPolling() {
    const hasRunning = Object.values(vsState.jobs).some((j) => j.status === 'running');
    if (!hasRunning) {
      if (vsState.pollTimer) {
        clearInterval(vsState.pollTimer);
        vsState.pollTimer = null;
      }
      return;
    }
    if (vsState.pollTimer) return;
    vsState.pollTimer = setInterval(async () => {
      const runningIds = Object.values(vsState.jobs).filter((j) => j.status === 'running').map((j) => j.id);
      if (!runningIds.length) {
        clearInterval(vsState.pollTimer);
        vsState.pollTimer = null;
        return;
      }
      let anyFinished = false;
      for (const jid of runningIds) {
        try {
          const res = await window.api(`/api/video/jobs/${encodeURIComponent(jid)}`);
          if (res.job) {
            vsState.jobs[jid] = res.job;
            if (res.job.status !== 'running') anyFinished = true;
          }
        } catch {}
      }
      if (anyFinished) {
        await loadVideoOverview(false);
        if (typeof window.showToast === 'function') window.showToast('对标视频拉取任务已更新');
      }
      renderVideoStudioView();
      ensureJobPolling();
    }, 1500);
  }

  // ==================== USER ACTIONS ====================
  window.vsSetMode = function (mode) {
    vsState.mode = mode === 'tasks' ? 'tasks' : 'studio';
    if (typeof window.renderDashboard === 'function') window.renderDashboard();
  };

  window.vsSelectProject = function (id) {
    vsState.selectedProjectId = id;
    vsState.platformFilter = 'ALL';
    vsState.selectedRefForBd = '';
    renderVideoStudioView();
  };

  window.vsSelectStage = async function (stageId) {
    vsState.activeStage = stageId;
    const proj = getSelectedProject();
    if (proj && (stageId === 'idea' || stageId === 'references' || stageId === 'breakdown')) {
      try {
        await window.api(`/api/video/projects/${encodeURIComponent(proj.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ currentStage: stageId })
        });
        proj.studio.currentStage = stageId;
      } catch {}
    }
    if (stageId === 'breakdown' && proj) {
      const refs = proj.studio?.references || [];
      if (!vsState.selectedRefForBd || !refs.some((r) => r.id === vsState.selectedRefForBd)) {
        const pick = refs.find((r) => r.breakdownStatus === 'done') || refs.find((r) => r.selectedForBreakdown) || refs[0];
        vsState.selectedRefForBd = pick ? pick.id : '';
      }
      if (vsState.selectedRefForBd) {
        await loadBreakdown(proj.id, vsState.selectedRefForBd);
      }
    }
    renderVideoStudioView();
  };

  window.vsRefreshTools = async function () {
    await loadVideoOverview(true);
    renderVideoStudioView();
    if (typeof window.showToast === 'function') window.showToast('已刷新本机视频工具状态');
  };

  window.vsOpenCreateModal = function (ideaId = '') {
    vsState.showCreateModal = true;
    vsState.createFromIdeaId = ideaId || '';
    renderVideoStudioView();
  };

  window.vsCloseCreateModal = function () {
    vsState.showCreateModal = false;
    vsState.createFromIdeaId = '';
    renderVideoStudioView();
  };

  window.vsSubmitCreateProject = async function () {
    const ideaSelect = document.getElementById('vs-new-idea');
    const titleInput = document.getElementById('vs-new-title');
    const goalInput = document.getElementById('vs-new-goal');
    const ideaId = ideaSelect ? ideaSelect.value : vsState.createFromIdeaId;
    const title = (titleInput?.value || '').trim();
    const goal = (goalInput?.value || '').trim();
    if (!ideaId && !title) {
      if (typeof window.showToast === 'function') window.showToast('请输入视频项目标题或选择一个 Idea');
      return;
    }
    try {
      const res = await window.api('/api/video/projects', {
        method: 'POST',
        body: JSON.stringify({ ideaId: ideaId || undefined, title: title || undefined, goal })
      });
      vsState.showCreateModal = false;
      vsState.createFromIdeaId = '';
      vsState.selectedProjectId = res.project.id;
      vsState.activeStage = 'references';
      await loadVideoOverview(false);
      if (typeof window.loadAll === 'function') window.loadAll();
      renderVideoStudioView();
      if (typeof window.showToast === 'function') window.showToast(`已立项：${res.project.id}`);
    } catch (e) {
      if (typeof window.showToast === 'function') window.showToast(e.message || '立项失败');
    }
  };

  window.vsQuickPromoteIdea = async function (ideaId, ideaTitle) {
    try {
      const res = await window.api('/api/video/projects', {
        method: 'POST',
        body: JSON.stringify({ ideaId })
      });
      vsState.selectedProjectId = res.project.id;
      vsState.activeStage = 'references';
      await loadVideoOverview(false);
      if (typeof window.loadAll === 'function') window.loadAll();
      renderVideoStudioView();
      if (typeof window.showToast === 'function') window.showToast(`已将 Idea「${ideaTitle}」转化为视频项目 ${res.project.id}`);
    } catch (e) {
      if (typeof window.showToast === 'function') window.showToast(e.message || '转化失败');
    }
  };

  window.vsToggleTargetPlatform = async function (platformId) {
    const proj = getSelectedProject();
    if (!proj) return;
    const set = new Set(proj.studio.targetPlatforms || []);
    if (set.has(platformId)) set.delete(platformId);
    else set.add(platformId);
    const next = [...set];
    try {
      await window.api(`/api/video/projects/${encodeURIComponent(proj.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ targetPlatforms: next })
      });
      proj.studio.targetPlatforms = next;
      renderVideoStudioView();
    } catch (e) {
      if (typeof window.showToast === 'function') window.showToast(e.message);
    }
  };

  window.vsStartFetch = async function () {
    const proj = getSelectedProject();
    if (!proj) return;
    const raw = (document.getElementById('vs-fetch-urls')?.value || '').trim();
    const platform = document.getElementById('vs-fetch-platform')?.value || 'auto';
    const cookieSource = document.getElementById('vs-fetch-cookie')?.value || 'none';
    const note = (document.getElementById('vs-fetch-note')?.value || '').trim();
    if (!raw) {
      if (typeof window.showToast === 'function') window.showToast('请先粘贴视频链接或分享文案');
      return;
    }

    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    let started = 0;
    for (const line of lines) {
      try {
        const res = await window.api(`/api/video/projects/${encodeURIComponent(proj.id)}/references/fetch`, {
          method: 'POST',
          body: JSON.stringify({ url: line, platform, cookieSource, note })
        });
        if (res.job) {
          vsState.jobs[res.job.id] = res.job;
          started++;
        }
      } catch (e) {
        if (typeof window.showToast === 'function') window.showToast(e.message || '拉取启动失败');
      }
    }
    if (started > 0) {
      const box = document.getElementById('vs-fetch-urls');
      if (box) box.value = '';
      if (typeof window.showToast === 'function') window.showToast(`已启动 ${started} 个对标视频拉取任务`);
      renderVideoStudioView();
      ensureJobPolling();
    }
  };

  window.vsAddManualRef = async function () {
    const proj = getSelectedProject();
    if (!proj) return;
    const raw = (document.getElementById('vs-fetch-urls')?.value || '').trim();
    const platform = document.getElementById('vs-fetch-platform')?.value || 'channels';
    const note = (document.getElementById('vs-fetch-note')?.value || '').trim();
    if (!raw && !note) {
      if (typeof window.showToast === 'function') window.showToast('请在上方输入链接或标题备注');
      return;
    }
    try {
      await window.api(`/api/video/projects/${encodeURIComponent(proj.id)}/references/manual`, {
        method: 'POST',
        body: JSON.stringify({
          url: raw,
          title: note || raw,
          platform: platform === 'auto' ? 'channels' : platform,
          note
        })
      });
      await loadVideoOverview(false);
      renderVideoStudioView();
      if (typeof window.showToast === 'function') window.showToast('已登记对标视频链接');
    } catch (e) {
      if (typeof window.showToast === 'function') window.showToast(e.message || '登记失败');
    }
  };

  window.vsUploadLocalFiles = async function (files) {
    const proj = getSelectedProject();
    if (!proj || !files || !files.length) return;
    const platform = document.getElementById('vs-fetch-platform')?.value || 'channels';
    const rawUrl = (document.getElementById('vs-fetch-urls')?.value || '').trim();
    const note = (document.getElementById('vs-fetch-note')?.value || '').trim();
    const usePlatform = platform === 'auto' ? 'channels' : platform;

    let okCount = 0;
    for (const file of Array.from(files)) {
      try {
        const qs = new URLSearchParams({
          filename: file.name,
          platform: usePlatform,
          url: rawUrl,
          note
        });
        const resp = await fetch(`/api/video/projects/${encodeURIComponent(proj.id)}/references/upload-raw?${qs.toString()}`, {
          method: 'POST',
          body: file
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || '上传失败');
        okCount++;
      } catch (e) {
        if (typeof window.showToast === 'function') window.showToast(`${file.name}: ${e.message}`);
      }
    }
    if (okCount > 0) {
      await loadVideoOverview(false);
      renderVideoStudioView();
      if (typeof window.showToast === 'function') window.showToast(`已导入 ${okCount} 个本地对标视频`);
    }
  };

  window.vsToggleBreakdown = async function (refId, nextVal) {
    const proj = getSelectedProject();
    if (!proj) return;
    try {
      await window.api(`/api/video/projects/${encodeURIComponent(proj.id)}/references/${encodeURIComponent(refId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ selectedForBreakdown: nextVal })
      });
      const item = (proj.studio.references || []).find((r) => r.id === refId);
      if (item) item.selectedForBreakdown = nextVal;
      renderVideoStudioView();
    } catch (e) {
      if (typeof window.showToast === 'function') window.showToast(e.message);
    }
  };

  window.vsEditRefNote = async function (refId) {
    const proj = getSelectedProject();
    if (!proj) return;
    const item = (proj.studio.references || []).find((r) => r.id === refId);
    if (!item) return;
    const nextNote = window.prompt('输入对标笔记（例如：前3秒Hook、节奏、运镜亮点）：', item.note || '');
    if (nextNote === null) return;
    try {
      await window.api(`/api/video/projects/${encodeURIComponent(proj.id)}/references/${encodeURIComponent(refId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ note: nextNote })
      });
      item.note = nextNote;
      renderVideoStudioView();
    } catch (e) {
      if (typeof window.showToast === 'function') window.showToast(e.message);
    }
  };

  window.vsDeleteRef = async function (refId) {
    const proj = getSelectedProject();
    if (!proj) return;
    if (!window.confirm('确定删除该对标视频及其本地文件吗？')) return;
    try {
      await window.api(`/api/video/projects/${encodeURIComponent(proj.id)}/references/${encodeURIComponent(refId)}`, {
        method: 'DELETE'
      });
      await loadVideoOverview(false);
      renderVideoStudioView();
      if (typeof window.showToast === 'function') window.showToast('已删除对标视频');
    } catch (e) {
      if (typeof window.showToast === 'function') window.showToast(e.message);
    }
  };

  window.vsOpenRefsDir = async function () {
    const proj = getSelectedProject();
    if (!proj) return;
    await window.api(`/api/video/projects/${encodeURIComponent(proj.id)}/open-refs`, { method: 'POST' });
  };

  window.vsPreviewRef = function (refId, seekSec = 0) {
    const proj = getSelectedProject();
    if (!proj) return;
    const item = (proj.studio.references || []).find((r) => r.id === refId);
    if (!item || !item.fileRelPath) {
      if (item?.url) window.open(item.url, '_blank');
      return;
    }
    vsState.previewRef = { taskId: proj.id, ref: item, seekSec: Number(seekSec) || 0 };
    renderVideoStudioView();
  };

  async function loadBreakdown(taskId, refId) {
    if (!taskId || !refId) return null;
    const key = `${taskId}:${refId}`;
    vsState.bdLoading = true;
    try {
      const res = await window.api(`/api/video/projects/${encodeURIComponent(taskId)}/breakdowns/${encodeURIComponent(refId)}`);
      vsState.breakdowns[key] = res.breakdown;
      return res.breakdown;
    } catch {
      vsState.breakdowns[key] = null;
      return null;
    } finally {
      vsState.bdLoading = false;
    }
  }

  window.vsSelectBdRef = async function (refId) {
    const proj = getSelectedProject();
    vsState.selectedRefForBd = refId;
    if (proj) await loadBreakdown(proj.id, refId);
    renderVideoStudioView();
  };

  window.vsStartBreakdown = async function (refId, switchStage = true) {
    const proj = getSelectedProject();
    if (!proj) return;
    vsState.selectedRefForBd = refId;
    if (switchStage) vsState.activeStage = 'breakdown';
    try {
      const res = await window.api(`/api/video/projects/${encodeURIComponent(proj.id)}/references/${encodeURIComponent(refId)}/breakdown`, {
        method: 'POST',
        body: JSON.stringify({})
      });
      if (res.job) {
        vsState.jobs[res.job.id] = res.job;
        if (typeof window.showToast === 'function') window.showToast('已启动镜头切分与 SenseVoice 拆解');
        renderVideoStudioView();
        ensureJobPolling();
      }
    } catch (e) {
      if (typeof window.showToast === 'function') window.showToast(e.message || '启动拆解失败');
    }
  };

  window.vsRunAiAnalyze = async function (refId) {
    const proj = getSelectedProject();
    if (!proj) return;
    if (typeof window.showToast === 'function') window.showToast('正在调用 AI 生成拉片洞察...');
    try {
      const res = await window.api(`/api/video/projects/${encodeURIComponent(proj.id)}/breakdowns/${encodeURIComponent(refId)}/ai-analyze`, {
        method: 'POST',
        body: JSON.stringify({})
      });
      vsState.breakdowns[`${proj.id}:${refId}`] = res.breakdown;
      renderVideoStudioView();
      if (typeof window.showToast === 'function') window.showToast('AI 深度拉片完成');
    } catch (e) {
      if (typeof window.showToast === 'function') window.showToast(e.message || 'AI 分析失败，请先检查 AI 设置');
    }
  };

  window.vsCopyBreakdownPrompt = async function (refId) {
    const proj = getSelectedProject();
    if (!proj) return;
    try {
      const res = await window.api(`/api/video/projects/${encodeURIComponent(proj.id)}/breakdowns/${encodeURIComponent(refId)}/prompt`);
      await navigator.clipboard.writeText(res.prompt || '');
      if (typeof window.showToast === 'function') window.showToast('已复制拉片 Prompt，可直接发给任意 AI');
    } catch (e) {
      if (typeof window.showToast === 'function') window.showToast(e.message || '复制失败');
    }
  };

  window.vsSaveBreakdownEdits = async function (refId) {
    const proj = getSelectedProject();
    if (!proj) return;
    const key = `${proj.id}:${refId}`;
    const bd = vsState.breakdowns[key];
    if (!bd) return;
    const hookVal = document.getElementById('vs-ai-hook')?.value ?? bd.aiAnalysis?.hookAnalysis ?? '';
    const structVal = document.getElementById('vs-ai-struct')?.value ?? bd.aiAnalysis?.structureSummary ?? '';
    const paceVal = document.getElementById('vs-ai-pace')?.value ?? bd.aiAnalysis?.pacingStyle ?? '';
    const formulaVal = document.getElementById('vs-ai-formula')?.value ?? bd.aiAnalysis?.reusableFormula ?? '';

    const shotPatches = (bd.shots || []).map((s) => ({
      index: s.index,
      shotType: document.getElementById(`vs-shot-type-${s.index}`)?.value ?? s.shotType,
      visualNote: document.getElementById(`vs-shot-note-${s.index}`)?.value ?? s.visualNote
    }));

    try {
      const res = await window.api(`/api/video/projects/${encodeURIComponent(proj.id)}/breakdowns/${encodeURIComponent(refId)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          aiAnalysis: {
            hookAnalysis: hookVal,
            structureSummary: structVal,
            pacingStyle: paceVal,
            reusableFormula: formulaVal
          },
          shots: shotPatches
        })
      });
      vsState.breakdowns[key] = res.breakdown;
      if (typeof window.showToast === 'function') window.showToast('拉片笔记与结构已保存（同步至 breakdown.md）');
    } catch (e) {
      if (typeof window.showToast === 'function') window.showToast(e.message || '保存失败');
    }
  };

  window.vsToggleAdoptBreakdown = async function (refId, adopted) {
    const proj = getSelectedProject();
    if (!proj) return;
    try {
      const res = await window.api(`/api/video/projects/${encodeURIComponent(proj.id)}/breakdowns/${encodeURIComponent(refId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ adopted })
      });
      vsState.breakdowns[`${proj.id}:${refId}`] = res.breakdown;
      renderVideoStudioView();
      if (typeof window.showToast === 'function') window.showToast(adopted ? '已采纳为本片参考公式' : '已取消采纳');
    } catch (e) {
      if (typeof window.showToast === 'function') window.showToast(e.message);
    }
  };

  window.vsClosePreview = function () {
    vsState.previewRef = null;
    renderVideoStudioView();
  };

  window.vsSetPlatformFilter = function (pid) {
    vsState.platformFilter = pid;
    renderVideoStudioView();
  };

  window.vsToggleOnlyBreakdown = function () {
    vsState.onlySelectedBreakdown = !vsState.onlySelectedBreakdown;
    renderVideoStudioView();
  };

  // ==================== RENDER ====================
  function renderModals(esc) {
    let html = '';

    if (vsState.showCreateModal) {
      const ideas = vsState.overview?.ideas || [];
      html += `
        <div class="vs-modal-mask" onclick="if(event.target===this)vsCloseCreateModal()">
          <div class="vs-modal">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <h3 style="margin:0;font-family:var(--font-display);">🎬 新建 / 从 Idea 立项视频</h3>
              <button class="btn btn-xs btn-ghost" onclick="vsCloseCreateModal()">✕</button>
            </div>
            <label style="font-size:12.5px;color:var(--ink-2);">从 01_idea记录 转化（可选）</label>
            <select class="select" id="vs-new-idea" onchange="const opt=this.selectedOptions[0]; if(opt && opt.dataset.title){ document.getElementById('vs-new-title').value=opt.dataset.title; }">
              <option value="">— 直接新建空白视频项目 —</option>
              ${ideas.map((i) => `<option value="${esc(i.id)}" data-title="${esc(i.title)}" ${vsState.createFromIdeaId === i.id ? 'selected' : ''}>${esc(i.id)} · ${esc(i.title)}</option>`).join('')}
            </select>
            <label style="font-size:12.5px;color:var(--ink-2);">视频项目标题</label>
            <input type="text" class="input" id="vs-new-title" placeholder="例如：用本地开源工具拼一套 AI 视频工作台" />
            <label style="font-size:12.5px;color:var(--ink-2);">核心目标 / 预期受众（可选）</label>
            <textarea class="input" id="vs-new-goal" rows="3" placeholder="这条视频想解决什么痛点？核心亮点是什么？"></textarea>
            <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:6px;">
              <button class="btn btn-sm" onclick="vsCloseCreateModal()">取消</button>
              <button class="btn btn-sm btn-primary" onclick="vsSubmitCreateProject()">确认立项</button>
            </div>
          </div>
        </div>
      `;
    }

    if (vsState.previewRef) {
      const { taskId, ref, seekSec } = vsState.previewRef;
      const mediaUrl = `/api/video/media?taskId=${encodeURIComponent(taskId)}&path=${encodeURIComponent(ref.fileRelPath)}${seekSec ? `#t=${seekSec}` : ''}`;
      const pm = getPlatformMeta(ref.platform);
      html += `
        <div class="vs-modal-mask" onclick="if(event.target===this)vsClosePreview()">
          <div class="vs-modal" style="width:min(880px,96vw);">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
              <div style="min-width:0;">
                <span style="font-size:12px;color:var(--ink-3);">${pm.icon} ${esc(pm.name)} · ${esc(ref.author || '本地视频')}</span>
                <h3 style="margin:2px 0 0;font-size:15px;">${esc(ref.title)}</h3>
              </div>
              <button class="btn btn-xs btn-ghost" onclick="vsClosePreview()">✕ 关闭</button>
            </div>
            <video class="vs-video-player" controls autoplay src="${mediaUrl}"></video>
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;font-size:12px;color:var(--ink-2);">
              <span>时长 ${fmtDuration(ref.duration)} ${fmtSize(ref.fileSize) ? '· ' + fmtSize(ref.fileSize) : ''}</span>
              <div style="display:flex;gap:8px;">
                <button class="btn btn-xs ${ref.selectedForBreakdown ? 'btn-primary' : ''}" onclick="vsToggleBreakdown('${esc(ref.id)}', ${!ref.selectedForBreakdown}); vsState.previewRef.ref.selectedForBreakdown=${!ref.selectedForBreakdown};">
                  ${ref.selectedForBreakdown ? '⭐ 已选为拆解对象' : '☆ 选为拆解对象'}
                </button>
                ${ref.url ? `<a class="btn btn-xs" href="${esc(ref.url)}" target="_blank" style="text-decoration:none;">原链接 ↗</a>` : ''}
              </div>
            </div>
          </div>
        </div>
      `;
    }

    return html;
  }

  function renderBreakdownStage(proj, esc) {
    const refs = proj.studio?.references || [];
    const sortedRefs = [...refs].sort((a, b) => Number(Boolean(b.selectedForBreakdown)) - Number(Boolean(a.selectedForBreakdown)));
    if (!sortedRefs.length) {
      return `
        <div class="vs-card" style="text-align:center;padding:42px 20px;">
          <div style="font-size:30px;margin-bottom:8px;">🎞</div>
          <h3 style="margin:0 0 8px;font-family:var(--font-display);">暂无可拆解的对标视频</h3>
          <p style="margin:0 0 16px;color:var(--ink-2);font-size:13.5px;">请先在第 2 步拉取或上传至少 1 条对标视频。</p>
          <button class="btn btn-sm btn-primary" onclick="vsSelectStage('references')">← 前往第 2 步拉取对标</button>
        </div>
      `;
    }

    const activeRef = sortedRefs.find((r) => r.id === vsState.selectedRefForBd) || sortedRefs[0];
    const bdKey = `${proj.id}:${activeRef.id}`;
    const bd = vsState.breakdowns[bdKey];
    const activeJob = Object.values(vsState.jobs).reverse().find((j) => j.taskId === proj.id && j.refId === activeRef.id && j.type === 'breakdown');

    if (bd === undefined && activeRef.breakdownStatus === 'done' && !vsState.bdLoading) {
      loadBreakdown(proj.id, activeRef.id).then(() => renderVideoStudioView());
    }

    const ai = bd?.aiAnalysis || {};
    const tools = vsState.overview?.tools || {};

    return `
      <div class="vs-card" style="display:flex;flex-direction:column;gap:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <div>
            <strong style="font-size:14px;">🔬 对标视频拆解工作台</strong>
            <span style="font-size:12px;color:var(--ink-3);margin-left:8px;">优先展示「⭐ 已选拆解」样本，点击即可切换</span>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <span class="vs-tool-pill ${tools.sensevoice?.ok ? 'ok' : 'bad'}">SenseVoice ${tools.sensevoice?.ok ? '✓' : '✗'}</span>
            <span class="vs-tool-pill ${tools.ai?.ok ? 'ok' : ''}">AI ${tools.ai?.ok ? '✓ ' + esc(tools.ai.model) : '未配Key（可复制Prompt）'}</span>
          </div>
        </div>

        <div class="vs-bd-tabs">
          ${sortedRefs.map((r) => {
            const pm = getPlatformMeta(r.platform);
            const isActive = r.id === activeRef.id;
            const statusIcon = r.breakdownStatus === 'done' ? '✓' : r.breakdownStatus === 'running' ? '⏳' : '○';
            return `
              <button class="vs-bd-tab ${isActive ? 'active' : ''}" onclick="vsSelectBdRef('${esc(r.id)}')">
                <span>${r.selectedForBreakdown ? '⭐' : pm.icon}</span>
                <span class="vs-bd-tab-name" title="${esc(r.title)}">${esc(r.title)}</span>
                <span style="font-family:var(--font-mono);font-size:11px;color:var(--ink-3);">${statusIcon}</span>
              </button>
            `;
          }).join('')}
        </div>

        ${activeJob && activeJob.status === 'running' ? `
          <div class="vs-job-row">
            <div style="display:flex;justify-content:space-between;font-size:12.5px;">
              <strong>⏳ 正在拆解：${esc(activeRef.title)}</strong>
              <span style="font-family:var(--font-mono);color:var(--accent);">${esc(activeJob.phase)} (${activeJob.progress}%)</span>
            </div>
            <div class="vs-progress-track"><div class="vs-progress-fill" style="width:${activeJob.progress}%;"></div></div>
            ${activeJob.logs?.length ? `<div class="vs-job-log">${esc(activeJob.logs.slice(-8).join('\n'))}</div>` : ''}
          </div>
        ` : ''}
      </div>

      ${!bd ? `
        <div class="vs-card" style="text-align:center;padding:38px 20px;">
          <div style="font-size:32px;margin-bottom:8px;">🔬</div>
          <h3 style="margin:0 0 8px;font-family:var(--font-display);">${esc(activeRef.title)}</h3>
          <p style="margin:0 auto 16px;max-width:520px;font-size:13px;color:var(--ink-2);line-height:1.6;">
            将自动调用 <code>ffmpeg</code> 切分镜头并抽帧 + <code>sensevoice-asr</code> 提取带时间轴的口播逐字稿
            ${tools.ai?.ok ? '+ AI 自动生成 Hook/结构/可复用公式' : '（当前未配置 AI Key，将生成基础分镜表并支持一键复制 Prompt）'}。
          </p>
          ${activeRef.fileRelPath
            ? `<button class="btn btn-primary" onclick="vsStartBreakdown('${esc(activeRef.id)}', false)">🚀 一键开始拆解拉片</button>`
            : `<div style="color:var(--danger);font-size:12.5px;">该条目暂无本地视频文件，请先回第 2 步下载或拖入视频文件。</div>`
          }
        </div>
      ` : `
        <div class="vs-card" style="display:flex;flex-direction:column;gap:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <strong style="font-size:14.5px;">🤖 AI 拉片洞察与复用公式</strong>
              <span class="vs-tool-pill">镜头 ${bd.shots?.length || 0}</span>
              <span class="vs-tool-pill">ASR: ${esc(bd.asrEngine || 'none')}</span>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button class="btn btn-xs ${bd.adopted ? 'btn-primary' : ''}" onclick="vsToggleAdoptBreakdown('${esc(activeRef.id)}', ${!bd.adopted})">
                ${bd.adopted ? '⭐ 已采纳为本片公式' : '☆ 采纳为本片公式'}
              </button>
              <button class="btn btn-xs" onclick="vsRunAiAnalyze('${esc(activeRef.id)}')">🤖 AI 深度拉片</button>
              <button class="btn btn-xs" onclick="vsCopyBreakdownPrompt('${esc(activeRef.id)}')">📋 复制拉片 Prompt</button>
              <button class="btn btn-xs btn-primary" onclick="vsSaveBreakdownEdits('${esc(activeRef.id)}')">💾 保存笔记</button>
              <button class="btn btn-xs" onclick="vsStartBreakdown('${esc(activeRef.id)}', false)" title="重新切分与识别">↻ 重拆</button>
            </div>
          </div>

          <div class="vs-ai-grid">
            <div class="vs-ai-box">
              <label>🎣 前 3-5 秒钩子（Hook）</label>
              <textarea class="input" id="vs-ai-hook" rows="2">${esc(ai.hookAnalysis || '')}</textarea>
            </div>
            <div class="vs-ai-box">
              <label>📐 叙事结构与段落</label>
              <textarea class="input" id="vs-ai-struct" rows="2">${esc(ai.structureSummary || '')}</textarea>
            </div>
            <div class="vs-ai-box">
              <label>⚡ 剪辑节奏与镜头特点</label>
              <textarea class="input" id="vs-ai-pace" rows="2">${esc(ai.pacingStyle || '')}</textarea>
            </div>
            <div class="vs-ai-box">
              <label>🧬 可复用爆款公式</label>
              <textarea class="input" id="vs-ai-formula" rows="2">${esc(ai.reusableFormula || '')}</textarea>
            </div>
          </div>
          ${Array.isArray(ai.keyTakeaways) && ai.keyTakeaways.length ? `
            <div style="font-size:12.5px;color:var(--ink-2);background:var(--bg);padding:8px 12px;border-radius:8px;border:1px solid var(--border);">
              <strong>核心借鉴：</strong>${ai.keyTakeaways.map((k) => esc(k)).join(' · ')}
            </div>
          ` : ''}
        </div>

        <div class="vs-card" style="display:flex;flex-direction:column;gap:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <strong style="font-size:14px;">🎞 分镜时间轴 (${bd.shots?.length || 0} 镜头 · 点击画面可从该秒起播)</strong>
            <div style="display:flex;gap:6px;">
              <a class="btn btn-xs" href="/api/video/projects/${encodeURIComponent(proj.id)}/breakdowns/${encodeURIComponent(activeRef.id)}/srt" style="text-decoration:none;">⬇ 下载 SRT 字幕</a>
              <button class="btn btn-xs" onclick="navigator.clipboard.writeText(${JSON.stringify(bd.fullText || '')}).then(()=>showToast('已复制完整逐字稿'))">📋 复制逐字稿</button>
            </div>
          </div>
          <div class="vs-shot-list">
            ${(bd.shots || []).map((s) => {
              const frameUrl = `/api/video/frame?taskId=${encodeURIComponent(proj.id)}&refId=${encodeURIComponent(activeRef.id)}&file=${encodeURIComponent(s.frameFile)}`;
              return `
                <div class="vs-shot-row">
                  <div class="vs-shot-frame" onclick="vsPreviewRef('${esc(activeRef.id)}', ${s.start})">
                    <img src="${frameUrl}" loading="lazy" decoding="async" alt="shot ${s.index}" />
                    <span class="vs-shot-time">#${s.index} · ${fmtDuration(s.start)}-${fmtDuration(s.end)}</span>
                  </div>
                  <div style="display:flex;flex-direction:column;gap:6px;">
                    <div style="font-size:13px;color:var(--ink);line-height:1.5;">
                      <strong style="color:var(--ink-2);">口播：</strong>${esc(s.transcript || '（该镜头无明显语音 / 画面转场）')}
                    </div>
                    <div style="display:grid;grid-template-columns:150px 1fr;gap:6px;">
                      <input type="text" class="input" id="vs-shot-type-${s.index}" value="${esc(s.shotType || '')}" placeholder="景别/画面类型" />
                      <input type="text" class="input" id="vs-shot-note-${s.index}" value="${esc(s.visualNote || '')}" placeholder="拉片笔记（运镜/信息密度/可借鉴点）" />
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

  function renderMainStage(proj, esc) {
    const stages = vsState.overview?.stages || [];
    const platforms = vsState.overview?.platforms || [];
    const stageObj = stages.find((s) => s.id === vsState.activeStage) || stages[1];
    const refs = proj.studio?.references || [];
    const selectedBreakdownCount = refs.filter((r) => r.selectedForBreakdown).length;

    if (vsState.activeStage === 'breakdown') {
      return renderBreakdownStage(proj, esc);
    }

    // Stages 4~7 roadmap placeholder
    if (stageObj && !stageObj.ready) {
      return `
        <div class="vs-card" style="text-align:center;padding:38px 24px;">
          <div style="font-size:28px;margin-bottom:8px;">🚧</div>
          <h3 style="margin:0 0 8px;font-family:var(--font-display);">${stageObj.step}. ${esc(stageObj.label)}</h3>
          <p style="margin:0 auto 14px;max-width:520px;color:var(--ink-2);font-size:13.5px;line-height:1.6;">${esc(stageObj.desc)}</p>
          <div style="font-size:12.5px;color:var(--ink-3);margin-bottom:16px;">
            当前项目已收集 <strong>${refs.length}</strong> 条对标视频，其中 <strong>${selectedBreakdownCount}</strong> 条已标记为「⭐ 待拆解对象」。
          </div>
          <button class="btn btn-sm btn-primary" onclick="vsSelectStage('references')">← 返回第 2 步继续拉取与筛选对标</button>
        </div>
      `;
    }

    // Stage 1: Idea & Project brief
    if (vsState.activeStage === 'idea') {
      const targetSet = new Set(proj.studio?.targetPlatforms || []);
      return `
        <div class="vs-card">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
            <div>
              <div style="font-family:var(--font-mono);font-size:11.5px;color:var(--ink-3);">${esc(proj.id)} ${proj.sourceTaskId ? `· 来自 ${esc(proj.sourceTaskId)}` : ''}</div>
              <h3 style="margin:4px 0 6px;font-family:var(--font-display);font-size:18px;">${esc(proj.title)}</h3>
              <p style="margin:0;font-size:13.5px;color:var(--ink-2);line-height:1.55;">${esc(proj.goal || '暂未填写项目目标，可点击右侧「打开完整任务工作区」补充目标、待办与 AI 头脑风暴。')}</p>
            </div>
            <div style="display:flex;gap:8px;">
              <button class="btn btn-sm" onclick="openWorkspace('${esc(proj.id)}')">📝 打开完整任务工作区</button>
              <button class="btn btn-sm btn-primary" onclick="vsSelectStage('references')">下一步：拉取对标视频 →</button>
            </div>
          </div>
          <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border);">
            <div style="font-size:12.5px;font-weight:600;color:var(--ink-2);">目标分发平台（与麦田发布平台同步）</div>
            <div class="vs-plat-pills">
              ${platforms.filter((p) => p.id !== 'other').map((p) => `
                <button class="vs-plat-pill ${targetSet.has(p.id) ? 'active' : ''}" onclick="vsToggleTargetPlatform('${esc(p.id)}')">
                  ${p.icon} ${esc(p.name)}
                </button>
              `).join('')}
            </div>
          </div>
        </div>
      `;
    }

    // Stage 2: 7-Platform Benchmark Video Fetcher + Library
    const projJobs = Object.values(vsState.jobs).filter((j) => j.taskId === proj.id).reverse();
    const filteredRefs = refs.filter((r) => {
      if (vsState.platformFilter !== 'ALL' && r.platform !== vsState.platformFilter) return false;
      if (vsState.onlySelectedBreakdown && !r.selectedForBreakdown) return false;
      return true;
    });

    return `
      <div class="vs-card vs-fetch-box">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <div>
            <div style="font-weight:600;font-size:14px;color:var(--ink);">🌐 一键拉取对标视频（支持 B站 / 抖音 / 小红书 / 视频号 / YouTube / X / Instagram）</div>
            <div style="font-size:12px;color:var(--ink-3);margin-top:2px;">支持直接粘贴抖音/小红书分享口令（自动提取链接），多条链接请换行批量拉取。</div>
          </div>
          <div style="display:flex;gap:6px;">
            <button class="btn btn-xs" onclick="vsOpenRefsDir()">📁 打开对标目录</button>
            <button class="btn btn-xs" onclick="openWorkspace('${esc(proj.id)}')">📝 任务工作区</button>
          </div>
        </div>

        <textarea class="input" id="vs-fetch-urls" rows="2" placeholder="粘贴视频链接或分享文案（如 https://www.bilibili.com/video/BV... 或抖音分享口令，每行一条）"></textarea>

        <div class="vs-fetch-row">
          <input type="text" class="input" id="vs-fetch-note" placeholder="可选：记录这条对标想学的点（如 前3秒钩子 / 剪辑节奏 / 封面结构）" />
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <select class="select" id="vs-fetch-platform" title="平台">
              <option value="auto">自动识别平台</option>
              ${platforms.map((p) => `<option value="${esc(p.id)}">${p.icon} ${esc(p.name)}</option>`).join('')}
            </select>
            <select class="select" id="vs-fetch-cookie" title="Cookie 来源（遇登录墙/高清画质时开启）">
              <option value="none">无 Cookie</option>
              <option value="edge">Edge Cookie</option>
              <option value="chrome">Chrome Cookie</option>
              <option value="firefox">Firefox Cookie</option>
              <option value="file">.cookies.txt</option>
            </select>
          </div>
          <div style="display:flex;gap:6px;">
            <button class="btn btn-sm btn-primary" onclick="vsStartFetch()">⚡ 一键拉取</button>
            <button class="btn btn-sm" onclick="vsAddManualRef()" title="仅登记链接与备注（适合视频号或稍后下载）">📝 仅登记</button>
          </div>
        </div>

        <div class="vs-dropzone" id="vs-dropzone"
          ondragover="event.preventDefault();this.classList.add('dragover')"
          ondragleave="this.classList.remove('dragover')"
          ondrop="event.preventDefault();this.classList.remove('dragover');vsUploadLocalFiles(event.dataTransfer.files)">
          <span>📂 <strong>微信视频号 / 本地历史素材兜底：</strong>直接把本地 <code>.mp4 / .mov / .webm</code> 拖到这里，或点击导入（自动抽封面与时长）</span>
          <label class="btn btn-xs" style="cursor:pointer;">
            选择本地视频
            <input type="file" accept="video/*" multiple style="display:none;" onchange="vsUploadLocalFiles(this.files);this.value='';" />
          </label>
        </div>

        ${projJobs.length ? `
          <div class="vs-jobs">
            ${projJobs.slice(0, 4).map((j) => {
              const pm = getPlatformMeta(j.platform);
              return `
                <div class="vs-job-row">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12px;">
                    <span style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${pm.icon} ${esc(j.url)}</span>
                    <span style="font-family:var(--font-mono);color:${j.status === 'error' ? 'var(--danger)' : j.status === 'done' ? 'var(--pine)' : 'var(--accent)'};">
                      ${esc(j.phase)} ${j.status === 'running' ? `(${j.progress}%)` : ''}
                    </span>
                  </div>
                  <div class="vs-progress-track"><div class="vs-progress-fill" style="width:${j.status === 'done' ? 100 : j.progress}%;background:${j.status === 'error' ? 'var(--danger)' : j.status === 'done' ? 'var(--pine)' : 'var(--accent)'};"></div></div>
                  ${j.error ? `<div style="font-size:12px;color:var(--danger);">${esc(j.error)}</div>` : ''}
                  ${j.logs?.length ? `<details ${j.status === 'error' ? 'open' : ''}><summary style="font-size:11px;color:var(--ink-3);cursor:pointer;">查看拉取日志 (${j.logs.length} 行)</summary><div class="vs-job-log">${esc(j.logs.slice(-12).join('\n'))}</div></details>` : ''}
                </div>
              `;
            }).join('')}
          </div>
        ` : ''}
      </div>

      <div class="vs-card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="font-size:14px;">📚 对标视频库 (${filteredRefs.length}/${refs.length})</strong>
            <button class="btn btn-xs ${vsState.platformFilter === 'ALL' ? 'btn-primary' : ''}" onclick="vsSetPlatformFilter('ALL')">全部</button>
            ${platforms.filter((p) => refs.some((r) => r.platform === p.id)).map((p) => `
              <button class="btn btn-xs ${vsState.platformFilter === p.id ? 'btn-primary' : ''}" onclick="vsSetPlatformFilter('${esc(p.id)}')">${p.icon} ${esc(p.name)}</button>
            `).join('')}
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <button class="btn btn-xs ${vsState.onlySelectedBreakdown ? 'btn-primary' : ''}" onclick="vsToggleOnlyBreakdown()">
              ⭐ 待拆解 (${selectedBreakdownCount})
            </button>
          </div>
        </div>

        ${filteredRefs.length ? `
          <div class="vs-ref-grid">
            ${filteredRefs.map((r) => {
              const pm = getPlatformMeta(r.platform);
              const thumbUrl = r.fileRelPath
                ? `/api/video/thumb?taskId=${encodeURIComponent(proj.id)}&path=${encodeURIComponent(r.fileRelPath)}&w=480`
                : '';
              return `
                <div class="vs-ref-card ${r.selectedForBreakdown ? 'selected' : ''}">
                  <div class="vs-ref-thumb" onclick="vsPreviewRef('${esc(r.id)}')">
                    ${thumbUrl
                      ? `<img src="${thumbUrl}" loading="lazy" decoding="async" alt="" onerror="this.style.display='none'" /><div class="vs-ref-play">▶</div>`
                      : `<div style="color:#a1a1aa;font-size:12px;text-align:center;padding:12px;">🔗 仅登记链接<br/>暂无本地视频文件</div>`
                    }
                    <span class="vs-ref-badge" style="background:${pm.color};">${pm.icon} ${esc(pm.name)}</span>
                    ${r.duration ? `<span class="vs-ref-dur">${fmtDuration(r.duration)}</span>` : ''}
                  </div>
                  <div class="vs-ref-body">
                    <div class="vs-ref-title" title="${esc(r.title)}">${esc(r.title)}</div>
                    <div class="vs-ref-stats">
                      ${r.author ? `<span>@${esc(r.author)}</span>` : ''}
                      ${fmtCount(r.viewCount) ? `<span>▶ ${fmtCount(r.viewCount)}</span>` : ''}
                      ${fmtCount(r.likeCount) ? `<span>♥ ${fmtCount(r.likeCount)}</span>` : ''}
                      ${fmtSize(r.fileSize) ? `<span>${fmtSize(r.fileSize)}</span>` : ''}
                    </div>
                    ${r.note ? `<div style="font-size:12px;color:var(--ink-2);background:var(--surface-warm);padding:5px 8px;border-radius:6px;">💡 ${esc(r.note)}</div>` : ''}
                    <div class="vs-ref-actions">
                      <div style="display:flex;gap:4px;">
                        <button class="btn btn-xs ${r.selectedForBreakdown ? 'btn-primary' : ''}" onclick="vsToggleBreakdown('${esc(r.id)}', ${!r.selectedForBreakdown})">
                          ${r.selectedForBreakdown ? '⭐ 已选' : '☆ 选拆'}
                        </button>
                        ${r.fileRelPath ? `<button class="btn btn-xs" onclick="${r.breakdownStatus === 'done' ? `vsSelectBdRef('${esc(r.id)}');vsSelectStage('breakdown')` : `vsStartBreakdown('${esc(r.id)}', true)`}">${r.breakdownStatus === 'done' ? '📊 看拉片' : '🔬 拆解'}</button>` : ''}
                      </div>
                      <div style="display:flex;gap:4px;">
                        <button class="btn btn-xs btn-ghost" onclick="vsEditRefNote('${esc(r.id)}')" title="编辑笔记">✏️</button>
                        ${r.url ? `<a class="btn btn-xs btn-ghost" href="${esc(r.url)}" target="_blank" style="text-decoration:none;" title="打开原链接">↗</a>` : ''}
                        <button class="btn btn-xs btn-ghost" onclick="vsDeleteRef('${esc(r.id)}')" title="删除">🗑</button>
                      </div>
                    </div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        ` : `
          <div style="text-align:center;padding:40px 16px;color:var(--ink-3);font-size:13px;">
            暂无对标视频。在上方粘贴 B站 / 抖音 / 小红书 / YouTube / X / Instagram 链接一键拉取，或直接拖入本地视频。
          </div>
        `}
      </div>
    `;
  }

  async function renderVideoStudioView() {
    ensureStyles();
    const container = document.getElementById('video-studio-view');
    if (!container) return;
    const esc = window.escapeHtml || ((s) => String(s || ''));

    if (!vsState.loaded && !vsState.loading) {
      container.innerHTML = '<div class="wp-loading-card">⏳ 正在加载视频创作工作台...</div>';
      try {
        await loadVideoOverview(false);
      } catch (e) {
        container.innerHTML = `<div class="wp-loading-card" style="color:var(--danger);">加载失败：${esc(e.message)}</div>`;
        return;
      }
    }

    const overview = vsState.overview || { projects: [], ideas: [], stages: [], tools: {} };
    const tools = overview.tools || {};
    const projects = overview.projects || [];
    const ideas = overview.ideas || [];
    const proj = getSelectedProject();

    // If user switched to tasks mode, render only the compact top mode switcher bar
    if (vsState.mode === 'tasks') {
      container.innerHTML = `
        <div class="vs-topbar" style="margin-bottom:14px;">
          <div class="vs-title-group">
            <h2>🎬 视频制作 · 任务看板模式</h2>
          </div>
          <div class="vs-mode-switch">
            <button class="vs-mode-btn" onclick="vsSetMode('studio')">🎬 视频工作台</button>
            <button class="vs-mode-btn active" onclick="vsSetMode('tasks')">📋 任务看板</button>
          </div>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <div class="vs-shell">
        <div class="vs-topbar">
          <div class="vs-title-group">
            <h2>🎬 视频创作工作台</h2>
            <span class="vs-tool-pill ${tools.ytdlp?.ok ? 'ok' : 'bad'}">yt-dlp ${tools.ytdlp?.ok ? '✓ ' + esc(tools.ytdlp.version) : '✗ 未安装'}</span>
            <span class="vs-tool-pill ${tools.ffmpeg?.ok ? 'ok' : 'bad'}">ffmpeg ${tools.ffmpeg?.ok ? '✓' : '✗'}</span>
            <span class="vs-tool-pill ${tools.sensevoice?.ok ? 'ok' : 'bad'}">SenseVoice ${tools.sensevoice?.ok ? '✓' : '✗'}</span>
            <button class="btn btn-xs btn-ghost" onclick="vsRefreshTools()" title="重新检测工具">↻</button>
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <button class="btn btn-sm btn-primary" onclick="vsOpenCreateModal()">＋ 立项新视频</button>
            <div class="vs-mode-switch">
              <button class="vs-mode-btn active" onclick="vsSetMode('studio')">🎬 视频工作台</button>
              <button class="vs-mode-btn" onclick="vsSetMode('tasks')">📋 任务看板</button>
            </div>
          </div>
        </div>

        <div class="vs-layout">
          <aside class="vs-sidebar">
            <div class="vs-sec-head">
              <span>📁 视频项目 (${projects.length})</span>
              <button class="btn btn-xs" onclick="vsOpenCreateModal()">＋</button>
            </div>
            <div class="vs-proj-list">
              ${projects.length ? projects.map((p) => {
                const refsCount = p.studio?.references?.length || 0;
                const selCount = (p.studio?.references || []).filter((r) => r.selectedForBreakdown).length;
                return `
                  <div class="vs-proj-item ${proj && proj.id === p.id ? 'active' : ''}" onclick="vsSelectProject('${esc(p.id)}')">
                    <div class="vs-proj-id">${esc(p.id)}</div>
                    <div class="vs-proj-title">${esc(p.title)}</div>
                    <div class="vs-proj-meta">
                      <span>🎞 对标 ${refsCount}</span>
                      ${selCount ? `<span style="color:var(--ochre);">⭐ 拆解 ${selCount}</span>` : ''}
                    </div>
                  </div>
                `;
              }).join('') : `<div style="font-size:12.5px;color:var(--ink-3);padding:12px 4px;">暂无视频项目，点击右上角「立项新视频」或从下方 Idea 一键转化。</div>`}
            </div>

            <div class="vs-sec-head" style="margin-top:8px;padding-top:10px;border-top:1px solid var(--border);">
              <span>💡 待孵化 Idea (${ideas.length})</span>
            </div>
            <div class="vs-idea-list">
              ${ideas.length ? ideas.slice(0, 12).map((i) => `
                <div class="vs-idea-item">
                  <span class="vs-idea-name" title="${esc(i.title)}">${esc(i.title)}</span>
                  <button class="btn btn-xs btn-primary" onclick="vsQuickPromoteIdea('${esc(i.id)}','${esc(i.title).replace(/'/g, '')}')">立项</button>
                </div>
              `).join('') : `<div style="font-size:12px;color:var(--ink-3);">暂无待孵化的 Idea</div>`}
            </div>
          </aside>

          <section class="vs-main">
            ${proj ? `
              <div class="vs-pipeline">
                ${(overview.stages || []).map((s) => `
                  <button class="vs-step ${vsState.activeStage === s.id ? 'active' : ''} ${s.ready ? '' : 'locked'}" onclick="vsSelectStage('${esc(s.id)}')">
                    <div class="vs-step-num"><span>0${s.step}</span><span>${s.ready ? '●' : '🔒'}</span></div>
                    <div class="vs-step-label">${esc(s.label)}</div>
                  </button>
                `).join('')}
              </div>
              ${renderMainStage(proj, esc)}
            ` : `
              <div class="vs-card" style="text-align:center;padding:52px 24px;">
                <div style="font-size:36px;margin-bottom:10px;">🎬</div>
                <h3 style="margin:0 0 8px;font-family:var(--font-display);">开始你的第一个视频创作项目</h3>
                <p style="margin:0 auto 18px;max-width:460px;font-size:13.5px;color:var(--ink-2);line-height:1.6;">
                  可以从左侧「待孵化 Idea」一键转为视频项目，或者直接新建一个项目，然后拉取 B站 / 抖音 / 小红书 / 视频号 / YouTube / X / Instagram 对标视频。
                </p>
                <button class="btn btn-primary" onclick="vsOpenCreateModal()">＋ 立即立项新视频</button>
              </div>
            `}
          </section>
        </div>
      </div>
      ${renderModals(esc)}
    `;
  }

  window.renderVideoStudioView = renderVideoStudioView;
})();
