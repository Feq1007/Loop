/* =========================================================
   Loop · 极简用户名登录 & 多工作空间切换
   每个用户对应独立根目录：data/workspace/{uid}
   ========================================================= */
(() => {
  'use strict';

  const API_BASE = (typeof window.__LOOP_API_BASE__ === 'string' && window.__LOOP_API_BASE__)
    ? window.__LOOP_API_BASE__.replace(/\/$/, '')
    : 'http://127.0.0.1:3891';

  const STORAGE_UID = 'loop_workspace_uid';
  const STORAGE_NAME = 'loop_workspace_username';

  function getSavedUser() {
    try {
      const uid = localStorage.getItem(STORAGE_UID);
      const username = localStorage.getItem(STORAGE_NAME);
      if (uid && username) return { uid, username };
    } catch (_) {}
    return null;
  }

  function saveUser(uid, username) {
    try {
      localStorage.setItem(STORAGE_UID, uid);
      localStorage.setItem(STORAGE_NAME, username);
    } catch (_) {}
  }

  function updateAvatarUI(user) {
    const avatar = document.querySelector('.topbar .avatar');
    if (!avatar) return;
    if (user && user.username) {
      avatar.textContent = user.username.trim().slice(0, 1).toUpperCase();
      avatar.setAttribute('data-tip', `${user.username} · data/workspace/${user.uid}（点击切换工作空间）`);
    } else {
      avatar.textContent = '?';
      avatar.setAttribute('data-tip', '点击登录工作空间');
    }
    avatar.style.cursor = 'pointer';
  }

  function createLoginGate() {
    let gate = document.getElementById('login-gate');
    if (gate) return gate;

    gate = document.createElement('div');
    gate.id = 'login-gate';
    gate.className = 'login-gate';
    gate.hidden = true;
    gate.innerHTML = `
      <div class="login-card" role="dialog" aria-modal="true" aria-labelledby="login-title">
        <div class="login-brand login-stagger" style="--i:0">
          <div class="login-orbit-mark" aria-hidden="true">
            <span class="login-orbit-ring"></span>
            <span class="login-orbit-ring login-orbit-ring-inner"></span>
            <span class="login-orbit-core"></span>
          </div>
          <div class="login-brand-text">
            <span class="login-brand-name">Loop Workspace</span>
            <span class="login-brand-sub">data/workspace/{uid}</span>
          </div>
        </div>

        <h2 class="login-title login-stagger" id="login-title" style="--i:1">进入你的个人工作空间</h2>
        <p class="login-desc login-stagger" style="--i:2">
          只需输入用户名即可进入。系统会自动为你准备独立的工作空间目录 <code>data/workspace/{uid}</code>。
        </p>

        <form id="login-form" novalidate>
          <div class="login-field login-stagger" id="login-field" style="--i:3">
            <label class="login-label" for="login-username">用户名</label>
            <div class="login-input-wrap">
              <input
                id="login-username"
                class="login-input"
                type="text"
                placeholder="例如：Feq、Alice 或你的昵称…"
                autocomplete="username"
                maxlength="40"
              />
            </div>
            <div class="login-error" id="login-error" aria-live="polite"></div>
          </div>

          <div class="login-recent login-stagger" id="login-recent" style="--i:4" hidden>
            <div class="login-recent-label">已有工作空间 · 点击快速进入</div>
            <div class="login-users-list" id="login-users-list"></div>
          </div>

          <button type="submit" class="login-submit login-stagger" id="login-submit" data-magnetic data-ripple style="--i:5">
            <span id="login-submit-text">进入工作空间</span>
            <svg class="ic" width="16" height="16"><use href="#i-arrow-right"/></svg>
          </button>
        </form>

        <div class="login-footer login-stagger" style="--i:6">
          <span>本地隔离 · 无需密码</span>
          <button type="button" class="login-cancel-btn" id="login-cancel" hidden>返回当前空间</button>
        </div>
      </div>
    `;
    document.body.appendChild(gate);
    return gate;
  }

  async function loadRecentUsers() {
    const recentBox = document.getElementById('login-recent');
    const listEl = document.getElementById('login-users-list');
    if (!recentBox || !listEl) return;
    try {
      const res = await fetch(`${API_BASE}/api/v1/auth/users`, { headers: { Accept: 'application/json' } });
      if (!res.ok) return;
      const json = await res.json();
      const users = (json && json.data && Array.isArray(json.data.users)) ? json.data.users : [];
      if (!users.length) {
        recentBox.hidden = true;
        return;
      }
      listEl.innerHTML = '';
      users.slice(0, 6).forEach((u) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'login-user-chip';
        btn.innerHTML = `<span class="login-user-avatar">${(u.username || u.uid || '?').slice(0, 1).toUpperCase()}</span><span>${u.username || u.uid}</span>`;
        btn.addEventListener('click', () => {
          const input = document.getElementById('login-username');
          if (input) input.value = u.username || u.uid;
          submitLogin(u.username || u.uid);
        });
        listEl.appendChild(btn);
      });
      recentBox.hidden = false;
    } catch (_) {
      recentBox.hidden = true;
    }
  }

  async function submitLogin(rawName) {
    const field = document.getElementById('login-field');
    const errorEl = document.getElementById('login-error');
    const submitBtn = document.getElementById('login-submit');
    const submitText = document.getElementById('login-submit-text');
    const gate = document.getElementById('login-gate');

    const username = String(rawName || '').trim();
    if (!username) {
      if (errorEl) errorEl.textContent = '请输入用户名';
      if (field) {
        field.classList.remove('is-shake');
        void field.offsetWidth;
        field.classList.add('is-shake');
      }
      return;
    }

    if (errorEl) errorEl.textContent = '';
    if (submitBtn) submitBtn.disabled = true;
    if (submitText) submitText.textContent = '正在准备工作空间…';

    try {
      const res = await fetch(`${API_BASE}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ username }),
      });
      if (!res.ok) throw new Error('LOGIN_FAILED');
      const json = await res.json();
      const user = json && json.data && json.data.user;
      if (!user || !user.uid) throw new Error('INVALID_USER');

      const prev = getSavedUser();
      saveUser(user.uid, user.username);
      updateAvatarUI(user);

      if (submitBtn) submitBtn.classList.add('is-success');
      if (submitText) submitText.textContent = `已进入 ${user.username} 的工作空间`;

      setTimeout(() => {
        if (gate) gate.classList.add('is-leaving');
        setTimeout(() => {
          if (gate) {
            gate.hidden = true;
            gate.classList.remove('is-leaving');
          }
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.classList.remove('is-success');
          }
          if (submitText) submitText.textContent = '进入工作空间';
          // 如果切换了用户或首次登录，刷新页面以加载对应工作空间的完整数据
          if (!prev || prev.uid !== user.uid) {
            window.location.reload();
          }
        }, 420);
      }, 280);
    } catch (_) {
      if (submitBtn) submitBtn.disabled = false;
      if (submitText) submitText.textContent = '进入工作空间';
      if (errorEl) errorEl.textContent = '无法连接后端服务（3891），请确认服务已启动';
    }
  }

  function openLoginGate(allowCancel) {
    const gate = createLoginGate();
    const cancelBtn = document.getElementById('login-cancel');
    const input = document.getElementById('login-username');
    if (cancelBtn) cancelBtn.hidden = !allowCancel;
    gate.hidden = false;
    gate.classList.remove('is-leaving');
    loadRecentUsers();
    setTimeout(() => {
      if (input) input.focus();
    }, 120);
  }

  function init() {
    const gate = createLoginGate();
    const form = document.getElementById('login-form');
    const input = document.getElementById('login-username');
    const cancelBtn = document.getElementById('login-cancel');

    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        submitLogin(input ? input.value : '');
      });
    }

    if (cancelBtn) {
      cancelBtn.addEventListener('click', () => {
        gate.classList.add('is-leaving');
        setTimeout(() => {
          gate.hidden = true;
          gate.classList.remove('is-leaving');
        }, 360);
      });
    }

    const saved = getSavedUser();
    updateAvatarUI(saved);

    // 顶栏头像点击切换工作空间
    const avatar = document.querySelector('.topbar .avatar');
    if (avatar) {
      avatar.addEventListener('click', () => openLoginGate(Boolean(getSavedUser())));
    }

    // 首次未登录自动展示登录页
    if (!saved) {
      openLoginGate(false);
    }

    window.LoopAuth = {
      getUser: getSavedUser,
      openLogin: () => openLoginGate(Boolean(getSavedUser())),
      logout: () => {
        try {
          localStorage.removeItem(STORAGE_UID);
          localStorage.removeItem(STORAGE_NAME);
        } catch (_) {}
        openLoginGate(false);
      },
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
