// ==================== 3D IMMERSIVE PHOTO SHOWCASE ====================
// Powered by local Three.js (ESM), inspired by React Three Fiber Examples:
// 1) ring   - Curved 3D Mirror Ring / Spiral Arc
// 2) museum - Minimalist Dark Mirror Museum Gallery (Camera Fly-To)
// 3) tiles  - Horizontal Parallax Filmstrip with Velocity Bend & Expand

import * as THREE from '/assets/three.module.js';

const CARD_VERTEX_SHADER = /* glsl */ `
  uniform float uBend;
  uniform float uVelocity;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 pos = position;
    // Subtle horizontal cylindrical curvature + velocity wave
    float nx = (uv.x - 0.5) * 2.0;
    pos.z += (1.0 - nx * nx) * uBend;
    pos.y += sin(uv.x * 3.14159265) * uVelocity * 0.12;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const CARD_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uLoaded;
  uniform float uHover;
  uniform float uFocus;
  uniform float uOpacity;
  uniform float uReflect;
  uniform float uTime;
  uniform float uRadius;
  uniform vec2 uSize;
  varying vec2 vUv;

  float roundedBoxSDF(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
  }

  void main() {
    vec2 aspect = uSize / max(uSize.x, uSize.y);
    vec2 p = (vUv - 0.5) * aspect;
    float d = roundedBoxSDF(p, aspect * 0.5, uRadius);
    float edgeMask = 1.0 - smoothstep(-0.004, 0.004, d);
    if (edgeMask <= 0.001) discard;

    // Subtle shimmer placeholder before texture arrives
    float shimmer = 0.06 + 0.025 * sin(uTime * 2.4 + vUv.x * 5.0 + vUv.y * 3.0);
    vec3 placeholder = vec3(0.09, 0.085, 0.10) + shimmer;

    vec2 sampleUv = uReflect > 0.5 ? vec2(vUv.x, 1.0 - vUv.y) : vUv;
    vec4 tex = texture2D(uMap, sampleUv);

    // Gentle subtle zoom on hover
    vec2 centeredUv = (sampleUv - 0.5) / (1.0 + uHover * 0.035) + 0.5;
    vec4 zoomedTex = texture2D(uMap, centeredUv);
    vec3 imgColor = mix(tex.rgb, zoomedTex.rgb, uHover);

    vec3 col = mix(placeholder, imgColor, uLoaded);

    // Subtle museum spotlight & focus lift
    float dim = mix(0.84, 1.05, max(uFocus, uHover * 0.7));
    col *= dim;

    // Thin warm gold/ivory rim highlight on hover or focus
    float border = smoothstep(-0.012, -0.002, d) * edgeMask;
    vec3 rimCol = mix(vec3(0.75, 0.68, 0.58), vec3(0.98, 0.80, 0.48), uFocus);
    col = mix(col, rimCol, border * (0.14 + 0.45 * max(uHover, uFocus)));

    float alpha = edgeMask * uOpacity;
    if (uReflect > 0.5) {
      // Reflection fades smoothly downward into dark obsidian floor
      float fade = pow(clamp(vUv.y, 0.0, 1.0), 2.2) * 0.34;
      col *= 0.65;
      alpha *= fade;
    }
    gl_FragColor = vec4(col, alpha);
  }
`;

function createBlankTexture() {
  const data = new Uint8Array([22, 20, 26, 255]);
  const tex = new THREE.DataTexture(data, 1, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createDustTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255, 240, 210, 0.95)');
  g.addColorStop(0.35, 'rgba(245, 198, 130, 0.4)');
  g.addColorStop(1, 'rgba(245, 198, 130, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function createFloorTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#09080b';
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = 'rgba(255, 232, 198, 0.045)';
  ctx.lineWidth = 1;
  const step = 64;
  for (let i = 0; i <= 512; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(18, 18);
  tex.needsUpdate = true;
  return tex;
}

function escapeHtmlSafe(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

class PhotoShowcase3D {
  constructor() {
    this.root = null;
    this.canvasWrap = null;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.rafId = null;
    this.clock = null;

    this.allPhotos = [];
    this.albums = [];
    this.currentAlbum = 'ALL';
    this.photos = [];
    this.cards = [];
    this.blankTex = null;
    this.floorMesh = null;
    this.particles = null;
    this.cardGroup = null;

    // Mode & navigation state
    this.mode = 'ring'; // 'ring' | 'museum' | 'tiles'
    this.scrollPos = 0;
    this.scrollTarget = 0;
    this.scrollVelocity = 0;
    this.focusedIndex = 0;
    this.isZoomedFocus = false;

    // Autoplay: 'step' (dwell 4s) | 'cruise' (smooth continuous) | 'paused'
    this.autoPlayMode = 'step';
    this.dwellSeconds = 4.0;
    this.dwellElapsed = 0;

    // Pointer / drag / raycast
    this.pointer = new THREE.Vector2(0, 0);
    this.pointerNDC = new THREE.Vector2(-99, -99);
    this.raycaster = new THREE.Raycaster();
    this.hoveredIdx = -1;
    this.isDragging = false;
    this.dragMoved = false;
    this.dragStartX = 0;
    this.dragStartY = 0;
    this.dragStartScroll = 0;
    this.camTargetPos = new THREE.Vector3(0, 0.2, 8.2);
    this.camLookAt = new THREE.Vector3(0, 0, 0);
    this.camCurrentLookAt = new THREE.Vector3(0, 0, 0);

    // Texture queue (preview-only for silky 60fps 3D animations)
    this.texQueue = [];
    this.texActive = 0;
    this.MAX_TEX_CONCURRENCY = 3;
    this.sessionToken = 0;
    this.hdRequestToken = 0;
    this.hdLoader = null;

    // HUD idle auto-hide
    this.idleTimer = null;
    this.hudHovered = false;

    // Bound listeners
    this._onResize = this.onResize.bind(this);
    this._onWheel = this.onWheel.bind(this);
    this._onKeyDown = this.onKeyDown.bind(this);
    this._onPointerDown = this.onPointerDown.bind(this);
    this._onPointerMove = this.onPointerMove.bind(this);
    this._onPointerUp = this.onPointerUp.bind(this);
    this._onMouseMoveHud = this.pokeHud.bind(this);
  }

  open({ photos = [], albums = [], initialAlbum = 'ALL', startRelPath = '', initialMode = 'ring', autoPlay = 'step' } = {}) {
    this.close();
    this.allPhotos = Array.isArray(photos) ? photos : [];
    this.albums = Array.isArray(albums) ? albums : [];
    this.currentAlbum = initialAlbum || 'ALL';
    this.mode = initialMode || 'ring';
    this.autoPlayMode = autoPlay || 'step';
    this.dwellElapsed = 0;
    this.sessionToken++;

    this.photos = this.filterPhotosByAlbum(this.currentAlbum);
    if (!this.photos.length && this.allPhotos.length) {
      this.currentAlbum = 'ALL';
      this.photos = [...this.allPhotos];
    }
    if (!this.photos.length) {
      if (typeof window.showToast === 'function') window.showToast('当前相册暂无照片可展示');
      return;
    }

    let startIdx = 0;
    if (startRelPath) {
      const found = this.photos.findIndex((p) => p.relPath === startRelPath);
      if (found >= 0) {
        startIdx = found;
        this.isZoomedFocus = true;
      }
    } else {
      this.isZoomedFocus = false;
    }
    this.focusedIndex = startIdx;
    this.scrollPos = startIdx;
    this.scrollTarget = startIdx;
    this.scrollVelocity = 0;

    this.buildDom();
    this.initThree();
    this.rebuildCards();
    this.syncHdOverlay();
    this.updateHud();
    this.bindEvents();
    this.pokeHud();

    this.clock = new THREE.Clock();
    this.animate();
  }

  filterPhotosByAlbum(album) {
    if (!album || album === 'ALL') return [...this.allPhotos];
    if (album === '__UNCAT__') return this.allPhotos.filter((p) => !p.album);
    return this.allPhotos.filter((p) => p.album === album);
  }

  buildDom() {
    const existing = document.getElementById('pb-3d-showcase');
    if (existing) existing.remove();

    const uncatCount = this.allPhotos.filter((p) => !p.album).length;
    const albumOptions = [
      `<option value="ALL" ${this.currentAlbum === 'ALL' ? 'selected' : ''}>全部照片 (${this.allPhotos.length})</option>`,
      ...(uncatCount ? [`<option value="__UNCAT__" ${this.currentAlbum === '__UNCAT__' ? 'selected' : ''}>未分类 (${uncatCount})</option>`] : []),
      ...this.albums.map((al) => {
        const cnt = this.allPhotos.filter((p) => p.album === al).length;
        return `<option value="${escapeHtmlSafe(al)}" ${this.currentAlbum === al ? 'selected' : ''}>📂 ${escapeHtmlSafe(al)} (${cnt})</option>`;
      })
    ].join('');

    const el = document.createElement('div');
    el.id = 'pb-3d-showcase';
    el.className = 'pb3d-overlay';
    el.innerHTML = `
      <div class="pb3d-canvas-wrap" id="pb3d-canvas-wrap"></div>
      <div class="pb3d-vignette"></div>

      <div class="pb3d-hd-stage" id="pb3d-hd-stage">
        <div class="pb3d-hd-frame" id="pb3d-hd-frame">
          <img class="pb3d-hd-img" id="pb3d-hd-img" alt="" />
        </div>
      </div>

      <div class="pb3d-hud pb3d-top" id="pb3d-top-hud">
        <div class="pb3d-top-left">
          <span class="pb3d-brand">✦ 3D 沉浸画廊</span>
          <select class="pb3d-select" id="pb3d-album-select" title="切换相册">${albumOptions}</select>
          <span class="pb3d-counter" id="pb3d-counter">1 / ${this.photos.length}</span>
          <span class="pb3d-quality" id="pb3d-quality-badge">加载中…</span>
        </div>

        <div class="pb3d-mode-pills" id="pb3d-mode-pills">
          <button class="pb3d-pill ${this.mode === 'ring' ? 'active' : ''}" data-mode="ring">🌀 镜面弧形环廊</button>
          <button class="pb3d-pill ${this.mode === 'museum' ? 'active' : ''}" data-mode="museum">🏛️ 极简美术馆</button>
          <button class="pb3d-pill ${this.mode === 'tiles' ? 'active' : ''}" data-mode="tiles">🎞️ 视差胶片长廊</button>
        </div>

        <div class="pb3d-top-right">
          <button class="pb3d-icon-btn" id="pb3d-btn-orig" title="新窗口查看原图">↗ 原图</button>
          <button class="pb3d-icon-btn" id="pb3d-btn-fs" title="全屏切换 (F)">⛶ 全屏</button>
          <button class="pb3d-icon-btn pb3d-close" id="pb3d-btn-close" title="退出 (Esc)">✕ 退出</button>
        </div>
      </div>

      <div class="pb3d-hud pb3d-bottom" id="pb3d-bottom-hud">
        <div class="pb3d-caption-block">
          <div class="pb3d-title-row">
            <span class="pb3d-title" id="pb3d-title"></span>
            <span class="pb3d-album-badge" id="pb3d-album-badge"></span>
          </div>
          <div class="pb3d-meta" id="pb3d-meta"></div>
        </div>

        <div class="pb3d-controls-row">
          <div class="pb3d-controls">
            <button class="pb3d-ctrl-btn" id="pb3d-prev" title="上一张 (←)">‹</button>
            <button class="pb3d-play-btn" id="pb3d-play-toggle" title="切换播放模式 (空格)">▶ 停留播放 4s</button>
            <button class="pb3d-ctrl-btn" id="pb3d-next" title="下一张 (→)">›</button>
            <button class="pb3d-focus-btn" id="pb3d-focus-toggle" title="聚焦/纵览切换">🔍 聚焦</button>
          </div>
          <div class="pb3d-scrubber-wrap">
            <input type="range" class="pb3d-scrubber" id="pb3d-scrubber" min="0" max="${Math.max(0, this.photos.length - 1)}" value="${this.focusedIndex}" step="1" />
            <div class="pb3d-dwell-track"><div class="pb3d-dwell-bar" id="pb3d-dwell-bar"></div></div>
          </div>
          <div class="pb3d-hints">滚轮浏览 · 拖拽环视 · 点击聚焦 · 空格播放 · 1/2/3 换景</div>
        </div>
      </div>
    `;
    document.body.appendChild(el);
    this.root = el;
    this.canvasWrap = el.querySelector('#pb3d-canvas-wrap');

    // Bind HUD controls
    el.querySelector('#pb3d-btn-close').addEventListener('click', () => this.close());
    el.querySelector('#pb3d-btn-fs').addEventListener('click', () => this.toggleFullscreen());
    el.querySelector('#pb3d-btn-orig').addEventListener('click', () => {
      const p = this.photos[this.focusedIndex];
      if (p) window.open(`/api/personal/media?path=${encodeURIComponent(p.relPath)}`, '_blank', 'noopener,noreferrer');
    });
    el.querySelector('#pb3d-album-select').addEventListener('change', (e) => {
      this.switchAlbum(e.target.value);
    });
    el.querySelectorAll('#pb3d-mode-pills .pb3d-pill').forEach((btn) => {
      btn.addEventListener('click', () => this.setMode(btn.dataset.mode));
    });
    el.querySelector('#pb3d-prev').addEventListener('click', () => this.stepPhoto(-1, true));
    el.querySelector('#pb3d-next').addEventListener('click', () => this.stepPhoto(1, true));
    el.querySelector('#pb3d-play-toggle').addEventListener('click', () => this.cycleAutoPlay());
    el.querySelector('#pb3d-focus-toggle').addEventListener('click', () => {
      this.setZoomedFocus(!this.isZoomedFocus);
    });
    el.querySelector('#pb3d-hd-stage').addEventListener('click', () => {
      this.setZoomedFocus(false);
    });
    el.querySelector('#pb3d-hd-stage').addEventListener('wheel', (e) => {
      this.onWheel(e);
    }, { passive: false });
    el.querySelector('#pb3d-scrubber').addEventListener('input', (e) => {
      const idx = Number(e.target.value);
      this.goToIndex(idx, false);
    });

    el.querySelectorAll('.pb3d-hud').forEach((hud) => {
      hud.addEventListener('mouseenter', () => {
        this.hudHovered = true;
        this.root?.classList.remove('hud-idle');
      });
      hud.addEventListener('mouseleave', () => {
        this.hudHovered = false;
        this.pokeHud();
      });
    });
  }

  initThree() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.canvasWrap.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x09080b);
    this.scene.fog = new THREE.FogExp2(0x09080b, 0.042);

    this.camera = new THREE.PerspectiveCamera(46, w / h, 0.1, 120);
    this.camera.position.set(0, 0.35, 8.2);

    // Subtle dark reflective architectural floor
    const floorGeo = new THREE.PlaneGeometry(140, 140);
    const floorMat = new THREE.MeshBasicMaterial({
      map: createFloorTexture(),
      transparent: true,
      opacity: 0.72
    });
    this.floorMesh = new THREE.Mesh(floorGeo, floorMat);
    this.floorMesh.rotation.x = -Math.PI / 2;
    this.floorMesh.position.y = -2.25;
    this.scene.add(this.floorMesh);

    // Floating warm museum dust motes
    const dustCount = 220;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (Math.random() - 0.5) * 34;
      dustPos[i * 3 + 1] = (Math.random() - 0.35) * 14;
      dustPos[i * 3 + 2] = (Math.random() - 0.5) * 34;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustMat = new THREE.PointsMaterial({
      size: 0.14,
      map: createDustTexture(),
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    this.particles = new THREE.Points(dustGeo, dustMat);
    this.scene.add(this.particles);

    this.cardGroup = new THREE.Group();
    this.scene.add(this.cardGroup);

    this.blankTex = createBlankTexture();
  }

  rebuildCards() {
    this.disposeCards();
    this.cards = [];
    this.texQueue = [];

    const geo = new THREE.PlaneGeometry(1, 1, 20, 12);

    this.photos.forEach((photo, idx) => {
      const mat = new THREE.ShaderMaterial({
        vertexShader: CARD_VERTEX_SHADER,
        fragmentShader: CARD_FRAGMENT_SHADER,
        uniforms: {
          uMap: { value: this.blankTex },
          uLoaded: { value: 0 },
          uHover: { value: 0 },
          uFocus: { value: 0 },
          uOpacity: { value: 1 },
          uReflect: { value: 0 },
          uTime: { value: 0 },
          uBend: { value: 0 },
          uVelocity: { value: 0 },
          uRadius: { value: 0.032 },
          uSize: { value: new THREE.Vector2(1.4, 1.0) }
        },
        transparent: true,
        side: THREE.DoubleSide
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.userData = { index: idx };

      // Mirror reflection mesh below card
      const refMat = new THREE.ShaderMaterial({
        vertexShader: CARD_VERTEX_SHADER,
        fragmentShader: CARD_FRAGMENT_SHADER,
        uniforms: {
          uMap: { value: this.blankTex },
          uLoaded: { value: 0 },
          uHover: { value: 0 },
          uFocus: { value: 0 },
          uOpacity: { value: 1 },
          uReflect: { value: 1 },
          uTime: { value: 0 },
          uBend: { value: 0 },
          uVelocity: { value: 0 },
          uRadius: { value: 0.032 },
          uSize: { value: new THREE.Vector2(1.4, 1.0) }
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      const refMesh = new THREE.Mesh(geo, refMat);

      const holder = new THREE.Group();
      holder.add(mesh);
      holder.add(refMesh);
      this.cardGroup.add(holder);

      this.cards.push({
        index: idx,
        photo,
        holder,
        mesh,
        mat,
        refMesh,
        refMat,
        aspect: 1.45, // updated upon texture load
        loadedTier: 0, // 0=none, 1=preview(960px), 2=original full-res
        loadingTier: 0, // currently in-flight tier
        loadedAlpha: 0,
        hoverVal: 0,
        focusVal: 0
      });
    });

    this.scheduleNearbyTextures();
  }

  disposeCards() {
    if (!this.cards.length) return;
    const sharedGeo = this.cards[0]?.mesh?.geometry;
    for (const c of this.cards) {
      this.releaseCardTexture(c);
      c.mat.dispose();
      c.refMat.dispose();
      this.cardGroup?.remove(c.holder);
    }
    if (sharedGeo) sharedGeo.dispose();
    this.cards = [];
  }

  releaseCardTexture(card) {
    if (!card) return;
    const curTex = card.mat.uniforms.uMap.value;
    card.mat.uniforms.uMap.value = this.blankTex;
    card.refMat.uniforms.uMap.value = this.blankTex;
    if (curTex && curTex !== this.blankTex) {
      curTex.dispose();
    }
    card.loadedTier = 0;
    card.loadedAlpha = 0;
  }

  cyclicDist(a, b, n) {
    const d = Math.abs(a - b);
    return Math.min(d, n - d);
  }

  evictDistantTextures(center) {
    const n = this.cards.length;
    if (!n) return;
    const KEEP_PREVIEW_RADIUS = 11;
    for (let i = 0; i < n; i++) {
      const card = this.cards[i];
      const dist = this.cyclicDist(i, center, n);
      if (dist > KEEP_PREVIEW_RADIUS && card.loadedTier > 0) {
        this.releaseCardTexture(card);
      }
    }
  }

  scheduleNearbyTextures() {
    const n = this.cards.length;
    if (!n) return;
    const center = ((Math.round(this.scrollTarget) % n) + n) % n;

    // 1. Free GPU memory for off-screen cards
    this.evictDistantTextures(center);

    // 2. 3D scene ALWAYS uses lightweight preview thumbnails (w=640) for silky 60fps
    const nextQueue = [];
    const previewRadius = Math.min(10, Math.floor(n / 2));
    for (let d = 0; d <= previewRadius; d++) {
      const a = (center + d) % n;
      const ca = this.cards[a];
      if (ca && ca.loadedTier < 1 && ca.loadingTier < 1) {
        nextQueue.push({ idx: a, tier: 1 });
      }
      if (d > 0) {
        const b = (center - d + n) % n;
        if (b !== a) {
          const cb = this.cards[b];
          if (cb && cb.loadedTier < 1 && cb.loadingTier < 1) {
            nextQueue.push({ idx: b, tier: 1 });
          }
        }
      }
    }

    this.texQueue = nextQueue;
    this.drainTexQueue();
  }

  drainTexQueue() {
    const token = this.sessionToken;
    while (this.texActive < this.MAX_TEX_CONCURRENCY && this.texQueue.length > 0) {
      const job = this.texQueue.shift();
      const card = this.cards[job.idx];
      if (!card || card.loadedTier >= job.tier || card.loadingTier >= job.tier) continue;

      card.loadingTier = job.tier;
      this.texActive++;
      const url = `/api/personal/thumb?path=${encodeURIComponent(card.photo.relPath)}&w=640`;

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = () => {
        this.texActive--;
        if (card.loadingTier === job.tier) card.loadingTier = 0;
        if (token !== this.sessionToken || !this.renderer) return;

        const n = this.cards.length;
        const center = ((Math.round(this.scrollTarget) % n) + n) % n;
        if (this.cyclicDist(card.index, center, n) > 11 || card.loadedTier >= job.tier) {
          this.drainTexQueue();
          return;
        }

        const natW = img.naturalWidth || 4;
        const natH = img.naturalHeight || 3;
        card.aspect = Math.max(0.55, Math.min(2.4, natW / natH));

        const tex = new THREE.Texture(img);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
        tex.needsUpdate = true;

        const oldTex = card.mat.uniforms.uMap.value;
        card.mat.uniforms.uMap.value = tex;
        card.refMat.uniforms.uMap.value = tex;
        card.loadedTier = job.tier;
        if (oldTex && oldTex !== this.blankTex) oldTex.dispose();

        this.drainTexQueue();
      };
      img.onerror = () => {
        this.texActive--;
        if (card.loadingTier === job.tier) card.loadingTier = 0;
        this.drainTexQueue();
      };
      img.src = url;
    }
  }

  setZoomedFocus(zoomed) {
    this.isZoomedFocus = Boolean(zoomed);
    this.scrollTarget = this.focusedIndex;
    this.syncHdOverlay();
    this.updateHud();
  }

  syncHdOverlay() {
    const stage = this.root?.querySelector('#pb3d-hd-stage');
    const imgEl = this.root?.querySelector('#pb3d-hd-img');
    const badge = this.root?.querySelector('#pb3d-quality-badge');
    if (!stage || !imgEl) return;

    this.hdRequestToken++;
    if (this.hdLoader) {
      this.hdLoader.onload = null;
      this.hdLoader.onerror = null;
      this.hdLoader.src = '';
      this.hdLoader = null;
    }

    if (!this.isZoomedFocus) {
      stage.classList.remove('open');
      // Release original image from memory once closed
      setTimeout(() => {
        if (!this.isZoomedFocus && imgEl) imgEl.removeAttribute('src');
      }, 260);
      if (badge) {
        badge.textContent = '3D 预览';
        badge.classList.remove('hd');
      }
      return;
    }

    const photo = this.photos[this.focusedIndex];
    if (!photo) return;
    const reqToken = this.hdRequestToken;
    const previewUrl = `/api/personal/thumb?path=${encodeURIComponent(photo.relPath)}&w=960`;
    const originalUrl = `/api/personal/media?path=${encodeURIComponent(photo.relPath)}`;

    // Immediately show fast preview while original streams in
    imgEl.src = previewUrl;
    stage.classList.add('open');
    if (badge) {
      badge.textContent = '加载原图中…';
      badge.classList.remove('hd');
    }

    const loader = new Image();
    loader.decoding = 'async';
    this.hdLoader = loader;
    loader.onload = () => {
      if (reqToken !== this.hdRequestToken || !this.isZoomedFocus || !this.root) return;
      imgEl.src = originalUrl;
      if (badge) {
        badge.textContent = '✨ 原图';
        badge.classList.add('hd');
      }
    };
    loader.onerror = () => {
      if (reqToken !== this.hdRequestToken || !this.root) return;
      if (badge) {
        badge.textContent = '预览图';
        badge.classList.remove('hd');
      }
    };
    loader.src = originalUrl;
  }

  updateQualityBadge() {
    const badge = this.root?.querySelector('#pb3d-quality-badge');
    if (!badge) return;
    if (!this.isZoomedFocus) {
      badge.textContent = '3D 预览';
      badge.classList.remove('hd');
    }
  }

  switchAlbum(album) {
    this.currentAlbum = album;
    this.photos = this.filterPhotosByAlbum(album);
    this.focusedIndex = 0;
    this.scrollPos = 0;
    this.scrollTarget = 0;
    this.scrollVelocity = 0;
    this.isZoomedFocus = false;
    this.dwellElapsed = 0;
    this.sessionToken++;
    this.rebuildCards();
    this.syncHdOverlay();

    const scrubber = this.root?.querySelector('#pb3d-scrubber');
    if (scrubber) {
      scrubber.max = String(Math.max(0, this.photos.length - 1));
      scrubber.value = '0';
    }
    this.updateHud();
  }

  setMode(mode) {
    if (!['ring', 'museum', 'tiles'].includes(mode)) return;
    this.mode = mode;
    this.dwellElapsed = 0;
    this.root?.querySelectorAll('#pb3d-mode-pills .pb3d-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === mode);
    });
    this.updateHud();
  }

  cycleAutoPlay() {
    if (this.autoPlayMode === 'step') this.autoPlayMode = 'cruise';
    else if (this.autoPlayMode === 'cruise') this.autoPlayMode = 'paused';
    else this.autoPlayMode = 'step';
    this.dwellElapsed = 0;
    this.updateHud();
  }

  goToIndex(idx, zoom = false) {
    const n = this.photos.length;
    if (!n) return;
    const wrapped = ((idx % n) + n) % n;
    this.focusedIndex = wrapped;
    // Choose shortest wrap path on scrollTarget
    const curWrapped = ((this.scrollTarget % n) + n) % n;
    let delta = wrapped - curWrapped;
    if (delta > n / 2) delta -= n;
    if (delta < -n / 2) delta += n;
    this.scrollTarget += delta;
    this.dwellElapsed = 0;
    if (zoom) this.isZoomedFocus = true;
    this.scheduleNearbyTextures();
    if (this.isZoomedFocus) this.syncHdOverlay();
    this.updateHud();
  }

  stepPhoto(dir, pauseAuto = false) {
    if (pauseAuto && this.autoPlayMode === 'cruise') {
      this.autoPlayMode = 'paused';
    }
    this.goToIndex(this.focusedIndex + dir, this.isZoomedFocus);
  }

  updateHud() {
    if (!this.root || !this.photos.length) return;
    const p = this.photos[this.focusedIndex] || this.photos[0];
    const titleEl = this.root.querySelector('#pb3d-title');
    const albumEl = this.root.querySelector('#pb3d-album-badge');
    const metaEl = this.root.querySelector('#pb3d-meta');
    const counterEl = this.root.querySelector('#pb3d-counter');
    const playBtn = this.root.querySelector('#pb3d-play-toggle');
    const focusBtn = this.root.querySelector('#pb3d-focus-toggle');
    const scrubber = this.root.querySelector('#pb3d-scrubber');

    if (titleEl) titleEl.textContent = p.title || p.name || '未命名照片';
    if (albumEl) {
      albumEl.textContent = p.album ? `📂 ${p.album}` : '未分类';
      albumEl.style.display = p.album ? 'inline-flex' : 'none';
    }
    if (metaEl) {
      const parts = [p.date, p.location ? `📍 ${p.location}` : '', p.caption].filter(Boolean);
      metaEl.textContent = parts.join('  ·  ');
    }
    if (counterEl) counterEl.textContent = `${this.focusedIndex + 1} / ${this.photos.length}`;
    if (scrubber) scrubber.value = String(this.focusedIndex);
    if (playBtn) {
      if (this.autoPlayMode === 'step') playBtn.textContent = '▶ 停留播放 4s';
      else if (this.autoPlayMode === 'cruise') playBtn.textContent = '⏩ 匀速漫游中';
      else playBtn.textContent = '⏸ 已暂停';
      playBtn.classList.toggle('active', this.autoPlayMode !== 'paused');
    }
    if (focusBtn) {
      focusBtn.textContent = this.isZoomedFocus ? '🔭 返回纵览' : '🔍 聚焦大图';
      focusBtn.classList.toggle('active', this.isZoomedFocus);
    }
    this.updateQualityBadge();
  }

  pokeHud() {
    if (!this.root) return;
    this.root.classList.remove('hud-idle');
    clearTimeout(this.idleTimer);
    if (!this.hudHovered) {
      this.idleTimer = setTimeout(() => {
        if (!this.hudHovered) this.root?.classList.add('hud-idle');
      }, 3200);
    }
  }

  toggleFullscreen() {
    if (!document.fullscreenElement) {
      this.root?.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  bindEvents() {
    window.addEventListener('resize', this._onResize);
    window.addEventListener('keydown', this._onKeyDown);
    this.canvasWrap.addEventListener('wheel', this._onWheel, { passive: false });
    this.canvasWrap.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    this.root.addEventListener('mousemove', this._onMouseMoveHud);
  }

  unbindEvents() {
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('keydown', this._onKeyDown);
    this.canvasWrap?.removeEventListener('wheel', this._onWheel);
    this.canvasWrap?.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    this.root?.removeEventListener('mousemove', this._onMouseMoveHud);
  }

  onResize() {
    if (!this.renderer || !this.camera) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  onWheel(e) {
    e.preventDefault();
    this.pokeHud();
    const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (Math.abs(delta) < 1) return;
    // Manual scroll hands control to user smoothly
    if (this.autoPlayMode !== 'paused') {
      this.autoPlayMode = 'paused';
      this.updateHud();
    }
    this.dwellElapsed = 0;
    const step = Math.max(-1.4, Math.min(1.4, delta * 0.0042));
    this.scrollTarget += step;
    if (this.isZoomedFocus) {
      this.setZoomedFocus(false);
    }
  }

  onKeyDown(e) {
    if (!this.root) return;
    if (e.key === 'Escape') {
      if (this.isZoomedFocus) {
        this.setZoomedFocus(false);
      } else {
        this.close();
      }
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      this.stepPhoto(1, true);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      this.stepPhoto(-1, true);
    } else if (e.key === ' ') {
      e.preventDefault();
      this.cycleAutoPlay();
    } else if (e.key === '1') {
      this.setMode('ring');
    } else if (e.key === '2') {
      this.setMode('museum');
    } else if (e.key === '3') {
      this.setMode('tiles');
    } else if (e.key === 'f' || e.key === 'F') {
      this.toggleFullscreen();
    }
  }

  onPointerDown(e) {
    if (e.button !== 0) return;
    this.isDragging = true;
    this.dragMoved = false;
    this.dragStartX = e.clientX;
    this.dragStartY = e.clientY;
    this.dragStartScroll = this.scrollTarget;
  }

  onPointerMove(e) {
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    this.pointer.x = (e.clientX / w) * 2 - 1;
    this.pointer.y = -(e.clientY / h) * 2 + 1;
    this.pointerNDC.copy(this.pointer);

    if (this.isDragging) {
      const dx = e.clientX - this.dragStartX;
      const dy = e.clientY - this.dragStartY;
      if (Math.hypot(dx, dy) > 6) {
        this.dragMoved = true;
        if (this.autoPlayMode !== 'paused') {
          this.autoPlayMode = 'paused';
          this.updateHud();
        }
        this.scrollTarget = this.dragStartScroll - dx * 0.0085;
      }
    }
  }

  onPointerUp() {
    if (!this.isDragging) return;
    const wasClick = !this.dragMoved;
    this.isDragging = false;
    if (wasClick) {
      this.handleCanvasClick();
    }
  }

  handleCanvasClick() {
    if (!this.camera || !this.cards.length) return;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const meshes = this.cards.map((c) => c.mesh);
    const hits = this.raycaster.intersectObjects(meshes, false);
    if (hits.length > 0) {
      const hitIdx = hits[0].object.userData.index;
      if (hitIdx === this.focusedIndex && this.isZoomedFocus) {
        this.setZoomedFocus(false);
      } else {
        this.goToIndex(hitIdx, true);
      }
    } else if (this.isZoomedFocus) {
      this.setZoomedFocus(false);
    }
  }

  animate() {
    this.rafId = requestAnimationFrame(() => this.animate());
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;
    const n = this.cards.length;
    if (!n) return;

    // 1. Auto-play advancement
    const dwellBar = this.root?.querySelector('#pb3d-dwell-bar');
    if (this.autoPlayMode === 'step' && !this.isDragging) {
      this.dwellElapsed += dt;
      if (dwellBar) dwellBar.style.width = `${Math.min(100, (this.dwellElapsed / this.dwellSeconds) * 100)}%`;
      if (this.dwellElapsed >= this.dwellSeconds) {
        this.dwellElapsed = 0;
        this.goToIndex(this.focusedIndex + 1, this.isZoomedFocus);
      }
    } else if (this.autoPlayMode === 'cruise' && !this.isDragging) {
      this.scrollTarget += dt * 0.36;
      if (dwellBar) dwellBar.style.width = '0%';
    } else {
      if (dwellBar) dwellBar.style.width = '0%';
    }

    // 2. Smooth inertial damping for scroll position
    const prevScroll = this.scrollPos;
    const damp = 1 - Math.exp(-7.5 * dt);
    this.scrollPos += (this.scrollTarget - this.scrollPos) * damp;
    this.scrollVelocity = (this.scrollPos - prevScroll) / Math.max(dt, 0.001);

    // Update active index as we scroll past cards
    const nearest = ((Math.round(this.scrollPos) % n) + n) % n;
    if (nearest !== this.focusedIndex) {
      this.focusedIndex = nearest;
      this.scheduleNearbyTextures();
      this.updateHud();
    }

    // 3. Hover raycasting
    if (!this.isDragging) {
      this.raycaster.setFromCamera(this.pointerNDC, this.camera);
      const hits = this.raycaster.intersectObjects(this.cards.map((c) => c.mesh), false);
      this.hoveredIdx = hits.length ? hits[0].object.userData.index : -1;
      if (this.canvasWrap) {
        this.canvasWrap.style.cursor = this.hoveredIdx >= 0 ? 'pointer' : 'grab';
      }
    } else if (this.canvasWrap) {
      this.canvasWrap.style.cursor = 'grabbing';
    }

    // 4. Update cards & camera according to current 3D style
    const lerpK = 1 - Math.exp(-6.5 * dt);
    const visWindow = this.mode === 'museum' ? 7 : 9;

    // Compute camera target per mode
    if (this.mode === 'ring') {
      const zBase = this.isZoomedFocus ? 4.35 : 7.8;
      this.camTargetPos.set(this.pointer.x * 0.45, 0.25 + this.pointer.y * 0.28, zBase);
      this.camLookAt.set(0, 0.02, 0);
    } else if (this.mode === 'museum') {
      const zZoom = this.isZoomedFocus ? 3.9 : 6.4;
      this.camTargetPos.set(this.pointer.x * 0.55, 0.12 + this.pointer.y * 0.24, zZoom);
      this.camLookAt.set(0, 0.05, 0);
    } else {
      // tiles
      const zTiles = this.isZoomedFocus ? 4.7 : 7.2;
      this.camTargetPos.set(this.pointer.x * 0.35, this.pointer.y * 0.2, zTiles);
      this.camLookAt.set(0, 0, 0);
    }

    this.camera.position.lerp(this.camTargetPos, 1 - Math.exp(-5.0 * dt));
    this.camCurrentLookAt.lerp(this.camLookAt, 1 - Math.exp(-6.0 * dt));
    this.camera.lookAt(this.camCurrentLookAt);

    // Subtle dust motion
    if (this.particles) {
      this.particles.rotation.y = elapsed * 0.02;
      this.particles.position.y = Math.sin(elapsed * 0.3) * 0.18;
    }

    // Position every card smoothly
    for (let i = 0; i < n; i++) {
      const c = this.cards[i];
      // Signed cyclic offset from current scrollPos in [-n/2, n/2]
      let offset = i - (this.scrollPos % n);
      if (offset > n / 2) offset -= n;
      if (offset < -n / 2) offset += n;

      const absOff = Math.abs(offset);
      const visible = absOff <= visWindow + 1.5;
      c.holder.visible = visible;
      if (!visible) continue;

      const isFocused = i === this.focusedIndex;
      const isHovered = i === this.hoveredIdx;
      c.hoverVal += ((isHovered ? 1 : 0) - c.hoverVal) * lerpK;
      c.focusVal += ((isFocused && this.isZoomedFocus ? 1 : isFocused ? 0.55 : 0) - c.focusVal) * lerpK;
      if (c.loadedTier > 0) {
        c.loadedAlpha = Math.min(1, c.loadedAlpha + dt * 3.5);
      }

      // Compute card base dimensions preserving aspect ratio
      const baseH = 2.55;
      const cardW = Math.min(4.2, Math.max(1.55, baseH * c.aspect));
      const cardH = cardW / c.aspect;

      let tx = 0, ty = 0, tz = 0;
      let rx = 0, ry = 0, rz = 0;
      let scale = 1;
      let bend = 0;
      let opacity = 1;
      let showReflect = true;

      if (this.mode === 'ring') {
        // Sweeping 3D curved arc / ring with mirror reflection
        const angleStep = n <= 12 ? (Math.PI * 2) / Math.max(n, 6) : 0.36;
        const radius = n <= 12 ? 5.8 : 7.6;
        const theta = offset * angleStep;

        tx = Math.sin(theta) * radius;
        tz = Math.cos(theta) * radius - radius;
        ty = Math.sin(elapsed * 0.8 + i * 0.6) * 0.045;
        ry = -theta * 0.92;
        bend = 0.22;

        if (this.isZoomedFocus) {
          if (isFocused) {
            tz += 1.25;
            ry = 0;
            bend = 0.03;
            scale = 1.18;
          } else {
            tx += Math.sign(offset || 1) * 0.9;
            tz -= 1.0;
            opacity = Math.max(0.12, 1 - absOff * 0.16) * 0.55;
          }
        } else {
          if (isHovered) {
            ty += 0.14;
            tz += 0.35;
            scale = 1.05;
          }
          opacity = Math.max(0, 1 - Math.max(0, absOff - 4.2) * 0.24);
        }
      } else if (this.mode === 'museum') {
        // Minimalist architectural museum corridor: alternating depth & subtle wall angles
        const spacing = 3.65;
        tx = offset * spacing;
        const lane = (i % 2 === 0) ? 1 : -1;
        tz = -Math.abs(offset) * 1.15 + (isFocused ? 0.5 : lane * 0.32);
        ty = 0.05;
        ry = isFocused ? 0 : -Math.sign(offset) * 0.24;
        bend = 0.0;

        if (this.isZoomedFocus) {
          if (isFocused) {
            tz = 1.15;
            ry = 0;
            scale = 1.16;
          } else {
            opacity = Math.max(0.08, 1 - absOff * 0.2) * 0.45;
          }
        } else {
          if (isHovered) {
            tz += 0.35;
            scale = 1.04;
          }
          opacity = Math.max(0, 1 - Math.max(0, absOff - 3.5) * 0.28);
        }
      } else {
        // tiles: Horizontal parallax filmstrip with velocity tilt & expand
        showReflect = false;
        const spread = this.isZoomedFocus ? 3.25 : 2.95;
        let extraShift = 0;
        if (this.isZoomedFocus && !isFocused) {
          extraShift = Math.sign(offset) * 0.95;
        }
        tx = offset * spread + extraShift;
        tz = -Math.min(2.2, absOff * 0.28);
        ty = 0;
        const velClamp = Math.max(-2.2, Math.min(2.2, this.scrollVelocity));
        ry = -velClamp * 0.14;
        rz = -velClamp * 0.025;
        bend = Math.abs(velClamp) * 0.12;

        if (this.isZoomedFocus) {
          if (isFocused) {
            tz = 1.35;
            ry = 0;
            rz = 0;
            bend = 0;
            scale = 1.24;
          } else {
            opacity = Math.max(0.15, 0.52 - absOff * 0.05);
            scale = 0.88;
          }
        } else {
          scale = isFocused ? 1.08 : (isHovered ? 1.04 : 0.92);
          if (isHovered) tz += 0.25;
          opacity = Math.max(0, 1 - Math.max(0, absOff - 4.5) * 0.25);
        }
      }

      // Smoothly interpolate card transform
      c.holder.position.x += (tx - c.holder.position.x) * lerpK;
      c.holder.position.y += (ty - c.holder.position.y) * lerpK;
      c.holder.position.z += (tz - c.holder.position.z) * lerpK;
      c.holder.rotation.x += (rx - c.holder.rotation.x) * lerpK;
      c.holder.rotation.y += (ry - c.holder.rotation.y) * lerpK;
      c.holder.rotation.z += (rz - c.holder.rotation.z) * lerpK;

      const targetSx = cardW * scale;
      const targetSy = cardH * scale;
      c.mesh.scale.x += (targetSx - c.mesh.scale.x) * lerpK;
      c.mesh.scale.y += (targetSy - c.mesh.scale.y) * lerpK;

      c.refMesh.visible = showReflect;
      if (showReflect) {
        c.refMesh.scale.set(c.mesh.scale.x, c.mesh.scale.y, 1);
        c.refMesh.position.set(0, -c.mesh.scale.y - 0.12, 0);
      }

      // Update shader uniforms
      const velForShader = this.mode === 'tiles' ? Math.max(-1.6, Math.min(1.6, this.scrollVelocity)) : 0;
      for (const m of [c.mat, c.refMat]) {
        m.uniforms.uLoaded.value = c.loadedAlpha;
        m.uniforms.uHover.value = c.hoverVal;
        m.uniforms.uFocus.value = c.focusVal;
        m.uniforms.uOpacity.value = opacity;
        m.uniforms.uTime.value = elapsed;
        m.uniforms.uBend.value += (bend - m.uniforms.uBend.value) * lerpK;
        m.uniforms.uVelocity.value += (velForShader - m.uniforms.uVelocity.value) * lerpK;
        m.uniforms.uSize.value.set(cardW, cardH);
      }
    }

    if (this.floorMesh) {
      this.floorMesh.visible = this.mode !== 'tiles';
    }

    this.renderer.render(this.scene, this.camera);
  }

  close() {
    this.sessionToken++;
    this.hdRequestToken++;
    if (this.hdLoader) {
      this.hdLoader.onload = null;
      this.hdLoader.onerror = null;
      this.hdLoader.src = '';
      this.hdLoader = null;
    }
    clearTimeout(this.idleTimer);
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.unbindEvents();
    this.disposeCards();
    if (this.blankTex) {
      this.blankTex.dispose();
      this.blankTex = null;
    }
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }
    if (document.fullscreenElement && document.fullscreenElement === this.root) {
      document.exitFullscreen?.().catch(() => {});
    }
    if (this.root) {
      this.root.remove();
      this.root = null;
    }
    this.scene = null;
    this.camera = null;
    this.cardGroup = null;
    this.particles = null;
    this.floorMesh = null;
  }
}

const showcaseInstance = new PhotoShowcase3D();

window.openPhotoShowcase3D = function openPhotoShowcase3D(options = {}) {
  showcaseInstance.open(options);
};

window.closePhotoShowcase3D = function closePhotoShowcase3D() {
  showcaseInstance.close();
};
