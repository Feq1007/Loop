/* =========================================================
   Loop · 真实后端数据桥 (Data Bridge)
   职责：在前端界面/动效零改动的前提下，把静态 mock 数据源
   切换为 WorkPlatform v3 Core 的真实 SQLite 数据，并把所有
   交互写操作真实落库。

   读接口：GET {API_BASE}/api/v1/loop/bootstrap?weekOffset=
   写接口：{API_BASE}/api/v1/*  （统一由 LoopBridge 封装）
   失败/超时：静默回退到 app.js 内置 mock，页面永不白屏。

   对外暴露：
   window.LoopDataBridge = { ready, isLive, source }   // 读桥（不变）
   window.LoopBridge = {                                // 写桥
     call(method, path, body) -> Promise<data|null>,    // 通用写
     bindId(tempId, realId), resolveId(id),             // 临时id→真实id
     mapIds(entries, keyFn),                            // 批量回填
     settle(ms) -> Promise<data|null>,                   // 写后重载真实数据
     isLive                                             // 后端是否在线
   }
   ========================================================= */
(() => {
  'use strict';

  // 可通过 window.__LOOP_API_BASE__ 覆盖（例如部署到非默认端口时）
  const API_BASE = (typeof window.__LOOP_API_BASE__ === 'string' && window.__LOOP_API_BASE__)
    ? window.__LOOP_API_BASE__.replace(/\/$/, '')
    : 'http://127.0.0.1:3891';
  const ENDPOINT = API_BASE + '/api/v1/loop/bootstrap';
  const TIMEOUT_MS = 4000;

  function weekOffsetFromHash() {
    try {
      const m = window.location.search.match(/[?&]weekOffset=(-?\d+)/);
      return m ? Number(m[1]) : 0;
    } catch (_) { return 0; }
  }

  function getWorkspaceHeaders(extra) {
    const h = Object.assign({ Accept: 'application/json' }, extra || {});
    try {
      const uid = localStorage.getItem('loop_workspace_uid');
      if (uid) h['X-Workspace-Uid'] = uid;
    } catch (_) {}
    return h;
  }

  function fetchWithTimeout(url, ms, optsOverride) {
    const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), ms) : null;
    const baseOpts = optsOverride || {};
    const opts = Object.assign({ credentials: 'omit' }, baseOpts, {
      headers: getWorkspaceHeaders(baseOpts.headers),
    });
    if (ctrl) opts.signal = ctrl.signal;
    return fetch(url, opts)
      .then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .finally(() => { if (timer) clearTimeout(timer); });
  }

  // ---------- 读桥（保持原样） ----------
  const bridge = {
    isLive: false,
    source: 'fallback',
    endpoint: ENDPOINT,
    ready: null,
  };

  bridge.ready = fetchWithTimeout(ENDPOINT + '?weekOffset=' + weekOffsetFromHash(), TIMEOUT_MS, { method: 'GET' })
    .then((json) => {
      const data = json && (json.data || json);
      if (!data || typeof data !== 'object' || !Array.isArray(data.tasks)) {
        throw new Error('INVALID_PAYLOAD');
      }
      bridge.isLive = true;
      bridge.source = 'backend';
      if (!window.__LOOP_BACKEND_DATA__) window.__LOOP_BACKEND_DATA__ = data;
      if (!window.__LOOP_AI_DECK__ && Array.isArray(data.aiDeck) && data.aiDeck.length) window.__LOOP_AI_DECK__ = data.aiDeck;
      try { window.dispatchEvent(new CustomEvent('loop:data-ready', { detail: { source: 'backend' } })); } catch (_) {}
      return data;
    })
    .catch(() => {
      bridge.isLive = false;
      bridge.source = 'fallback';
      try { window.dispatchEvent(new CustomEvent('loop:data-ready', { detail: { source: 'fallback' } })); } catch (_) {}
      return null;
    });

  window.LoopDataBridge = bridge;

  // ---------- 写桥 ----------
  // 临时 id -> 后端真实 id（本次会话内有效；刷新后由 bootstrap 提供真实 id）
  const idMap = Object.create(null);

  function normalizePath(path) {
    if (/^https?:\/\//i.test(path)) return path;
    return API_BASE + (path.startsWith('/') ? path : '/' + path);
  }

  function extractData(json) {
    return json && (json.data !== undefined ? json.data : json);
  }

  const writeBridge = {
    isLive: false,
    call(method, path, body) {
      if (!bridge.isLive) return Promise.resolve(null); // 后端离线：静默跳过，界面行为不变
      const opts = { method: method || 'POST', headers: { Accept: 'application/json' } };
      if (body !== undefined && body !== null) {
        opts.headers['Content-Type'] = 'application/json';
        opts.body = JSON.stringify(body);
      }
      return fetchWithTimeout(normalizePath(path), TIMEOUT_MS, opts)
        .then(extractData)
        .catch(() => null);
    },
    // SSE 流式：POST 一个请求，逐事件回调 onEvent(event, data)，返回是否成功
    stream(path, body, onEvent) {
      if (!bridge.isLive) return Promise.resolve(false);
      const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      const opts = {
        method: 'POST',
        headers: getWorkspaceHeaders({ Accept: 'text/event-stream', 'Content-Type': 'application/json' }),
        body: JSON.stringify(body || {}),
        credentials: 'omit',
      };
      if (ctrl) opts.signal = ctrl.signal;
      return fetch(normalizePath(path), opts)
        .then((res) => {
          if (!res.ok || !res.body) return false;
          const reader = res.body.getReader();
          const dec = new TextDecoder();
          let buf = '';
          let got = false;
          const handle = (block) => {
            const evLine = block.match(/^event:\s*(.+)$/m);
            const dataLine = block.match(/^data:\s*(.*)$/m);
            if (!evLine || !dataLine) return;
            let data = {};
            try { data = JSON.parse(dataLine[1]); } catch (_) { return; }
            got = true;
            try { onEvent && onEvent(evLine[1].trim(), data); } catch (_) {}
          };
          return reader.read().then(function pump(result) {
            if (result.done) { if (buf.trim()) handle(buf); return got; }
            buf += dec.decode(result.value, { stream: true });
            const blocks = buf.split('\n\n');
            buf = blocks.pop() || '';
            blocks.forEach(handle);
            return reader.read().then(pump);
          });
        })
        .catch(() => false);
    },
    post(path, body) { return this.call('POST', path, body); },
    patch(path, body) { return this.call('PATCH', path, body); },
    put(path, body)   { return this.call('PUT', path, body); },
    del(path)         { return this.call('DELETE', path); },
    // 临时 id 绑定真实 id（创建成功后调用）
    bindId(tempId, realId) {
      if (tempId && realId && tempId !== realId) idMap[String(tempId)] = String(realId);
      return realId;
    },
    resolveId(id) { return idMap[String(id)] || id; },
    // 批量回填：对 entries 每项，用 keyFn 取临时 id，用后端返回的真实 id 覆盖其 .id
    mapIds(entries, realIds) {
      if (!Array.isArray(entries) || !Array.isArray(realIds)) return;
      entries.forEach((entry, i) => {
        if (entry && realIds[i]) this.bindId(entry.id, realIds[i]);
      });
    },
    // 写操作后延迟重载真实数据（默认 450ms，等待后端事务提交）
    settle(ms) {
      const wait = ms == null ? 450 : ms;
      return new Promise((resolve) => {
        setTimeout(() => {
          fetchWithTimeout(ENDPOINT + '?weekOffset=' + weekOffsetFromHash(), TIMEOUT_MS, { method: 'GET' })
            .then(extractData)
            .then((data) => {
              if (data && Array.isArray(data.tasks)) {
                bridge.isLive = true;
                resolve(data);
              } else resolve(null);
            })
            .catch(() => resolve(null));
        }, wait);
      });
    },
  };

  // 读桥完成后同步写桥在线状态
  bridge.ready.then((data) => { writeBridge.isLive = !!data; });
  // 允许外部（app.js）在 settle 成功后刷新读桥快照
  window.LoopBridge = writeBridge;
})();
