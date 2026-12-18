/* =========================================================
   Loop · 动效引擎 Motion Engine (26 种交互动效核心)
   零依赖 · 尊重 prefers-reduced-motion · 统一节奏令牌
   ========================================================= */
(() => {
  'use strict';

  const root = document.documentElement;
  const finePointer = window.matchMedia('(pointer: fine)');
  const reducedPref = window.matchMedia('(prefers-reduced-motion: reduce)');

  const state = {
    mode: reducedPref.matches ? 'off' : 'full',
    cursor: true,
    trail: true,
    bg: true,
    danmaku: true,
    mx: window.innerWidth * 0.5,
    my: window.innerHeight * 0.5,
    hasPointer: false,
    lastClick: { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 },
  };

  function mult() {
    if (state.mode === 'off') return 0;
    if (state.mode === 'reduced') return 0.55;
    return 1;
  }

  function dur(ms) {
    return Math.round(ms * mult());
  }

  function cssVar(name, fallback = '') {
    return getComputedStyle(root).getPropertyValue(name).trim() || fallback;
  }

  /* =========================================================
     0. 动效强度与开关同步
     ========================================================= */
  function applyMotionSettings() {
    root.dataset.motion = state.mode;
    const cursorActive = finePointer.matches && state.cursor && state.mode !== 'off';
    root.classList.toggle('has-cursor', cursorActive);

    document.querySelectorAll('[data-setting]').forEach((el) => {
      const key = el.dataset.setting;
      if (key in state && el.checked !== state[key]) {
        el.checked = state[key];
      }
    });

    const motionSeg = document.querySelector('[data-seg="motion"]');
    if (motionSeg) {
      motionSeg.querySelectorAll('button').forEach((b) => {
        b.classList.toggle('is-active', b.dataset.val === state.mode);
      });
      syncSeg(motionSeg);
    }

    const dmLayer = document.getElementById('danmaku-layer');
    if (dmLayer) {
      const onHome = document.body.dataset.route === 'home' || !document.body.dataset.route;
      dmLayer.hidden = !state.danmaku || state.mode === 'off' || !onHome;
    }
  }

  /* =========================================================
     1. 指针响应背景 (#fx-bg) + 光标拖尾 (#fx-trail) + 自定义光标
     ========================================================= */
  const bgCanvas = document.getElementById('fx-bg');
  const bgCtx = bgCanvas ? bgCanvas.getContext('2d') : null;
  const trailCanvas = document.getElementById('fx-trail');
  const trailCtx = trailCanvas ? trailCanvas.getContext('2d') : null;
  const cursorEl = document.querySelector('.cursor');
  const cursorDot = cursorEl ? cursorEl.querySelector('.cursor-dot') : null;
  const cursorRing = cursorEl ? cursorEl.querySelector('.cursor-ring') : null;
  const cursorLabel = cursorEl ? cursorEl.querySelector('.cursor-label') : null;

  let vw = window.innerWidth;
  let vh = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  function resizeCanvases() {
    vw = window.innerWidth;
    vh = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    [bgCanvas, trailCanvas].forEach((c) => {
      if (!c) return;
      c.width = Math.round(vw * dpr);
      c.height = Math.round(vh * dpr);
      c.style.width = vw + 'px';
      c.style.height = vh + 'px';
      const ctx = c.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    });
  }

  let rx = state.mx;
  let ry = state.my;
  let bgX = state.mx;
  let bgY = state.my;
  const trailPts = [];
  let cachedDotRgb = '20, 20, 24';
  let cachedAccent = '#FF5A1F';
  let cachedTheme = root.dataset.theme;

  function refreshThemeCache() {
    cachedTheme = root.dataset.theme;
    cachedDotRgb = cssVar('--dot', cachedTheme === 'dark' ? '255, 255, 255' : '20, 20, 24');
    cachedAccent = cssVar('--accent', '#FF5A1F');
  }

  function hexToRgb(color) {
    if (!color) return [255, 90, 31];
    if (color.startsWith('rgb')) {
      const m = color.match(/\d+/g);
      return m ? m.slice(0, 3).map(Number) : [255, 90, 31];
    }
    let hex = color.replace('#', '');
    if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
    const n = parseInt(hex, 16);
    if (Number.isNaN(n)) return [255, 90, 31];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function drawBg() {
    if (!bgCtx) return;
    bgCtx.clearRect(0, 0, vw, vh);
    if (!state.bg || state.mode === 'off') return;

    const isDark = cachedTheme === 'dark';
    const spacing = 30;
    const radius = state.mode === 'reduced' ? 120 : 175;
    const radiusSq = radius * radius;
    const baseAlpha = isDark ? 0.075 : 0.085;
    const [ar, ag, ab] = hexToRgb(cachedAccent);

    // Subtle radial ambient glow under pointer
    if (state.hasPointer) {
      const grad = bgCtx.createRadialGradient(bgX, bgY, 0, bgX, bgY, radius * 1.45);
      grad.addColorStop(0, `rgba(${ar}, ${ag}, ${ab}, ${isDark ? 0.085 : 0.065})`);
      grad.addColorStop(1, `rgba(${ar}, ${ag}, ${ab}, 0)`);
      bgCtx.fillStyle = grad;
      bgCtx.fillRect(bgX - radius * 1.5, bgY - radius * 1.5, radius * 3, radius * 3);
    }

    const cols = Math.ceil(vw / spacing);
    const rows = Math.ceil(vh / spacing);
    const baseFill = `rgba(${cachedDotRgb}, ${baseAlpha})`;

    for (let r = 0; r <= rows; r++) {
      const y = r * spacing + 14;
      const dy = y - bgY;
      const dySq = dy * dy;
      for (let c = 0; c <= cols; c++) {
        const x = c * spacing + 14;
        const dx = x - bgX;
        const distSq = dx * dx + dySq;
        if (state.hasPointer && distSq < radiusSq) {
          const t = 1 - Math.sqrt(distSq) / radius;
          const ease = t * t;
          const sz = 1.1 + ease * 2.1;
          const a = baseAlpha + ease * (isDark ? 0.42 : 0.36);
          bgCtx.fillStyle = `rgba(${ar}, ${ag}, ${ab}, ${a.toFixed(3)})`;
          bgCtx.beginPath();
          bgCtx.arc(x, y, sz, 0, Math.PI * 2);
          bgCtx.fill();
        } else {
          bgCtx.fillStyle = baseFill;
          bgCtx.fillRect(x - 0.85, y - 0.85, 1.7, 1.7);
        }
      }
    }
  }

  function drawTrail(now) {
    if (!trailCtx) return;
    trailCtx.clearRect(0, 0, vw, vh);
    const allowTrail = state.trail && state.mode !== 'off' && finePointer.matches;
    if (!allowTrail) {
      trailPts.length = 0;
      return;
    }

    const maxAge = state.mode === 'reduced' ? 160 : 260;
    while (trailPts.length && now - trailPts[0].t > maxAge) {
      trailPts.shift();
    }
    if (trailPts.length < 2) return;

    const [ar, ag, ab] = hexToRgb(cachedAccent);
    trailCtx.lineCap = 'round';
    trailCtx.lineJoin = 'round';

    for (let i = 1; i < trailPts.length; i++) {
      const p0 = trailPts[i - 1];
      const p1 = trailPts[i];
      const life = 1 - (now - p1.t) / maxAge;
      if (life <= 0) continue;
      const speed = Math.min(Math.hypot(p1.x - p0.x, p1.y - p0.y), 42);
      const width = Math.max(0.8, (1.2 + speed * 0.14) * life * (state.mode === 'reduced' ? 0.65 : 1));
      const alpha = life * life * (state.mode === 'reduced' ? 0.25 : 0.42);

      trailCtx.strokeStyle = `rgba(${ar}, ${ag}, ${ab}, ${alpha.toFixed(3)})`;
      trailCtx.lineWidth = width;
      trailCtx.beginPath();
      trailCtx.moveTo(p0.x, p0.y);
      trailCtx.lineTo(p1.x, p1.y);
      trailCtx.stroke();
    }
  }

  function tick(now) {
    if (cachedTheme !== root.dataset.theme) refreshThemeCache();

    // Smooth pointer lag
    bgX += (state.mx - bgX) * 0.12;
    bgY += (state.my - bgY) * 0.12;
    rx += (state.mx - rx) * 0.18;
    ry += (state.my - ry) * 0.18;

    if (cursorEl && root.classList.contains('has-cursor')) {
      cursorDot.style.transform = `translate3d(${state.mx}px, ${state.my}px, 0)`;
      cursorRing.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
    }

    drawBg();
    drawTrail(now);
    requestAnimationFrame(tick);
  }

  function updateCursorTarget(target) {
    if (!cursorEl || !root.classList.contains('has-cursor')) return;
    const el = target && target.nodeType === 1 ? target : null;
    if (!el) return;

    const labelHost = el.closest('[data-cursor-label]');
    const textHost = el.closest('input:not([type="checkbox"]):not([type="radio"]), textarea, [contenteditable="true"]');
    const linkHost = el.closest(
      'a, button, [data-cursor="link"], .option, .bl-item, .task-main, .cal-event.is-ai, .cal-slot, .check, .switch, .share-thumb, .ch-bar, .source'
    );

    cursorEl.classList.remove('is-label', 'is-text', 'is-link');
    if (labelHost) {
      cursorEl.classList.add('is-label');
      if (cursorLabel) cursorLabel.textContent = labelHost.dataset.cursorLabel;
    } else if (textHost) {
      cursorEl.classList.add('is-text');
    } else if (linkHost) {
      cursorEl.classList.add('is-link');
    }
  }

  /* =========================================================
     2. 跟随鼠标转动 (轨道、指针、双眸)
     ========================================================= */
  function updateFollowMouse(x, y) {
    if (state.mode === 'off') return;
    const factor = state.mode === 'reduced' ? 0.5 : 1;

    // Home orbit tilt & core needle
    const orbit = document.getElementById('orbit');
    if (orbit && !orbit.closest('[hidden]')) {
      const rect = orbit.getBoundingClientRect();
      if (rect.width > 0) {
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = x - cx;
        const dy = y - cy;
        const nx = Math.max(-1, Math.min(1, dx / (vw * 0.5)));
        const ny = Math.max(-1, Math.min(1, dy / (vh * 0.5)));
        orbit.style.setProperty('--rx', `${(-ny * 8 * factor).toFixed(2)}deg`);
        orbit.style.setProperty('--ry', `${(nx * 8 * factor).toFixed(2)}deg`);

        const needle = orbit.querySelector('.core-needle');
        if (needle) {
          const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
          needle.style.setProperty('--angle', `${deg.toFixed(1)}deg`);
        }
      }
    }

    // All visible eyes track pointer
    document.querySelectorAll('.eye').forEach((eye) => {
      if (eye.offsetParent === null) return;
      const pupil = eye.querySelector('.pupil');
      if (!pupil) return;
      const rect = eye.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const angle = Math.atan2(y - cy, x - cx);
      const maxX = Math.max(3, rect.width * 0.22);
      const maxY = Math.max(5, rect.height * 0.24);
      const dist = Math.min(1, Math.hypot(x - cx, y - cy) / 220);
      pupil.style.setProperty('--px', `${(Math.cos(angle) * maxX * dist).toFixed(1)}px`);
      pupil.style.setProperty('--py', `${(Math.sin(angle) * maxY * dist).toFixed(1)}px`);
    });
  }

  /* =========================================================
     3. 磁吸按钮 ([data-magnetic])
     ========================================================= */
  let activeMagnetic = null;

  function handleMagneticMove(e) {
    if (state.mode === 'off') return;
    const btn = e.target.closest ? e.target.closest('[data-magnetic]') : null;
    if (activeMagnetic && activeMagnetic !== btn) {
      resetMagnetic(activeMagnetic);
      activeMagnetic = null;
    }
    if (!btn) return;
    activeMagnetic = btn;
    const rect = btn.getBoundingClientRect();
    const strength = state.mode === 'reduced' ? 0.18 : 0.35;
    const dx = (e.clientX - (rect.left + rect.width / 2)) * strength;
    const dy = (e.clientY - (rect.top + rect.height / 2)) * strength;
    const clamp = (v, m) => Math.max(-m, Math.min(m, v));
    btn.style.transition = 'transform 80ms linear';
    btn.style.transform = `translate3d(${clamp(dx, 16).toFixed(1)}px, ${clamp(dy, 12).toFixed(1)}px, 0)`;
    const inner = btn.querySelector('[data-magnetic-inner]');
    if (inner) {
      inner.style.transition = 'transform 80ms linear';
      inner.style.transform = `translate3d(${clamp(dx * 0.45, 7).toFixed(1)}px, ${clamp(dy * 0.45, 5).toFixed(1)}px, 0)`;
    }
  }

  function resetMagnetic(btn) {
    if (!btn) return;
    btn.style.transition = `transform ${dur(420)}ms cubic-bezier(.34, 1.56, .64, 1)`;
    btn.style.transform = '';
    const inner = btn.querySelector('[data-magnetic-inner]');
    if (inner) {
      inner.style.transition = `transform ${dur(420)}ms cubic-bezier(.34, 1.56, .64, 1)`;
      inner.style.transform = '';
    }
  }

  /* =========================================================
     4. 倾斜卡片 ([data-tilt]) + 光标聚光灯 ([data-spotlight]) + 局部光晕
     ========================================================= */
  let activeTilt = null;

  function handleTiltMove(e) {
    if (state.mode === 'off') return;
    const card = e.target.closest ? e.target.closest('[data-tilt]') : null;
    if (activeTilt && activeTilt !== card) {
      resetTilt(activeTilt);
      activeTilt = null;
    }
    if (!card) return;
    activeTilt = card;
    const rect = card.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const maxDeg = state.mode === 'reduced' ? 4 : 8;
    const rxDeg = (0.5 - py) * maxDeg * 2;
    const ryDeg = (px - 0.5) * maxDeg * 2;
    card.classList.add('is-tilting');
    card.style.transform = `perspective(900px) rotateX(${rxDeg.toFixed(2)}deg) rotateY(${ryDeg.toFixed(2)}deg) translateY(-2px)`;
    card.style.setProperty('--gx', `${(px * 100).toFixed(1)}%`);
    card.style.setProperty('--gy', `${(py * 100).toFixed(1)}%`);
  }

  function resetTilt(card) {
    if (!card) return;
    card.classList.remove('is-tilting');
    card.style.transform = '';
  }

  function handleSpotlightMove(e) {
    const spot = e.target.closest ? e.target.closest('[data-spotlight]') : null;
    if (spot) {
      spot.querySelectorAll('.option').forEach((card) => {
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--mx', `${(e.clientX - rect.left).toFixed(1)}px`);
        card.style.setProperty('--my', `${(e.clientY - rect.top).toFixed(1)}px`);
      });
    }
    const glow = e.target.closest ? e.target.closest('[data-pointer-glow]') : null;
    if (glow) {
      const rect = glow.getBoundingClientRect();
      glow.style.setProperty('--px', `${(e.clientX - rect.left).toFixed(1)}px`);
      glow.style.setProperty('--py', `${(e.clientY - rect.top).toFixed(1)}px`);
    }
  }

  /* =========================================================
     5. 提示气泡 Tooltip ([data-tip])
     ========================================================= */
  const tooltipEl = document.getElementById('tooltip');
  let tipTarget = null;
  let tipTimer = null;
  let tipWarmUntil = 0;

  function positionTip(el) {
    if (!tooltipEl || !el) return;
    tooltipEl.textContent = el.dataset.tip;
    const rect = el.getBoundingClientRect();
    const tw = tooltipEl.offsetWidth || 80;
    const th = tooltipEl.offsetHeight || 28;
    let x = rect.left + rect.width / 2 - tw / 2;
    x = Math.max(10, Math.min(vw - tw - 10, x));
    let y = rect.top - th - 10;
    let below = false;
    if (y < 10) {
      y = rect.bottom + 10;
      below = true;
    }
    tooltipEl.classList.toggle('is-below', below);
    tooltipEl.style.setProperty('--tx', `${Math.round(x)}px`);
    tooltipEl.style.setProperty('--ty', `${Math.round(y)}px`);
  }

  function showTip(el) {
    if (!tooltipEl || !el || !el.dataset.tip) return;
    const warm = performance.now() < tipWarmUntil;
    tooltipEl.classList.toggle('is-warm', warm);
    clearTimeout(tipTimer);
    const delay = warm ? 0 : (state.mode === 'off' ? 120 : 400);
    tipTimer = setTimeout(() => {
      if (tipTarget !== el) return;
      positionTip(el);
      tooltipEl.classList.add('is-on');
      tipWarmUntil = performance.now() + 700;
    }, delay);
  }

  function hideTip() {
    clearTimeout(tipTimer);
    tipTarget = null;
    if (tooltipEl) {
      if (tooltipEl.classList.contains('is-on')) {
        tipWarmUntil = performance.now() + 650;
      }
      tooltipEl.classList.remove('is-on');
    }
  }

  /* =========================================================
     6. 下拉菜单 ([data-dd]) — Fixed Portal 引擎（零遮挡、自动避边）
     ========================================================= */
  let ddPortal = null;
  let openDropdown = null;

  function ensureDdPortal() {
    if (ddPortal) return ddPortal;
    ddPortal = document.createElement('div');
    ddPortal.className = 'dd-portal';
    document.body.appendChild(ddPortal);
    return ddPortal;
  }

  function restorePortaledMenu(dd) {
    if (!dd || !dd._portaledMenu) return;
    const menu = dd._portaledMenu;
    const anchor = dd._portalAnchor;
    menu.classList.remove('is-open', 'is-portaled', 'is-flip-up');
    menu.style.left = '';
    menu.style.top = '';
    menu.style.width = '';
    if (anchor && anchor.parentNode) {
      anchor.parentNode.insertBefore(menu, anchor);
      anchor.remove();
    } else {
      dd.appendChild(menu);
    }
    dd._portaledMenu = null;
    dd._portalAnchor = null;
    menu._ddOwner = null;
  }

  function positionPortaledMenu(dd, menu) {
    const trigger = dd.querySelector('[data-dd-trigger]') || dd;
    const rect = trigger.getBoundingClientRect();
    const isSelect = dd.classList.contains('select');
    const isRight = menu.classList.contains('dd-right');

    if (isSelect) {
      menu.style.width = `${Math.max(rect.width, 180)}px`;
    } else {
      menu.style.width = '';
    }

    // Measure natural size while portaled
    const mRect = menu.getBoundingClientRect();
    const mw = mRect.width || (menu.classList.contains('dd-wide') ? 300 : 220);
    const mh = mRect.height || 180;

    let left = isRight ? rect.right - mw : rect.left;
    left = Math.max(12, Math.min(vw - mw - 12, left));

    const spaceBelow = vh - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    let top = rect.bottom + 8;
    let flipUp = false;

    if (spaceBelow < mh && spaceAbove > spaceBelow) {
      top = Math.max(12, rect.top - mh - 8);
      flipUp = true;
    }

    menu.classList.toggle('is-flip-up', flipUp);
    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;
  }

  function closeAllDropdowns(except = null) {
    document.querySelectorAll('.dd.is-open').forEach((dd) => {
      if (dd === except) return;
      dd.classList.remove('is-open');
      if (dd._portaledMenu) {
        const menu = dd._portaledMenu;
        menu.classList.remove('is-open');
        setTimeout(() => {
          if (!dd.classList.contains('is-open')) restorePortaledMenu(dd);
        }, Math.max(30, dur(220)));
      }
    });
    if (!except) openDropdown = null;
  }

  function toggleDropdown(dd) {
    const opening = !dd.classList.contains('is-open');
    closeAllDropdowns(opening ? dd : null);
    if (opening) {
      const menu = dd._portaledMenu || dd.querySelector('.dd-menu');
      if (!menu) return;
      if (!dd._portaledMenu) {
        const anchor = document.createComment('dd-anchor');
        menu.parentNode.insertBefore(anchor, menu);
        dd._portalAnchor = anchor;
        dd._portaledMenu = menu;
        menu._ddOwner = dd;
        ensureDdPortal().appendChild(menu);
      }
      menu.classList.add('is-portaled');
      Array.from(menu.children).forEach((child, idx) => {
        child.style.setProperty('--di', idx);
      });
      positionPortaledMenu(dd, menu);
      void menu.offsetWidth;
      dd.classList.add('is-open');
      menu.classList.add('is-open');
      openDropdown = dd;
      menu.querySelectorAll('[data-seg]').forEach((seg) => requestAnimationFrame(() => syncSeg(seg)));
    } else {
      closeAllDropdowns();
    }
  }

  /* =========================================================
     7. 点击涟漪 ([data-ripple])
     ========================================================= */
  function spawnRipple(e) {
    if (state.mode === 'off') return;
    const el = e.target.closest ? e.target.closest('[data-ripple]') : null;
    if (!el || el.hasAttribute('disabled')) return;
    const rect = el.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height) * 2.2;
    const span = document.createElement('span');
    span.className = 'ripple';
    span.style.width = size + 'px';
    span.style.height = size + 'px';
    span.style.left = (e.clientX - rect.left - size / 2) + 'px';
    span.style.top = (e.clientY - rect.top - size / 2) + 'px';
    el.appendChild(span);
    const cleanup = () => span.remove();
    span.addEventListener('animationend', cleanup, { once: true });
    setTimeout(cleanup, 1100);
  }

  /* =========================================================
     8. 数字滚动 Odometer (.odo[data-odo])
     ========================================================= */
  function buildOdo(el, str) {
    el.innerHTML = '';
    const chars = String(str).split('');
    let digitIdx = 0;
    chars.forEach((ch) => {
      if (/\d/.test(ch)) {
        const col = document.createElement('span');
        col.className = 'odo-col';
        const strip = document.createElement('span');
        strip.className = 'odo-strip';
        strip.style.setProperty('--oi', digitIdx++);
        for (let d = 0; d <= 9; d++) {
          const s = document.createElement('span');
          s.textContent = d;
          strip.appendChild(s);
        }
        col.appendChild(strip);
        el.appendChild(col);
      } else {
        const sep = document.createElement('span');
        sep.className = 'odo-sep';
        sep.textContent = ch;
        el.appendChild(sep);
      }
    });
    el.dataset.odoShape = chars.map((c) => (/\d/.test(c) ? '#' : c)).join('');
  }

  function setOdo(el, value, instant = false) {
    if (!el) return;
    const str = String(value);
    el.dataset.odo = str;
    const shape = str.split('').map((c) => (/\d/.test(c) ? '#' : c)).join('');
    const needBuild = el.dataset.odoShape !== shape || !el.querySelector('.odo-col');

    if (needBuild) {
      buildOdo(el, str);
    }

    const digits = str.match(/\d/g) || [];
    const strips = el.querySelectorAll('.odo-strip');

    if (instant || state.mode === 'off') {
      strips.forEach((strip, i) => {
        strip.style.transition = 'none';
        strip.style.transform = `translateY(${-Number(digits[i] || 0)}em)`;
      });
      void el.offsetWidth;
      strips.forEach((strip) => { strip.style.transition = ''; });
      return;
    }

    if (needBuild) {
      strips.forEach((strip) => {
        strip.style.transform = 'translateY(0em)';
      });
    }

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        strips.forEach((strip, i) => {
          strip.style.transform = `translateY(${-Number(digits[i] || 0)}em)`;
        });
      });
    });
  }

  function initOdos(scope = document) {
    scope.querySelectorAll('.odo[data-odo]').forEach((el) => {
      if (el.offsetParent === null) return;
      el.dataset.odoShape = ''; // force fresh roll on enter
      setOdo(el, el.dataset.odo, false);
    });
  }

  /* =========================================================
     9. 分段控件 ([data-seg]) & 标签切换 ([data-tabs])
     ========================================================= */
  function syncSeg(seg) {
    if (!seg) return;
    const ink = seg.querySelector('.seg-ink');
    const active = seg.querySelector('button.is-active');
    if (!ink || !active) return;
    const left = active.offsetLeft;
    const width = active.offsetWidth;
    if (width === 0) return;
    ink.style.width = width + 'px';
    ink.style.transform = `translateX(${left}px)`;
  }

  function syncTabs(tabsEl) {
    if (!tabsEl) return;
    const ink = tabsEl.querySelector('.tab-ink');
    const active = tabsEl.querySelector('.tab.is-active');
    if (!ink || !active) return;
    if (active.offsetWidth === 0) return;
    ink.style.width = active.offsetWidth + 'px';
    ink.style.transform = `translateX(${active.offsetLeft}px)`;
  }

  function activateTab(tabsEl, nextIdx) {
    const btns = Array.from(tabsEl.querySelectorAll('.tab'));
    const panels = Array.from(tabsEl.querySelectorAll('.tab-panel'));
    const curIdx = btns.findIndex((b) => b.classList.contains('is-active'));
    if (nextIdx === curIdx || !btns[nextIdx]) return;
    const dir = nextIdx > curIdx ? 1 : -1;

    btns.forEach((b, i) => b.classList.toggle('is-active', i === nextIdx));
    syncTabs(tabsEl);

    panels.forEach((p, i) => {
      p.style.setProperty('--dir', dir);
      p.classList.remove('is-left');
      if (i === curIdx) {
        p.classList.remove('is-active');
        p.classList.add('is-left');
      } else if (i === nextIdx) {
        p.classList.add('is-active');
      } else {
        p.classList.remove('is-active');
      }
    });
  }

  function syncAllIndicators(scope = document) {
    scope.querySelectorAll('[data-seg]').forEach(syncSeg);
    scope.querySelectorAll('[data-tabs]').forEach(syncTabs);
  }

  /* =========================================================
     10. 轮播 ([data-carousel])
     ========================================================= */
  function initCarousel(el) {
    if (!el || el.dataset.carBound === '1') return;
    el.dataset.carBound = '1';

    const track = el.querySelector('.car-track');
    const slides = Array.from(el.querySelectorAll('.car-slide'));
    const dotsHost = el.querySelector('.car-dots');
    const toggleBtn = el.querySelector('[data-car="toggle"]');
    if (!track || slides.length === 0) return;

    let idx = 0;
    let playing = toggleBtn ? toggleBtn.classList.contains('is-playing') : true;
    let timer = null;
    let hoverPaused = false;

    if (dotsHost) {
      dotsHost.innerHTML = '';
      slides.forEach((_, i) => {
        const b = document.createElement('button');
        b.setAttribute('aria-label', `第 ${i + 1} 项`);
        b.innerHTML = '<i></i>';
        b.addEventListener('click', () => go(i));
        dotsHost.appendChild(b);
      });
    }

    function restartTimer() {
      clearInterval(timer);
      if (playing && !hoverPaused && state.mode !== 'off') {
        timer = setInterval(() => go((idx + 1) % slides.length), 4000);
      }
    }

    function render() {
      track.style.transform = `translateX(${-idx * 100}%)`;
      if (dotsHost) {
        Array.from(dotsHost.children).forEach((dot, i) => {
          dot.classList.remove('is-active', 'is-past');
          if (i < idx) dot.classList.add('is-past');
          if (i === idx) {
            // Force animation restart on active progress bar
            void dot.offsetWidth;
            dot.classList.add('is-active');
          }
        });
      }
      el.classList.toggle('is-paused', !playing || hoverPaused);
      if (toggleBtn) toggleBtn.classList.toggle('is-playing', playing);
    }

    function go(next) {
      idx = (next + slides.length) % slides.length;
      render();
      restartTimer();
    }

    el.querySelector('[data-car="prev"]')?.addEventListener('click', () => go(idx - 1));
    el.querySelector('[data-car="next"]')?.addEventListener('click', () => go(idx + 1));
    toggleBtn?.addEventListener('click', () => {
      playing = !playing;
      render();
      restartTimer();
    });

    el.addEventListener('mouseenter', () => {
      hoverPaused = true;
      el.classList.add('is-paused');
      clearInterval(timer);
    });
    el.addEventListener('mouseleave', () => {
      hoverPaused = false;
      el.classList.toggle('is-paused', !playing);
      restartTimer();
    });

    // Pointer drag/swipe
    let dragging = false;
    let startX = 0;
    let deltaX = 0;
    track.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      dragging = true;
      startX = e.clientX;
      deltaX = 0;
      track.classList.add('is-drag');
      track.setPointerCapture(e.pointerId);
    });
    track.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      deltaX = e.clientX - startX;
      const pct = (deltaX / Math.max(1, el.clientWidth)) * 100;
      track.style.transform = `translateX(${-idx * 100 + pct}%)`;
    });
    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      track.classList.remove('is-drag');
      if (Math.abs(deltaX) > 48) {
        go(deltaX < 0 ? idx + 1 : idx - 1);
      } else {
        render();
      }
    };
    track.addEventListener('pointerup', endDrag);
    track.addEventListener('pointercancel', endDrag);

    render();
    restartTimer();
  }

  /* =========================================================
     11. 成功反馈 & 粒子爆发
     ========================================================= */
  function btnSuccess(btn, opts = {}) {
    if (!btn || btn.classList.contains('is-loading') || btn.classList.contains('is-success')) return;
    const { loadingMs = 420, holdMs = 1150, onDone, keepText } = opts;

    if (!btn.querySelector('.btn-check')) {
      const wrap = document.createElement('span');
      wrap.className = 'btn-check';
      wrap.innerHTML = '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
      btn.appendChild(wrap);
    }

    btn.setAttribute('disabled', '');
    btn.classList.add('is-loading');

    setTimeout(() => {
      btn.classList.remove('is-loading');
      btn.classList.add('is-success');
      burstAt(btn, cssVar('--ok', '#12B886'));

      setTimeout(() => {
        btn.classList.remove('is-success');
        btn.removeAttribute('disabled');
        if (keepText) {
          const lbl = btn.querySelector('.btn-label');
          if (lbl) lbl.textContent = keepText;
        }
        if (typeof onDone === 'function') onDone();
      }, Math.max(200, dur(holdMs)));
    }, Math.max(120, dur(loadingMs)));
  }

  function burstAt(targetEl, color) {
    if (state.mode === 'off' || !targetEl) return;
    const rect = targetEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const count = state.mode === 'reduced' ? 6 : 10;
    const palette = [color || cssVar('--accent', '#FF5A1F'), cssVar('--ok', '#12B886'), cssVar('--c-plan', '#F5A524')];

    for (let i = 0; i < count; i++) {
      const p = document.createElement('span');
      p.className = 'burst';
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const dist = 22 + Math.random() * 24;
      p.style.left = cx - 3 + 'px';
      p.style.top = cy - 3 + 'px';
      p.style.background = palette[i % palette.length];
      p.style.setProperty('--bx', `${(Math.cos(angle) * dist).toFixed(1)}px`);
      p.style.setProperty('--by', `${(Math.sin(angle) * dist).toFixed(1)}px`);
      document.body.appendChild(p);
      setTimeout(() => p.remove(), Math.max(200, dur(560)));
    }
  }

  /* =========================================================
     12. 轻提示 Toast (#toasts)
     ========================================================= */
  const toastsHost = document.getElementById('toasts');

  function toast(message, opts = {}) {
    if (!toastsHost) return;
    const { type = 'info', actionLabel = '', onAction = null, duration = 4200 } = opts;
    const icons = { ok: '#i-check', info: '#i-sparkle', err: '#i-alert' };

    // Cap visible stack
    while (toastsHost.children.length >= 4) {
      toastsHost.firstElementChild.remove();
    }

    const item = document.createElement('div');
    item.className = `toast ${type}`;
    item.innerHTML = `
      <span class="toast-ic"><svg class="ic"><use href="${icons[type] || icons.info}"/></svg></span>
      <span class="toast-msg"></span>
      ${actionLabel ? `<button class="toast-act" type="button"></button>` : ''}
      <span class="toast-bar" style="animation-duration:${duration}ms"></span>
    `;
    item.querySelector('.toast-msg').textContent = message;
    if (actionLabel) {
      const actBtn = item.querySelector('.toast-act');
      actBtn.textContent = actionLabel;
      actBtn.addEventListener('click', () => {
        if (typeof onAction === 'function') onAction();
        dismiss();
      });
    }

    let remaining = duration;
    let startAt = performance.now();
    let timer = null;
    let closed = false;

    function dismiss() {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      item.classList.add('is-out');
      setTimeout(() => item.remove(), Math.max(80, dur(320)));
    }

    function schedule(ms) {
      startAt = performance.now();
      timer = setTimeout(dismiss, ms);
    }

    item.addEventListener('mouseenter', () => {
      clearTimeout(timer);
      remaining = Math.max(300, remaining - (performance.now() - startAt));
    });
    item.addEventListener('mouseleave', () => {
      if (!closed) schedule(remaining);
    });

    toastsHost.appendChild(item);
    schedule(remaining);
    return dismiss;
  }

  /* =========================================================
     13. FLIP 布局过渡 & 共享元素转场
     ========================================================= */
  function flip(container, mutateFn, selector = '[data-flip-id]') {
    if (!container) {
      mutateFn();
      return;
    }
    if (state.mode === 'off') {
      mutateFn();
      return;
    }

    const before = new Map();
    container.querySelectorAll(selector).forEach((el) => {
      before.set(el.getAttribute('data-flip-id'), el.getBoundingClientRect());
    });

    mutateFn();

    const ms = Math.max(120, dur(380));
    container.querySelectorAll(selector).forEach((el) => {
      const id = el.getAttribute('data-flip-id');
      const prev = before.get(id);
      const next = el.getBoundingClientRect();
      if (prev) {
        const dx = prev.left - next.left;
        const dy = prev.top - next.top;
        if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
          el.animate(
            [
              { transform: `translate3d(${dx}px, ${dy}px, 0)` },
              { transform: 'translate3d(0, 0, 0)' },
            ],
            { duration: ms, easing: 'cubic-bezier(.22, 1, .36, 1)' }
          );
        }
      } else {
        el.animate(
          [
            { opacity: 0, transform: 'translateY(10px) scale(.97)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: ms, easing: 'cubic-bezier(.22, 1, .36, 1)' }
        );
      }
    });
  }

  /* ---------- 标签增删动效原语（弹性入场 / 退场 + FLIP 邻项平滑让位） ---------- */
  function addTagChip(container, { id, label, hue = 'var(--accent)', beforeEl = null }) {
    if (!container || !label) return null;
    const chipId = id || 'tag-' + Date.now() + '-' + Math.floor(Math.random() * 999);
    let created = null;
    flip(container, () => {
      const span = document.createElement('span');
      span.className = 'tag-chip is-entering';
      span.setAttribute('data-flip-id', chipId);
      span.setAttribute('data-tag-val', label);
      span.style.setProperty('--hue', hue);
      span.innerHTML = `<span>#${String(label).replace(/^#/, '')}</span><button type="button" class="tag-chip-del" data-tag-del aria-label="删除标签">×</button>`;
      if (beforeEl && beforeEl.parentNode === container) container.insertBefore(span, beforeEl);
      else container.appendChild(span);
      created = span;
    }, '[data-flip-id]');
    setTimeout(() => created?.classList.remove('is-entering'), Math.max(80, dur(520)));
    return created;
  }

  function removeTagChip(chipEl, onRemoved) {
    if (!chipEl || chipEl.classList.contains('is-leaving')) return;
    const container = chipEl.parentNode;
    if (!container) return;
    if (state.mode === 'off') {
      chipEl.remove();
      if (typeof onRemoved === 'function') onRemoved();
      return;
    }
    chipEl.classList.add('is-leaving');
    setTimeout(() => {
      flip(container, () => {
        chipEl.remove();
      }, '[data-flip-id]');
      if (typeof onRemoved === 'function') onRemoved();
    }, Math.max(60, dur(190)));
  }

  /* ---------- 鼠标按住拖拽横向滚动 + 滚轮横滑（用于大量目标/横向轨道） ---------- */
  function enableDragScroll(el) {
    if (!el || el.dataset.dragBound === '1') return;
    el.dataset.dragBound = '1';
    el.setAttribute('data-drag-scroll', '');

    let down = false;
    let moved = false;
    let startX = 0;
    let startScroll = 0;

    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      down = true;
      moved = false;
      startX = e.clientX;
      startScroll = el.scrollLeft;
    });

    window.addEventListener('pointermove', (e) => {
      if (!down) return;
      const dx = e.clientX - startX;
      if (!moved && Math.abs(dx) > 5) {
        moved = true;
        el.classList.add('is-dragging');
      }
      if (moved) {
        el.scrollLeft = startScroll - dx;
      }
    });

    window.addEventListener('pointerup', () => {
      if (!down) return;
      down = false;
      if (moved) {
        setTimeout(() => el.classList.remove('is-dragging'), 40);
      }
    });

    el.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && el.scrollWidth > el.clientWidth) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    }, { passive: false });
  }

  function sharedOpen(srcEl, targetEl, layerEl, onAfterOpen) {
    if (!targetEl || !layerEl) return;
    if (cursorEl) cursorEl.classList.remove('is-label');
    const first = srcEl ? srcEl.getBoundingClientRect() : null;
    layerEl.hidden = false;
    if (srcEl) srcEl.classList.add('is-hidden-src');

    if (!first || state.mode === 'off') {
      layerEl.classList.add('is-open');
      if (typeof onAfterOpen === 'function') onAfterOpen();
      return;
    }

    targetEl.classList.add('is-morphing');
    targetEl.style.transition = 'none';
    targetEl.style.transform = 'none';

    const last = targetEl.getBoundingClientRect();
    const dx = first.left - last.left;
    const dy = first.top - last.top;
    const sx = first.width / Math.max(1, last.width);
    const sy = first.height / Math.max(1, last.height);

    targetEl.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})`;
    void targetEl.offsetWidth;

    const ms = Math.max(160, dur(480));
    layerEl.classList.add('is-open');
    targetEl.style.transition = `transform ${ms}ms cubic-bezier(.22, 1, .36, 1)`;
    targetEl.style.transform = 'none';

    setTimeout(() => {
      targetEl.classList.remove('is-morphing');
      targetEl.style.transition = '';
      if (typeof onAfterOpen === 'function') onAfterOpen();
    }, Math.round(ms * 0.55));
  }

  function sharedClose(srcEl, targetEl, layerEl, onDone) {
    if (!targetEl || !layerEl || layerEl.hidden) return;
    const dest = srcEl ? srcEl.getBoundingClientRect() : null;
    layerEl.classList.remove('is-open');

    if (!dest || dest.width === 0 || state.mode === 'off') {
      layerEl.hidden = true;
      if (srcEl) srcEl.classList.remove('is-hidden-src');
      if (typeof onDone === 'function') onDone();
      return;
    }

    targetEl.classList.add('is-morphing');
    const cur = targetEl.getBoundingClientRect();
    const dx = dest.left - cur.left;
    const dy = dest.top - cur.top;
    const sx = dest.width / Math.max(1, cur.width);
    const sy = dest.height / Math.max(1, cur.height);

    const ms = Math.max(140, dur(360));
    targetEl.style.transition = `transform ${ms}ms cubic-bezier(.55, 0, .75, .2), opacity ${ms}ms ease`;
    targetEl.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})`;
    targetEl.style.opacity = '0.6';

    setTimeout(() => {
      layerEl.hidden = true;
      targetEl.classList.remove('is-morphing');
      targetEl.style.transition = '';
      targetEl.style.transform = '';
      targetEl.style.opacity = '';
      if (srcEl) srcEl.classList.remove('is-hidden-src');
      if (typeof onDone === 'function') onDone();
    }, ms);
  }

  /* =========================================================
     14. 抽屉 (#drawer) & 弹窗 (#modal) & 表单错误反馈
     ========================================================= */
  const drawerLayer = document.getElementById('drawer');
  const modalLayer = document.getElementById('modal');
  const qcLayer = document.getElementById('qc-layer');
  let modalResolver = null;

  function openQuickCapture(focusSelector = '#qc-title') {
    if (!qcLayer) return;
    closeAllDropdowns();
    qcLayer.hidden = false;
    requestAnimationFrame(() => {
      qcLayer.classList.add('is-open');
      syncAllIndicators(qcLayer);
      const input = qcLayer.querySelector(focusSelector);
      if (input) setTimeout(() => input.focus(), Math.max(30, dur(140)));
    });
  }

  function closeQuickCapture() {
    if (!qcLayer || qcLayer.hidden) return;
    qcLayer.classList.remove('is-open');
    setTimeout(() => {
      if (!qcLayer.classList.contains('is-open')) {
        qcLayer.hidden = true;
      }
    }, Math.max(50, dur(260)));
  }

  function openCopilot() {
    const panel = document.getElementById('copilot-panel');
    if (!panel) return;
    panel.hidden = false;
    requestAnimationFrame(() => {
      panel.classList.add('is-open');
      panel.querySelector('#cp-input')?.focus();
    });
  }

  function closeCopilot() {
    const panel = document.getElementById('copilot-panel');
    if (!panel || panel.hidden) return;
    panel.classList.remove('is-open');
    setTimeout(() => {
      if (!panel.classList.contains('is-open')) panel.hidden = true;
    }, Math.max(50, dur(340)));
  }

  function toggleCopilot() {
    const panel = document.getElementById('copilot-panel');
    if (!panel) return;
    if (panel.hidden || !panel.classList.contains('is-open')) openCopilot();
    else closeCopilot();
  }

  function openDrawer() {
    if (!drawerLayer) return;
    drawerLayer.hidden = false;
    drawerLayer.querySelectorAll('.drawer-body > *').forEach((child, i) => {
      child.style.setProperty('--ri', i);
    });
    requestAnimationFrame(() => {
      drawerLayer.classList.add('is-open');
      syncAllIndicators(drawerLayer);
      // 抽屉现为动效演示面板，无输入框；仅在存在首个可聚焦控件时聚焦
      const first = drawerLayer.querySelector('.drawer-body input, .drawer-body textarea, .drawer-body button');
      if (first) setTimeout(() => first.focus({ preventScroll: true }), Math.max(40, dur(220)));
    });
  }

  function closeDrawer() {
    if (!drawerLayer || drawerLayer.hidden) return;
    drawerLayer.classList.remove('is-open');
    setTimeout(() => {
      if (!drawerLayer.classList.contains('is-open')) {
        drawerLayer.hidden = true;
      }
    }, Math.max(60, dur(360)));
  }

  function confirmModal(opts = {}) {
    if (!modalLayer) return Promise.resolve(false);
    const {
      title = '确认操作',
      body = '请确认是否继续此操作？',
      okText = '确认',
      danger = false,
      origin = state.lastClick,
    } = opts;

    const box = modalLayer.querySelector('.modal');
    const titleEl = modalLayer.querySelector('#modal-title');
    const bodyEl = modalLayer.querySelector('#modal-body');
    const okBtn = modalLayer.querySelector('#modal-ok');

    if (titleEl) titleEl.textContent = title;
    if (bodyEl) bodyEl.textContent = body;
    if (okBtn) {
      const lbl = okBtn.querySelector('.btn-label');
      if (lbl) lbl.textContent = okText;
    }
    if (box) {
      box.classList.toggle('is-danger', danger);
      const ic = box.querySelector('.modal-ic use');
      if (ic) ic.setAttribute('href', danger ? '#i-alert' : '#i-sparkle');
    }

    modalLayer.hidden = false;
    if (box && origin) {
      const rect = box.getBoundingClientRect();
      const ox = origin.x - rect.left;
      const oy = origin.y - rect.top;
      box.style.transformOrigin = `${ox}px ${oy}px`;
    }

    requestAnimationFrame(() => modalLayer.classList.add('is-open'));

    return new Promise((resolve) => {
      modalResolver = resolve;
    });
  }

  function closeModal(result = false) {
    if (!modalLayer || modalLayer.hidden) return;
    modalLayer.classList.remove('is-open');
    const resolve = modalResolver;
    modalResolver = null;
    setTimeout(() => {
      if (!modalLayer.classList.contains('is-open')) {
        modalLayer.hidden = true;
      }
      if (resolve) resolve(result);
    }, Math.max(50, dur(260)));
  }

  function fieldError(fieldEl, message) {
    if (!fieldEl) return;
    if (message) {
      const errEl = fieldEl.querySelector('.field-err');
      if (errEl) errEl.textContent = message;
    }
    fieldEl.classList.add('is-error');
    fieldEl.classList.remove('is-shake');
    void fieldEl.offsetWidth;
    fieldEl.classList.add('is-shake');
    setTimeout(() => fieldEl.classList.remove('is-shake'), Math.max(120, dur(460)));
    const input = fieldEl.querySelector('input, textarea');
    if (input) input.focus();
  }

  function clearFieldError(fieldEl) {
    if (fieldEl) fieldEl.classList.remove('is-error', 'is-shake');
  }

  /* =========================================================
     15. 全局事件绑定
     ========================================================= */
  function bindEvents() {
    window.addEventListener('resize', () => {
      resizeCanvases();
      syncAllIndicators();
      if (openDropdown && openDropdown._portaledMenu) {
        positionPortaledMenu(openDropdown, openDropdown._portaledMenu);
      }
    });

    window.addEventListener('pointermove', (e) => {
      state.mx = e.clientX;
      state.my = e.clientY;
      state.hasPointer = true;
      if (cursorEl) cursorEl.classList.remove('is-hidden');

      if (state.trail && state.mode !== 'off' && finePointer.matches) {
        const last = trailPts[trailPts.length - 1];
        if (!last || Math.hypot(e.clientX - last.x, e.clientY - last.y) > 2.5) {
          trailPts.push({ x: e.clientX, y: e.clientY, t: performance.now() });
          if (trailPts.length > 26) trailPts.shift();
        }
      }

      updateCursorTarget(e.target);
      updateFollowMouse(e.clientX, e.clientY);
      handleMagneticMove(e);
      handleTiltMove(e);
      handleSpotlightMove(e);
    }, { passive: true });

    document.addEventListener('mouseleave', () => {
      if (cursorEl) cursorEl.classList.add('is-hidden');
      resetMagnetic(activeMagnetic);
      activeMagnetic = null;
      resetTilt(activeTilt);
      activeTilt = null;
      hideTip();
    });

    document.addEventListener('pointerdown', (e) => {
      state.lastClick = { x: e.clientX, y: e.clientY };
      if (cursorEl) cursorEl.classList.add('is-down');
      spawnRipple(e);
    });

    document.addEventListener('pointerup', () => {
      if (cursorEl) cursorEl.classList.remove('is-down');
    });

    // Tooltips
    document.addEventListener('mouseover', (e) => {
      const el = e.target.closest ? e.target.closest('[data-tip]') : null;
      if (el && el !== tipTarget) {
        tipTarget = el;
        showTip(el);
      } else if (!el && tipTarget) {
        hideTip();
      }
    });
    document.addEventListener('scroll', (e) => {
      hideTip();
      if (openDropdown && (!e.target || !e.target.closest || !e.target.closest('.dd-menu'))) {
        closeAllDropdowns();
      }
    }, true);

    // Delegated clicks: dropdowns, segmented controls, tabs, accordions, morph icons, drawer, modal
    document.addEventListener('click', (e) => {
      const target = e.target;

      // Dropdown trigger
      const ddTrigger = target.closest('[data-dd-trigger]');
      if (ddTrigger) {
        const dd = ddTrigger.closest('[data-dd]');
        if (dd) {
          e.stopPropagation();
          toggleDropdown(dd);
          return;
        }
      }

      // Select option inside dropdown (supports portaled menu!)
      const ddOpt = target.closest('[data-dd-option]');
      if (ddOpt) {
        const menu = ddOpt.closest('.dd-menu');
        const dd = ddOpt.closest('[data-dd]') || menu?._ddOwner;
        if (dd && menu) {
          const valSpan = dd.querySelector('[data-dd-value]');
          if (valSpan) valSpan.textContent = ddOpt.textContent.trim();
          menu.querySelectorAll('.dd-item').forEach((item) => {
            item.classList.remove('is-active');
            const chk = item.querySelector('.dd-check');
            if (chk) chk.remove();
          });
          ddOpt.classList.add('is-active');
          ddOpt.insertAdjacentHTML('beforeend', '<svg class="ic dd-check"><use href="#i-check"/></svg>');
          closeAllDropdowns();
          return;
        }
      }

      // Non-select menu items in lab / workspace / research dropdown (supports portaled menu!)
      const ddItem = target.closest('.dd-item');
      if (ddItem) {
        const menu = ddItem.closest('.dd-menu');
        const dd = ddItem.closest('[data-dd]') || menu?._ddOwner;
        if (dd && menu && !dd.classList.contains('select')) {
          const siblings = menu.querySelectorAll('.dd-item');
          const hasCheckable = Array.from(siblings).some((i) => i.querySelector('.dd-check') || i.classList.contains('is-active'));
          if (hasCheckable && !ddItem.textContent.includes('新建')) {
            siblings.forEach((item) => {
              item.classList.remove('is-active');
              const chk = item.querySelector('.dd-check');
              if (chk) chk.remove();
            });
            ddItem.classList.add('is-active');
            ddItem.insertAdjacentHTML('beforeend', '<svg class="ic dd-check"><use href="#i-check"/></svg>');
          }
          closeAllDropdowns();
          dd.dispatchEvent(new CustomEvent('dd:select', { bubbles: true, detail: { item: ddItem, text: ddItem.textContent.trim() } }));
          return;
        }
      }

      // Notification link inside portaled menu
      if (target.closest('.dd-menu .note-item')) {
        closeAllDropdowns();
      }

      // Click outside dropdown (and outside portaled menu)
      if (!target.closest('[data-dd]') && !target.closest('.dd-menu')) {
        closeAllDropdowns();
      }

      // Segmented control
      const segBtn = target.closest('[data-seg] button');
      if (segBtn) {
        const seg = segBtn.closest('[data-seg]');
        if (!segBtn.classList.contains('is-active')) {
          seg.querySelectorAll('button').forEach((b) => b.classList.remove('is-active'));
          segBtn.classList.add('is-active');
          syncSeg(seg);
          const name = seg.dataset.seg;
          const val = segBtn.dataset.val;
          if (name === 'motion') {
            state.mode = val;
            applyMotionSettings();
            toast(`动效强度已切换为「${segBtn.textContent.trim()}」`, { type: 'info', duration: 2200 });
          } else {
            seg.dispatchEvent(new CustomEvent('seg:change', { bubbles: true, detail: { name, value: val } }));
          }
        }
        return;
      }

      // Tabs
      const tabBtn = target.closest('[data-tabs] .tab');
      if (tabBtn) {
        const tabs = tabBtn.closest('[data-tabs]');
        const btns = Array.from(tabs.querySelectorAll('.tab'));
        activateTab(tabs, btns.indexOf(tabBtn));
        return;
      }

      // Accordion
      const accTrigger = target.closest('[data-acc-trigger]');
      if (accTrigger) {
        const acc = accTrigger.closest('[data-acc]');
        if (acc) acc.classList.toggle('is-open');
        return;
      }

      // Icon morph
      const morphBtn = target.closest('[data-morph]');
      if (morphBtn) {
        if (morphBtn.classList.contains('morph-play')) {
          morphBtn.classList.toggle('is-playing');
        } else {
          morphBtn.classList.toggle('is-on');
        }
        return;
      }

      // Quick Capture close
      if (target.closest('[data-close-qc]')) {
        closeQuickCapture();
        return;
      }

      // Drawer close
      if (target.closest('[data-close-drawer]')) {
        closeDrawer();
        return;
      }

      // Modal close / confirm
      if (target.closest('[data-close-modal]')) {
        closeModal(false);
        return;
      }
      if (target.closest('#modal-ok')) {
        closeModal(true);
        return;
      }
    });

    // Motion toggle switches
    document.addEventListener('change', (e) => {
      const sw = e.target.closest ? e.target.closest('[data-setting]') : null;
      if (sw) {
        const key = sw.dataset.setting;
        if (key in state) {
          state[key] = sw.checked;
          applyMotionSettings();
        }
      }
    });

    // Clear field errors on input
    document.addEventListener('input', (e) => {
      const field = e.target.closest ? e.target.closest('.field.is-error') : null;
      if (field) clearFieldError(field);
    });

    // Escape closes layers
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeAllDropdowns();
        closeQuickCapture();
        closeCopilot();
        closeDrawer();
        closeModal(false);
      }
    });

    reducedPref.addEventListener('change', (ev) => {
      state.mode = ev.matches ? 'off' : 'full';
      applyMotionSettings();
    });
  }

  /* =========================================================
     图标微动效（Icon Lab）
     - 悬停绘制 / 点击重播 / 循环呼吸 / 状态切换
     - 统一走 --d-* 与 --m 三档强度，off 档保持静态完整
     ========================================================= */
  function replayIconCell(cell) {
    if (!cell) return;
    cell.classList.remove('is-replay');
    void cell.offsetWidth;
    cell.classList.add('is-replay');
    const total = Math.max(120, dur(900));
    clearTimeout(cell._ilTimer);
    cell._ilTimer = setTimeout(() => cell.classList.remove('is-replay'), total);
  }

  function bindIconLab() {
    const row = document.getElementById('icon-lab-row');
    if (!row || row.dataset.ilBound === '1') return;
    row.dataset.ilBound = '1';
    row.addEventListener('click', (e) => {
      const cell = e.target.closest('.icon-cell');
      if (!cell) return;
      if (cell.classList.contains('is-toggle')) {
        cell.classList.toggle('is-on');
        return;
      }
      replayIconCell(cell);
    });
    // 键盘可达：聚焦即重播一次
    row.addEventListener('focusin', (e) => {
      const cell = e.target.closest('.icon-cell');
      if (cell && !cell.classList.contains('is-toggle') && !cell.classList.contains('is-loop')) replayIconCell(cell);
    });
  }

  /* =========================================================
     初始化 & 导出 API
     ========================================================= */
  function init() {
    refreshThemeCache();
    resizeCanvases();
    applyMotionSettings();
    bindEvents();
    document.querySelectorAll('[data-carousel]').forEach(initCarousel);
    bindIconLab();
    requestAnimationFrame(() => {
      syncAllIndicators();
      initOdos();
    });
    requestAnimationFrame(tick);
  }

  window.LoopMotion = {
    state,
    dur,
    mult,
    refreshThemeCache,
    applyMotionSettings,
    setOdo,
    initOdos,
    syncSeg,
    syncTabs,
    activateTab,
    syncAllIndicators,
    initCarousel,
    btnSuccess,
    burstAt,
    toast,
    flip,
    addTagChip,
    removeTagChip,
    enableDragScroll,
    sharedOpen,
    sharedClose,
    openDrawer,
    closeDrawer,
    openQuickCapture,
    closeQuickCapture,
    openCopilot,
    closeCopilot,
    toggleCopilot,
    confirmModal,
    closeModal,
    fieldError,
    clearFieldError,
    closeAllDropdowns,
    replayIconCell,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
