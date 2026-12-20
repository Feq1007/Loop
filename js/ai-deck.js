/* =========================================================
   Loop · 首页 AI 建议「上下抽屉」+ 动效库示例
   - 多条 AI 建议
   - 鼠标/触摸上下拖拽、↑↓ 按钮、键盘 ↑↓
   - 首尾克隆，无缝无限循环
   - 减少动效 / 关闭动效时沿用 LoopMotion 的时长
   ========================================================= */
(() => {
  'use strict';

  const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  const notify = (message, opts = {}) => {
    if (window.LoopMotion && typeof window.LoopMotion.toast === 'function') {
      window.LoopMotion.toast(message, opts);
    }
  };
  const animMs = (ms) => {
    if (window.LoopMotion && typeof window.LoopMotion.dur === 'function') {
      return Math.max(0, window.LoopMotion.dur(ms));
    }
    return ms;
  };

  // -------------------------------------------------------
  // 首页：AI 建议（按时间安排 / 执行 / 记忆 / 复盘等模块给建议）
  // -------------------------------------------------------
  const HOME_ITEMS = [
    {
      id: 'ai-read', module: '时间安排', hue: 'var(--c-schedule)', action: 'reading', cta: '接受调整',
      text: '你最近的深度工作集中在 <b>21:00–23:00</b>，阅读连续两天被挤掉。建议把「阅读 DDIA」移到午饭后 <b>13:00</b>。'
    },
    {
      id: 'ai-block', module: '执行跟踪', hue: 'var(--c-execute)', action: 'blocking', cta: '排进今晚',
      text: '「MCP 工具注册」已阻塞 <b>2 天</b>。建议今晚先排 50 分钟处理；仍无进展时，明早自动发送跟进。'
    },
    {
      id: 'ai-spec', module: '目标规划', hue: 'var(--c-plan)', action: 'execute', cta: '查看任务',
      text: '「输出设计原则与 28 项动效规范」还差 <b>2 个步骤</b>。先跑通最小闭环，再补清单，能少返工一轮。'
    },
    {
      id: 'ai-memory', module: '记忆沉淀', hue: 'var(--c-memory)', action: 'memory', cta: '去确认',
      text: '有 <b>4 条记忆</b>待确认，其中 3 条和本周决策相关。你确认后，AI 才会继续使用它们。'
    },
    {
      id: 'ai-review', module: '复盘评估', hue: 'var(--c-review)', action: 'schedule', cta: '去排期',
      text: '本周闭环 <b>72%</b>，复盘还没开始。建议周日 <b>21:00</b> 留 30 分钟，把没兑现的写清楚。'
    }
  ];

  // -------------------------------------------------------
  // 动效图谱里的演示数据
  // -------------------------------------------------------
  const DEMO_ITEMS = [
    {
      id: 'demo-read', module: '时间安排', hue: 'var(--c-schedule)', cta: '采纳',
      text: '把 <b>「阅读 DDIA」</b> 移到午饭后，避开晚间深度时段的冲突。'
    },
    {
      id: 'demo-block', module: '执行跟踪', hue: 'var(--c-execute)', cta: '采纳',
      text: '给阻塞 2 天的任务排一个 <b>50 分钟</b> 专注块；仍无进展就自动跟进。'
    },
    {
      id: 'demo-review', module: '复盘评估', hue: 'var(--c-review)', cta: '采纳',
      text: '本周闭环 <b>72%</b>，周日留 30 分钟复盘，把没兑现的写清楚。'
    }
  ];

  function findTimeline(needle) {
    return Array.from(document.querySelectorAll('#home-timeline .tl-item'))
      .find((li) => li.textContent.includes(needle)) || null;
  }

  function homeAccept(item, api, realIndex) {
    if (item.action === 'reading') {
      const li = findTimeline('阅读 DDIA');
      if (!li) { notify('没有找到这条时间线', { type: 'info' }); return; }
      const timeEl = li.querySelector('time');
      const smallEl = li.querySelector('small');
      if (!timeEl || !smallEl) return;
      const prev = { time: timeEl.textContent, small: smallEl.textContent, done: li.classList.contains('done') };
      timeEl.textContent = '13:00';
      smallEl.textContent = '阅读计划 · 已移至午饭后 30 分钟';
      li.classList.add('done');
      notify('已采纳建议：阅读 DDIA 已移至午饭后 13:00', {
        type: 'ok', actionLabel: '撤回',
        onAction: () => {
          timeEl.textContent = prev.time;
          smallEl.textContent = prev.small;
          li.classList.toggle('done', prev.done);
          api.setAccepted(realIndex, false);
        }
      });
      return;
    }

    if (item.action === 'blocking') {
      const li = findTimeline('MCP 工具注册');
      if (!li) { notify('没有找到这条时间线', { type: 'info' }); return; }
      const smallEl = li.querySelector('small');
      if (!smallEl) return;
      const prev = smallEl.textContent;
      smallEl.textContent = '已排入今晚 21:00 · 预计 50 分钟';
      notify('已采纳建议：MCP 工具注册排入今晚 21:00', {
        type: 'ok', actionLabel: '撤回',
        onAction: () => {
          smallEl.textContent = prev;
          api.setAccepted(realIndex, false);
        }
      });
      return;
    }

    // 其余建议：带着已处理状态跳转到对应页面（兼容后端 action 值）
    const target = item.action === 'memory' ? '#memory'
      : (item.action === 'schedule' || item.action === 'autoschedule') ? '#schedule'
      : item.action === 'plan' ? '#plan'
      : item.action === 'review' ? '#review'
      : '#execute';
    setTimeout(() => { location.hash = target; }, 120);
  }

  // 优先采用后端 getLoopBootstrap 返回的真实 AI 建议；无后端时回退内置静态示例
  function resolveHomeItems() {
    const live = window.__LOOP_AI_DECK__;
    if (Array.isArray(live) && live.length > 0) {
      return live.map((it) => ({
        id: it.id,
        module: it.module || 'AI 建议',
        hue: it.hue || 'var(--accent)',
        action: it.action || 'execute',
        cta: it.cta || '查看',
        text: String(it.text || ''),
        source: 'backend'
      }));
    }
    return HOME_ITEMS;
  }

  // -------------------------------------------------------
  // 通用组件
  // -------------------------------------------------------
  const instances = new Set();

  function mount(root, config) {
    if (!root || root.dataset.aiDeckMounted) return null;
    const items = (config.items || []).map((it) => ({ ...it, accepted: false }));
    const total = items.length;
    if (!total) return null;
    root.dataset.aiDeckMounted = '1';
    root.classList.add('ai-deck');

    root.innerHTML = `
      <div class="ai-deck-top">
        <span class="ai-deck-badge"><svg class="ic"><use href="#i-sparkle"/></svg>${esc(config.badge || 'AI 建议')}</span>
        <span class="ai-deck-mod"></span>
        <span class="ai-deck-hint">上下滑动</span>
        <span class="ai-deck-pos" aria-live="polite"><b>1</b><span>/</span><span class="ai-deck-total">${total}</span></span>
        <div class="ai-deck-nav">
          <button class="ai-deck-arrow" type="button" data-ai-prev aria-label="上一条建议"><svg class="ic"><use href="#i-arrow-up"/></svg></button>
          <button class="ai-deck-arrow" type="button" data-ai-next aria-label="下一条建议"><svg class="ic"><use href="#i-down"/></svg></button>
        </div>
      </div>
      <div class="ai-deck-viewport" tabindex="0" role="group" aria-roledescription="carousel" aria-label="${esc(config.ariaLabel || 'AI 建议，上下滑动切换')}">
        <div class="ai-deck-track"></div>
      </div>`;

    const viewport = root.querySelector('.ai-deck-viewport');
    const track = root.querySelector('.ai-deck-track');
    const modEl = root.querySelector('.ai-deck-mod');
    const posB = root.querySelector('.ai-deck-pos b');
    const posTotal = root.querySelector('.ai-deck-total');

    let index = 1;               // 克隆后真实的第一条
    let transitioning = false;
    let drag = null;

    function actionsHtml(item) {
      if (item.accepted) {
        return '<span class="ai-deck-done"><svg class="ic"><use href="#i-check"/></svg>已处理</span>';
      }
      return `
        <button class="btn btn-primary sm" type="button" data-ai-accept><span class="btn-label">${esc(item.cta || '采纳')}</span></button>
        <button class="btn btn-ghost sm" type="button" data-ai-defer>暂缓</button>`;
    }

    function slideHtml(item, realIndex, clone) {
      return `<div class="ai-deck-slide" data-ai-real-index="${realIndex}"${clone ? ' data-ai-clone="1" inert aria-hidden="true"' : ''}>
        <div class="ai-deck-text">${item.text}</div>
        <div class="ai-deck-acts">${actionsHtml(item)}</div>
      </div>`;
    }

    function renderSlides() {
      track.innerHTML = [
        slideHtml(items[total - 1], total - 1, true),
        ...items.map((it, i) => slideHtml(it, i, false)),
        slideHtml(items[0], 0, true)
      ].join('');
    }

    function slideHeight() {
      const raw = getComputedStyle(root).getPropertyValue('--ai-slide-h').trim();
      const n = parseFloat(raw);
      if (Number.isFinite(n) && n > 0) return n;
      const first = root.querySelector('.ai-deck-slide');
      return first ? first.getBoundingClientRect().height : 132;
    }

    function applyTransform(i, animate) {
      const h = slideHeight();
      const ms = animate ? animMs(360) : 0;
      track.style.transition = ms > 0
        ? `transform ${ms}ms cubic-bezier(.22, 1, .36, 1)`
        : 'none';
      track.style.transform = `translate3d(0, ${-i * h}px, 0)`;
      if (!animate) void track.offsetHeight;
    }

    function updateHeader() {
      const real = ((index - 1) % total + total) % total;
      const item = items[real];
      if (!item) return;
      root.style.setProperty('--hue', item.hue || 'var(--accent)');
      if (modEl) modEl.textContent = item.module || '';
      if (posB) posB.textContent = String(real + 1);
      if (posTotal) posTotal.textContent = String(total);
      // 只有当前可见的真实卡片可点击 / 可聚焦；克隆与非当前卡片不可达
      track.querySelectorAll('.ai-deck-slide').forEach((slide) => {
        const active = !slide.hasAttribute('data-ai-clone')
          && Number(slide.dataset.aiRealIndex) === real;
        if (active) {
          slide.inert = false;
          slide.removeAttribute('aria-hidden');
        } else {
          slide.inert = true;
          slide.setAttribute('aria-hidden', 'true');
        }
      });
    }

    function settle() {
      if (index === 0) {
        index = total;
        applyTransform(index, false);
      } else if (index === total + 1) {
        index = 1;
        applyTransform(index, false);
      }
      transitioning = false;
      updateHeader();
    }

    function go(dir) {
      if (transitioning || drag) return;
      transitioning = true;
      const target = index + dir;
      const ms = animMs(360);
      applyTransform(target, true);
      if (ms <= 5) {
        index = target;
        settle();
        return;
      }
      let finished = false;
      let timer = null;
      const finish = () => {
        if (finished) return;
        finished = true;
        if (timer) window.clearTimeout(timer);
        track.removeEventListener('transitionend', onEnd);
        index = target;
        settle();
      };
      const onEnd = (e) => {
        if (e.target === track && e.propertyName === 'transform') finish();
      };
      track.addEventListener('transitionend', onEnd);
      timer = window.setTimeout(finish, ms + 100);
    }

    function setAccepted(realIndex, value) {
      if (!items[realIndex]) return;
      items[realIndex].accepted = !!value;
      track.querySelectorAll(`.ai-deck-slide[data-ai-real-index="${realIndex}"] .ai-deck-acts`)
        .forEach((acts) => { acts.innerHTML = actionsHtml(items[realIndex]); });
    }

    const api = {
      next: () => go(1),
      prev: () => go(-1),
      setAccepted,
      get index() { return ((index - 1) % total + total) % total; },
      items
    };

    function accept(realIndex, button) {
      const item = items[realIndex];
      if (!item || item.accepted) return;
      if (config.onAccept) config.onAccept(item, api, realIndex);
      setAccepted(realIndex, true);
      window.setTimeout(() => {
        if (root.isConnected) go(1);
      }, 420);
    }

    root.addEventListener('click', (e) => {
      const prev = e.target.closest('[data-ai-prev]');
      if (prev) { e.preventDefault(); go(-1); return; }
      const next = e.target.closest('[data-ai-next]');
      if (next) { e.preventDefault(); go(1); return; }
      const acceptBtn = e.target.closest('[data-ai-accept]');
      const deferBtn = e.target.closest('[data-ai-defer]');
      if (!acceptBtn && !deferBtn) return;
      const slide = e.target.closest('.ai-deck-slide');
      if (!slide) return;
      const realIndex = Number(slide.dataset.aiRealIndex);
      if (!Number.isFinite(realIndex) || !items[realIndex]) return;
      if (acceptBtn) {
        e.preventDefault();
        accept(realIndex, acceptBtn);
      } else {
        e.preventDefault();
        if (config.onDefer) config.onDefer(items[realIndex], api, realIndex);
        window.setTimeout(() => go(1), 120);
      }
    });

    // ---- 上下拖拽 ----
    viewport.addEventListener('pointerdown', (e) => {
      if (transitioning || drag) return;
      if (e.target.closest('button, a, input, select, textarea')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      drag = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startTime: performance.now(),
        active: false
      };
      try { viewport.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      track.style.transition = 'none';
      try { viewport.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
    });

    viewport.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dy = e.clientY - drag.startY;
      const dx = e.clientX - drag.startX;
      if (!drag.active) {
        if (Math.abs(dy) < 4 && Math.abs(dx) < 4) return;
        if (Math.abs(dx) > Math.abs(dy)) {
          drag = null;
          applyTransform(index, true);
          return;
        }
        drag.active = true;
      }
      const h = slideHeight();
      track.style.transform = `translate3d(0, ${-index * h + dy}px, 0)`;
      e.preventDefault();
    });

    function endDrag(e) {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag;
      drag = null;
      try { viewport.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      if (!d.active) {
        applyTransform(index, true);
        return;
      }
      const dy = e.clientY - d.startY;
      const dt = Math.max(1, performance.now() - d.startTime);
      const velocity = dy / dt;
      const h = slideHeight();
      const threshold = Math.min(h * 0.2, 44);
      if (Math.abs(dy) > threshold || Math.abs(velocity) > 0.55) {
        go(dy < 0 ? 1 : -1);
      } else {
        applyTransform(index, true);
      }
    }
    viewport.addEventListener('pointerup', endDrag);
    viewport.addEventListener('pointercancel', endDrag);

    viewport.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp') { e.preventDefault(); go(-1); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); go(1); }
    });

    const instance = {
      relayout() {
        if (transitioning) return;
        applyTransform(index, false);
        updateHeader();
      }
    };
    instances.add(instance);

    renderSlides();
    applyTransform(index, false);
    updateHeader();
    return api;
  }

  // -------------------------------------------------------
  // 初始化
  // -------------------------------------------------------
  function init() {
    const home = document.querySelector('[data-ai-deck="home"]');
    if (home) {
      mount(home, {
        badge: 'AI 节奏建议',
        ariaLabel: 'AI 节奏建议，上下滑动切换',
        items: resolveHomeItems(),
        onAccept: homeAccept,
        onDefer: () => notify('已暂缓，先看下一条', { type: 'info' })
      });
    }

    document.querySelectorAll('[data-ai-deck="demo"]').forEach((root) => {
      mount(root, {
        badge: 'AI 建议',
        ariaLabel: 'AI 建议示例，上下滑动切换',
        items: DEMO_ITEMS,
        onAccept: () => notify('示例建议已处理，继续下一条', { type: 'ok' }),
        onDefer: () => notify('已暂缓', { type: 'info' })
      });
    });
  }

  let resizeRaf = 0;
  window.addEventListener('resize', () => {
    if (resizeRaf) cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = 0;
      instances.forEach((instance) => instance.relayout());
    });
  });

  function bootWithData() {
    init();
    // 后端数据可能晚于本脚本到达：数据就绪后用真实 aiDeck 重新挂载首页卡片
    try {
      const refreshHome = () => {
        if (!window.__LOOP_AI_DECK__ || !Array.isArray(window.__LOOP_AI_DECK__) || !window.__LOOP_AI_DECK__.length) return;
        const home = document.querySelector('[data-ai-deck="home"]');
        if (!home) return;
        delete home.dataset.aiDeckMounted;
        home.innerHTML = '';
        mount(home, {
          badge: 'AI 节奏建议',
          ariaLabel: 'AI 节奏建议，上下滑动切换',
          items: resolveHomeItems(),
          onAccept: homeAccept,
          onDefer: () => notify('已暂缓，先看下一条', { type: 'info' })
        });
      };
      if (window.__LOOP_AI_DECK__) refreshHome();
      else window.addEventListener('loop:data-ready', refreshHome);
    } catch (_) { /* ignore */ }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootWithData);
  else bootWithData();
})();
