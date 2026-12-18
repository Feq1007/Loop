(function () {
  const STORAGE_KEY = 'wp_idea_brainstorm_v1';

  const defaultDraft = () => ({
    title: '',
    goal: '',
    keyThoughts: [],
    tags: [],
    todos: [],
    references: []
  });

  const ibState = {
    expanded: false,
    loading: false,
    history: [],
    urlMeta: [],
    draft: defaultDraft()
  };

  const globalAiState = {
    open: false,
    target: '__GLOBAL__', // '__GLOBAL__' or taskId
    grillMode: true,
    loading: false,
    history: []
  };

  function loadPersistedBrainstorm() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.history)) ibState.history = parsed.history;
      if (Array.isArray(parsed.urlMeta)) ibState.urlMeta = parsed.urlMeta;
      if (parsed.draft && typeof parsed.draft === 'object') {
        ibState.draft = { ...defaultDraft(), ...parsed.draft };
      }
      if (typeof parsed.expanded === 'boolean') ibState.expanded = parsed.expanded;
    } catch {}
  }

  function persistBrainstorm() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        expanded: ibState.expanded,
        history: ibState.history,
        urlMeta: ibState.urlMeta,
        draft: ibState.draft
      }));
    } catch {}
  }

  function mergeDraftPatch(patch) {
    if (!patch || typeof patch !== 'object') return;
    if (patch.title && String(patch.title).trim()) {
      ibState.draft.title = String(patch.title).trim();
    }
    if (patch.goal && String(patch.goal).trim()) {
      ibState.draft.goal = String(patch.goal).trim();
    }
    if (Array.isArray(patch.keyThoughts)) {
      const existing = new Set(ibState.draft.keyThoughts);
      for (const k of patch.keyThoughts) {
        const s = String(k || '').trim();
        if (s && !existing.has(s)) {
          ibState.draft.keyThoughts.push(s);
          existing.add(s);
        }
      }
    }
    if (Array.isArray(patch.tags)) {
      const existing = new Set(ibState.draft.tags);
      for (const t of patch.tags) {
        const s = String(t || '').trim();
        if (s && !existing.has(s)) {
          ibState.draft.tags.push(s);
          existing.add(s);
        }
      }
    }
    if (Array.isArray(patch.todos)) {
      const existing = new Set(ibState.draft.todos);
      for (const td of patch.todos) {
        const s = String(td || '').trim();
        if (s && !existing.has(s)) {
          ibState.draft.todos.push(s);
          existing.add(s);
        }
      }
    }
    if (Array.isArray(patch.references)) {
      const existingUrls = new Set(ibState.draft.references.map((r) => r.url));
      for (const r of patch.references) {
        if (r && r.url && !existingUrls.has(r.url)) {
          ibState.draft.references.push({
            title: String(r.title || r.url).trim(),
            url: String(r.url).trim(),
            note: String(r.note || '').trim()
          });
          existingUrls.add(r.url);
        }
      }
    }
  }

  function renderIdeaBrainstormHub() {
    const root = document.getElementById('idea-brainstorm-hub');
    if (!root) return;
    if (typeof selectedCategory === 'undefined' || selectedCategory !== '01_idea记录') {
      root.style.display = 'none';
      return;
    }
    root.style.display = 'block';

    const hasSession = ibState.history.length > 0 || Boolean(
      ibState.draft.title ||
      ibState.draft.goal ||
      ibState.draft.keyThoughts.length ||
      ibState.draft.tags.length ||
      ibState.draft.todos.length ||
      ibState.draft.references.length
    );

    root.innerHTML = `
      <div class="ib-card">
        <div class="ib-bar">
          <div class="ib-bar-title">
            <span>💡 灵感头脑风暴 & 快速录入</span>
            <span class="ib-badge">/grill-me 挖掘 · 支持链接解析</span>
          </div>
          <div class="ib-bar-actions">
            ${(ibState.expanded || hasSession) ? `<button class="btn btn-xs" onclick="IdeaBrainstorm.toggleExpand()">${ibState.expanded ? '收起对话面板 ▲' : '展开继续头脑风暴 ▼'}</button>` : ''}
            ${hasSession ? `<button class="btn btn-xs btn-ghost" onclick="IdeaBrainstorm.resetSession()">清空草稿</button>` : ''}
          </div>
        </div>
        <div class="ib-input-row">
          <input
            type="text"
            class="input ib-quick-input"
            id="ib-quick-input"
            placeholder="输入一句话灵感，或直接粘贴链接（GitHub / 文章 / 视频），按 Enter 开始 AI 挖掘，或点右侧快速录入..."
            onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();IdeaBrainstorm.startFromQuickBar();}"
          />
          <button class="btn btn-sm btn-primary" onclick="IdeaBrainstorm.startFromQuickBar()" ${ibState.loading ? 'disabled' : ''}>
            ${ibState.loading ? '挖掘中...' : '💡 AI 头脑风暴'}
          </button>
          <button class="btn btn-sm btn-ochre" onclick="IdeaBrainstorm.quickDirectCreate()" title="跳过对话直接录入，稍后可在工作台打开继续讨论">
            ⚡ 直接快速录入
          </button>
        </div>

        ${ibState.expanded ? `
          <div class="ib-split">
            <div class="ib-chat-col">
              <div class="ib-col-head">
                <span>🧠 /grill-me 灵感挖掘会话</span>
                <span class="ib-muted">一次只问 1 个关键问题 · 可点选推荐答案</span>
              </div>
              ${ibState.urlMeta.length ? `
                <div class="ib-url-strip">
                  ${ibState.urlMeta.map((u) => u.ok
                    ? `<span class="ib-url-chip ok" title="${escapeHtml(u.url)}">🔗 已解析：${escapeHtml(u.title || u.url)}</span>`
                    : `<span class="ib-url-chip warn" title="${escapeHtml(u.error || '')}">⚠️ 抓取受限：${escapeHtml(u.url)}</span>`
                  ).join('')}
                </div>
              ` : ''}
              <div class="ib-messages" id="ib-messages">
                ${renderIbMessagesHtml()}
              </div>
              <div class="ib-composer">
                <input
                  type="text"
                  class="input"
                  id="ib-chat-input"
                  placeholder="回答当前问题、补充关键想法，或继续粘贴参考链接（Enter 发送）..."
                  onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();IdeaBrainstorm.sendFromChatInput();}"
                />
                <button class="btn btn-sm btn-primary" onclick="IdeaBrainstorm.sendFromChatInput()" ${ibState.loading ? 'disabled' : ''}>
                  ${ibState.loading ? '思考中...' : '发送 ↵'}
                </button>
              </div>
            </div>

            <div class="ib-draft-col">
              <div class="ib-col-head">
                <span>📝 实时灵感草稿卡</span>
                <span class="ib-muted">可随时手动微调</span>
              </div>
              <div class="ib-draft-body">
                <label class="ib-label">灵感标题</label>
                <input type="text" class="input" id="ib-draft-title" value="${escapeHtml(ibState.draft.title)}" placeholder="AI 自动提炼或手动输入..." oninput="IdeaBrainstorm.updateDraftField('title', this.value)" />

                <label class="ib-label">核心目标 / 价值</label>
                <textarea class="textarea" id="ib-draft-goal" rows="2" placeholder="一句话说明想解决什么问题或做出什么..." oninput="IdeaBrainstorm.updateDraftField('goal', this.value)">${escapeHtml(ibState.draft.goal)}</textarea>

                <label class="ib-label">关键想法 (${ibState.draft.keyThoughts.length})</label>
                <div class="ib-list">
                  ${ibState.draft.keyThoughts.length ? ibState.draft.keyThoughts.map((k, idx) => `
                    <div class="ib-list-item">
                      <span>💎 ${escapeHtml(k)}</span>
                      <button class="btn btn-xs btn-ghost" onclick="IdeaBrainstorm.removeDraftItem('keyThoughts', ${idx})">×</button>
                    </div>
                  `).join('') : '<div class="ib-empty">对话中确认的关键想法会自动沉淀到这里</div>'}
                </div>
                <div class="ib-inline-add">
                  <input type="text" class="input" id="ib-add-thought" placeholder="手动补充一条关键想法..." onkeydown="if(event.key==='Enter'){event.preventDefault();IdeaBrainstorm.addDraftItem('keyThoughts','ib-add-thought');}" />
                  <button class="btn btn-xs" onclick="IdeaBrainstorm.addDraftItem('keyThoughts','ib-add-thought')">+ 添加</button>
                </div>

                <label class="ib-label">标签（逗号分隔）</label>
                <input type="text" class="input" id="ib-draft-tags" value="${escapeHtml(ibState.draft.tags.join(', '))}" placeholder="AI应用, 效率工具, 视频创意..." oninput="IdeaBrainstorm.updateTagsInput(this.value)" />

                <label class="ib-label">下一步待办 (${ibState.draft.todos.length})</label>
                <div class="ib-list">
                  ${ibState.draft.todos.length ? ibState.draft.todos.map((td, idx) => `
                    <div class="ib-list-item">
                      <span>☐ ${escapeHtml(td)}</span>
                      <button class="btn btn-xs btn-ghost" onclick="IdeaBrainstorm.removeDraftItem('todos', ${idx})">×</button>
                    </div>
                  `).join('') : '<div class="ib-empty">暂无初始待办</div>'}
                </div>
                <div class="ib-inline-add">
                  <input type="text" class="input" id="ib-add-todo" placeholder="添加下一步待办..." onkeydown="if(event.key==='Enter'){event.preventDefault();IdeaBrainstorm.addDraftItem('todos','ib-add-todo');}" />
                  <button class="btn btn-xs" onclick="IdeaBrainstorm.addDraftItem('todos','ib-add-todo')">+ 添加</button>
                </div>

                ${ibState.draft.references.length ? `
                  <label class="ib-label">参考链接 (${ibState.draft.references.length})</label>
                  <div class="ib-list">
                    ${ibState.draft.references.map((r, idx) => `
                      <div class="ib-list-item">
                        <a href="${escapeHtml(r.url)}" target="_blank" rel="noopener" style="color:var(--cobalt);text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">🔗 ${escapeHtml(r.title || r.url)}</a>
                        <button class="btn btn-xs btn-ghost" onclick="IdeaBrainstorm.removeDraftItem('references', ${idx})">×</button>
                      </div>
                    `).join('')}
                  </div>
                ` : ''}
              </div>
              <div class="ib-draft-footer">
                <button class="btn btn-sm btn-primary" style="width:100%;" onclick="IdeaBrainstorm.confirmCreateIdea()">
                  ✅ 确认创建灵感（保留当前对话历史）
                </button>
              </div>
            </div>
          </div>
        ` : ''}
      </div>
    `;

    const msgBox = document.getElementById('ib-messages');
    if (msgBox) msgBox.scrollTop = msgBox.scrollHeight;
  }

  function renderIbMessagesHtml() {
    if (!ibState.history.length) {
      return `
        <div class="ib-empty-chat">
          <div style="font-size:24px;margin-bottom:6px;">💡</div>
          <div>输入一句话或粘贴一个链接，我会用 <strong>/grill-me</strong> 每次只问 1 个关键问题，帮你把灵感挖透并实时沉淀成草稿。</div>
        </div>
      `;
    }
    return ibState.history.map((m, idx) => {
      if (m.role === 'user') {
        return `<div class="msg msg-user"><div>${escapeHtml(m.content)}</div></div>`;
      }
      const opts = Array.isArray(m.options) ? m.options : [];
      return `
        <div class="msg msg-assistant">
          <div>${typeof renderMarkdown === 'function' ? renderMarkdown(m.content) : escapeHtml(m.content)}</div>
          ${opts.length ? `
            <div class="ib-options">
              ${opts.map((opt) => `<button class="btn btn-xs ib-opt-btn" onclick="IdeaBrainstorm.pickOption(${idx}, '${escapeHtml(opt).replace(/'/g, '&#39;')}')">${escapeHtml(opt)}</button>`).join('')}
            </div>
          ` : ''}
          <div class="msg-actions">
            <button class="btn btn-xs btn-ochre" onclick="IdeaBrainstorm.pinReplyAsThought(${idx})">💎 记为关键想法</button>
          </div>
        </div>
      `;
    }).join('');
  }

  async function sendBrainstormMessage(message) {
    const text = String(message || '').trim();
    if (!text || ibState.loading) return;
    ibState.expanded = true;
    ibState.loading = true;
    ibState.history.push({ id: `ib_u_${Date.now()}`, role: 'user', content: text, createdAt: new Date().toISOString() });
    persistBrainstorm();
    renderIdeaBrainstormHub();

    try {
      const res = await api('/api/idea/brainstorm', {
        method: 'POST',
        body: JSON.stringify({
          message: text,
          history: ibState.history.slice(0, -1),
          draft: ibState.draft,
          parseUrls: true
        })
      });
      const parsed = res.parsed || {};
      if (Array.isArray(res.urlMeta) && res.urlMeta.length) {
        const seen = new Set(ibState.urlMeta.map((u) => u.url));
        for (const u of res.urlMeta) {
          if (!seen.has(u.url)) {
            ibState.urlMeta.push(u);
            seen.add(u.url);
          }
          if (u.ok && !ibState.draft.references.some((r) => r.url === u.url)) {
            ibState.draft.references.push({ title: u.title || u.url, url: u.url, note: u.description || '' });
          }
        }
      }
      mergeDraftPatch(parsed.draftPatch);
      const displayContent = parsed.question
        ? `${parsed.reply}\n\n❓ **${parsed.question}**`
        : (parsed.reply || res.rawText || '请继续补充你的想法。');
      ibState.history.push({
        id: `ib_a_${Date.now()}`,
        role: 'assistant',
        content: displayContent,
        options: parsed.options || [],
        draftPatch: parsed.draftPatch || {},
        createdAt: new Date().toISOString()
      });
      persistBrainstorm();
    } catch (err) {
      ibState.history.pop();
      showToast(err.message || '头脑风暴请求失败，请检查 AI 配置');
    } finally {
      ibState.loading = false;
      renderIdeaBrainstormHub();
    }
  }

  async function startFromQuickBar() {
    const inp = document.getElementById('ib-quick-input');
    const text = inp ? inp.value.trim() : '';
    if (!text) {
      ibState.expanded = !ibState.expanded;
      persistBrainstorm();
      renderIdeaBrainstormHub();
      return;
    }
    inp.value = '';
    await sendBrainstormMessage(text);
  }

  async function sendFromChatInput() {
    const inp = document.getElementById('ib-chat-input');
    const text = inp ? inp.value.trim() : '';
    if (!text) return;
    inp.value = '';
    await sendBrainstormMessage(text);
  }

  async function quickDirectCreate() {
    const inp = document.getElementById('ib-quick-input');
    const raw = inp ? inp.value.trim() : '';
    if (!raw) {
      if (typeof quickCreateIdea === 'function') quickCreateIdea();
      return;
    }
    const isUrl = /^https?:\/\//i.test(raw);
    const title = isUrl ? raw.replace(/^https?:\/\//i, '').slice(0, 36) : raw.slice(0, 36);
    try {
      const res = await api('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({
          category: '01_idea记录',
          title,
          goal: raw,
          tags: ['快速录入']
        })
      });
      if (inp) inp.value = '';
      await loadAll();
      showToast(`已快速录入灵感 ${res.task.id}，点击卡片即可进入继续讨论`);
    } catch (err) {
      alert(err.message);
    }
  }

  async function confirmCreateIdea() {
    const title = (ibState.draft.title || '').trim() || prompt('请为这条灵感输入一个标题：', '');
    if (!title || !title.trim()) return;
    try {
      const res = await api('/api/idea/create-from-brainstorm', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          goal: ibState.draft.goal,
          keyThoughts: ibState.draft.keyThoughts,
          tags: ibState.draft.tags,
          todos: ibState.draft.todos,
          references: ibState.draft.references,
          history: ibState.history
        })
      });
      const createdTask = res.task;
      ibState.expanded = false;
      ibState.history = [];
      ibState.urlMeta = [];
      ibState.draft = defaultDraft();
      persistBrainstorm();
      await loadAll();
      showToast(`已创建灵感 ${createdTask.id}（已保留完整头脑风暴会话）`);
      if (confirm(`灵感「${createdTask.title}」已创建！是否立即进入工作台继续深入讨论？`)) {
        enterWorkspace(createdTask.id);
      }
    } catch (err) {
      alert(err.message);
    }
  }

  // ==================== GLOBAL AI DRAWER ====================
  function renderGlobalAiUi() {
    const drawer = document.getElementById('global-ai-drawer');
    const fab = document.getElementById('global-ai-fab');
    if (!drawer || !fab) return;
    fab.style.display = globalAiState.open ? 'none' : 'flex';
    drawer.classList.toggle('open', globalAiState.open);
    if (!globalAiState.open) return;

    const sel = document.getElementById('global-ai-target');
    if (sel) {
      const tasks = (typeof state !== 'undefined' && Array.isArray(state.tasks)) ? state.tasks : [];
      const activeId = (typeof activeTask !== 'undefined' && activeTask) ? activeTask.id : '';
      sel.innerHTML = `
        <option value="__GLOBAL__">🌐 全局自由对话（工作台总览）</option>
        <optgroup label="关联任务主会话（与工作台互通）">
          ${tasks.map((t) => `<option value="${escapeHtml(t.id)}">${t.id === activeId ? '📌 [当前] ' : ''}[${escapeHtml(t.id)}] ${escapeHtml(t.title)}</option>`).join('')}
        </optgroup>
      `;
      sel.value = globalAiState.target;
    }

    const boundTask = getBoundTask();
    const grillWrap = document.getElementById('global-ai-grill-wrap');
    if (grillWrap) {
      grillWrap.style.display = boundTask ? 'inline-flex' : 'none';
      const chk = document.getElementById('global-ai-grill-chk');
      if (chk) chk.checked = globalAiState.grillMode;
    }

    const msgBox = document.getElementById('global-ai-messages');
    if (msgBox) {
      if (!globalAiState.history.length) {
        msgBox.innerHTML = `
          <div class="ib-empty-chat" style="padding:28px 14px;">
            <div style="font-size:24px;margin-bottom:6px;">✦</div>
            <div>${boundTask
              ? `已关联任务 <strong>${escapeHtml(boundTask.id)} · ${escapeHtml(boundTask.title)}</strong> 的主会话，记录与工作台实时同步。`
              : '全局自由对话模式：可随时讨论任意灵感、询问工作台整体进展，或上方切换关联到具体任务的主会话。'}</div>
          </div>
        `;
      } else {
        msgBox.innerHTML = globalAiState.history.map((m, idx) => {
          if (m.role === 'user') return `<div class="msg msg-user"><div>${escapeHtml(m.content)}</div></div>`;
          const opts = Array.isArray(m.options) ? m.options : [];
          return `
            <div class="msg msg-assistant">
              <div>${typeof renderMarkdown === 'function' ? renderMarkdown(m.content) : escapeHtml(m.content)}</div>
              ${opts.length ? `
                <div class="ib-options">
                  ${opts.map((opt) => `<button class="btn btn-xs ib-opt-btn" onclick="IdeaBrainstorm.sendGlobalMessage('${escapeHtml(opt).replace(/'/g, '&#39;')}')">${escapeHtml(opt)}</button>`).join('')}
                </div>
              ` : ''}
              ${boundTask && m.draftPatch ? `
                <div class="msg-actions">
                  <button class="btn btn-xs btn-ochre" onclick="IdeaBrainstorm.applyGlobalPatch(${idx})">✨ 同步建议到任务</button>
                </div>
              ` : ''}
            </div>
          `;
        }).join('');
        msgBox.scrollTop = msgBox.scrollHeight;
      }
    }
  }

  function getBoundTask() {
    if (globalAiState.target === '__GLOBAL__') return null;
    const tasks = (typeof state !== 'undefined' && Array.isArray(state.tasks)) ? state.tasks : [];
    return tasks.find((t) => t.id === globalAiState.target) || null;
  }

  async function loadGlobalAiHistory() {
    if (globalAiState.target === '__GLOBAL__') {
      const data = await api('/api/global-chat');
      globalAiState.history = data.history || [];
    } else {
      const data = await api(`/api/tasks/${encodeURIComponent(globalAiState.target)}/chat`);
      globalAiState.history = data.history || [];
    }
    renderGlobalAiUi();
  }

  function toggleGlobalFullscreen(force) {
    const drawer = document.getElementById('global-ai-drawer');
    const btn = document.getElementById('btn-global-ai-full');
    if (!drawer) return;
    const next = typeof force === 'boolean' ? force : !drawer.classList.contains('fullscreen');
    drawer.classList.toggle('fullscreen', next);
    if (btn) btn.textContent = next ? '🗗' : '⛶';
  }

  async function toggleGlobalDrawer(forceOpen) {
    const fab = document.getElementById('global-ai-fab');
    if (forceOpen === true && fab && fab.dataset.justDragged === '1') return;
    globalAiState.open = typeof forceOpen === 'boolean' ? forceOpen : !globalAiState.open;
    if (globalAiState.open) {
      await loadGlobalAiHistory();
    } else {
      renderGlobalAiUi();
    }
  }

  async function setGlobalTarget(targetId) {
    globalAiState.target = targetId || '__GLOBAL__';
    const bound = getBoundTask();
    if (bound) {
      globalAiState.grillMode = bound.prefix === 'IDEA';
    }
    if (globalAiState.open) {
      await loadGlobalAiHistory();
    }
  }

  async function syncWithActiveWorkspace(taskId) {
    globalAiState.target = taskId || '__GLOBAL__';
    const bound = getBoundTask();
    if (bound) globalAiState.grillMode = bound.prefix === 'IDEA';
    if (globalAiState.open) {
      await loadGlobalAiHistory();
    }
  }

  async function sendGlobalMessage(presetText) {
    const inp = document.getElementById('global-ai-input');
    const message = String(presetText || (inp ? inp.value : '') || '').trim();
    if (!message || globalAiState.loading) return;
    if (!presetText && inp) inp.value = '';
    globalAiState.loading = true;
    globalAiState.history.push({ role: 'user', content: message });
    renderGlobalAiUi();

    try {
      if (globalAiState.target === '__GLOBAL__') {
        const res = await api('/api/global-chat', {
          method: 'POST',
          body: JSON.stringify({ message })
        });
        globalAiState.history = res.history || [];
      } else {
        const res = await api(`/api/tasks/${encodeURIComponent(globalAiState.target)}/chat`, {
          method: 'POST',
          body: JSON.stringify({
            message,
            grillMode: globalAiState.grillMode,
            parseUrls: true
          })
        });
        globalAiState.history = res.history || [];
        // Live-sync workspace right panel if viewing the same task
        if (typeof activeTask !== 'undefined' && activeTask && activeTask.id === globalAiState.target) {
          window.wsChatHistory = globalAiState.history.slice();
          if (typeof renderWsChat === 'function') renderWsChat();
        }
      }
    } catch (err) {
      globalAiState.history.pop();
      showToast(err.message || '发送失败，请检查 AI 配置');
    } finally {
      globalAiState.loading = false;
      renderGlobalAiUi();
    }
  }

  async function clearGlobalChat() {
    const label = globalAiState.target === '__GLOBAL__' ? '全局自由对话' : `任务 ${globalAiState.target} 的主会话`;
    if (!confirm(`确定清空「${label}」的对话记录吗？`)) return;
    if (globalAiState.target === '__GLOBAL__') {
      await api('/api/global-chat', { method: 'DELETE' });
    } else {
      await api(`/api/tasks/${encodeURIComponent(globalAiState.target)}/chat`, { method: 'DELETE' });
      if (typeof activeTask !== 'undefined' && activeTask && activeTask.id === globalAiState.target) {
        window.wsChatHistory = [];
        if (typeof renderWsChat === 'function') renderWsChat();
      }
    }
    globalAiState.history = [];
    renderGlobalAiUi();
    showToast('对话记录已清空');
  }

  async function applyDraftPatchToTask(taskId, patch) {
    if (!taskId || !patch) return;
    const task = (state.tasks || []).find((t) => t.id === taskId);
    if (!task) return;
    const nextGoal = patch.goal && !task.goal ? patch.goal : (patch.goal || task.goal);
    const existingConc = new Set((task.conclusions || []).map((c) => c.text));
    const newConc = [...(task.conclusions || [])];
    for (const k of (patch.keyThoughts || [])) {
      const s = String(k || '').trim();
      if (s && !existingConc.has(s)) {
        newConc.push({ id: `k_${Date.now()}_${newConc.length}`, text: s });
        existingConc.add(s);
      }
    }
    const existingTodos = new Set((task.todos || []).map((t) => t.text));
    const newTodos = [...(task.todos || [])];
    for (const td of (patch.todos || [])) {
      const s = String(td || '').trim();
      if (s && !existingTodos.has(s)) {
        newTodos.push({ id: `t_${Date.now()}_${newTodos.length}`, text: s, done: false });
        existingTodos.add(s);
      }
    }
    await api(`/api/tasks/${encodeURIComponent(taskId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ goal: nextGoal, conclusions: newConc, todos: newTodos })
    });
    await loadAll();
    if (typeof activeTask !== 'undefined' && activeTask && activeTask.id === taskId) {
      await enterWorkspace(taskId, false);
    }
    showToast('已将 AI 提炼的关键想法与待办同步到任务');
  }

  function initDraggableFab() {
    const fab = document.getElementById('global-ai-fab');
    if (!fab || fab.dataset.dragInit) return;
    fab.dataset.dragInit = '1';

    try {
      const saved = JSON.parse(localStorage.getItem('wp_global_ai_fab_pos') || 'null');
      if (saved && typeof saved.left === 'number' && typeof saved.top === 'number') {
        const maxL = Math.max(8, window.innerWidth - 130);
        const maxT = Math.max(8, window.innerHeight - 52);
        fab.style.left = Math.min(Math.max(8, saved.left), maxL) + 'px';
        fab.style.top = Math.min(Math.max(8, saved.top), maxT) + 'px';
        fab.style.right = 'auto';
        fab.style.bottom = 'auto';
      }
    } catch {}

    let dragging = false;
    let moved = false;
    let startX = 0, startY = 0, origLeft = 0, origTop = 0;

    fab.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const rect = fab.getBoundingClientRect();
      dragging = true;
      moved = false;
      startX = e.clientX;
      startY = e.clientY;
      origLeft = rect.left;
      origTop = rect.top;
      fab.setPointerCapture(e.pointerId);
    });

    fab.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved = true;
      if (!moved) return;
      const maxL = Math.max(8, window.innerWidth - fab.offsetWidth - 8);
      const maxT = Math.max(8, window.innerHeight - fab.offsetHeight - 8);
      const nextL = Math.min(Math.max(8, origLeft + dx), maxL);
      const nextT = Math.min(Math.max(8, origTop + dy), maxT);
      fab.style.left = nextL + 'px';
      fab.style.top = nextT + 'px';
      fab.style.right = 'auto';
      fab.style.bottom = 'auto';
    });

    fab.addEventListener('pointerup', (e) => {
      if (!dragging) return;
      dragging = false;
      try { fab.releasePointerCapture(e.pointerId); } catch {}
      if (moved) {
        const rect = fab.getBoundingClientRect();
        try {
          localStorage.setItem('wp_global_ai_fab_pos', JSON.stringify({ left: rect.left, top: rect.top }));
        } catch {}
        fab.dataset.justDragged = '1';
        setTimeout(() => { delete fab.dataset.justDragged; }, 60);
      }
    });
  }

  loadPersistedBrainstorm();
  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', initDraggableFab);
  } else {
    initDraggableFab();
  }

  window.IdeaBrainstorm = {
    renderHub: renderIdeaBrainstormHub,
    toggleExpand() { ibState.expanded = !ibState.expanded; persistBrainstorm(); renderIdeaBrainstormHub(); },
    resetSession() {
      if (!confirm('确定清空当前头脑风暴草稿吗？')) return;
      ibState.expanded = false;
      ibState.history = [];
      ibState.urlMeta = [];
      ibState.draft = defaultDraft();
      persistBrainstorm();
      renderIdeaBrainstormHub();
    },
    startFromQuickBar,
    sendFromChatInput,
    quickDirectCreate,
    confirmCreateIdea,
    pickOption(idx, optText) { sendBrainstormMessage(optText); },
    pinReplyAsThought(idx) {
      const m = ibState.history[idx];
      if (!m) return;
      const val = prompt('编辑并收录为关键想法：', m.content.split('\n')[0].slice(0, 120));
      if (val && val.trim()) {
        ibState.draft.keyThoughts.push(val.trim());
        persistBrainstorm();
        renderIdeaBrainstormHub();
        showToast('已记入关键想法');
      }
    },
    updateDraftField(field, val) { ibState.draft[field] = val; persistBrainstorm(); },
    updateTagsInput(val) {
      ibState.draft.tags = String(val || '').split(/[,，]/).map((s) => s.trim()).filter(Boolean);
      persistBrainstorm();
    },
    addDraftItem(field, inputId) {
      const inp = document.getElementById(inputId);
      const val = inp ? inp.value.trim() : '';
      if (!val) return;
      ibState.draft[field].push(val);
      inp.value = '';
      persistBrainstorm();
      renderIdeaBrainstormHub();
    },
    removeDraftItem(field, idx) {
      ibState.draft[field].splice(idx, 1);
      persistBrainstorm();
      renderIdeaBrainstormHub();
    },
    toggleGlobalDrawer,
    toggleGlobalFullscreen,
    setGlobalTarget,
    setGlobalGrillMode(v) { globalAiState.grillMode = Boolean(v); },
    syncWithActiveWorkspace,
    sendGlobalMessage,
    clearGlobalChat,
    applyGlobalPatch(idx) {
      const m = globalAiState.history[idx];
      if (m && m.draftPatch && globalAiState.target !== '__GLOBAL__') {
        applyDraftPatchToTask(globalAiState.target, m.draftPatch);
      }
    },
    applyDraftPatchToTask
  };
})();
