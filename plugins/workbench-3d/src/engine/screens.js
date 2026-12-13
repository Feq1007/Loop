/**
 * M2 Dynamic CanvasTextures:
 * - Financial K-Line Candlestick TV (2F Library, bull/range/live modes)
 * - Video Editing NLE Timeline & 3D Game World Viewport (3F Studio)
 * - 3D Printer Slicer CAD Screen (1F Workshop)
 * - Treadmill Telemetry Console (2F Gym)
 * - Habit Checklist Whiteboard & 5-Axis Radar Board (2F Growth)
 * - Idea Lightbulb Flowchart Easel Canvas (3F Right Terrace)
 * - Procedural Silver Tabby ("七七") & Calico ("糖糖") Feline Fur Maps
 */

import * as THREE from 'three/webgpu';

function makeTex(canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createFinancialKlineScreen() {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 448;
  const ctx = canvas.getContext('2d');
  const texture = makeTex(canvas);

  const candles = [];
  let price = 142;
  for (let i = 0; i < 42; i++) {
    const delta = (Math.sin(i * 0.45) * 4.5) + ((i % 3 === 0 ? 1 : -0.45) * 3.2);
    const open = price;
    const close = Math.max(96, Math.min(235, open + delta));
    const high = Math.max(open, close) + 3 + (i % 4) * 2.1;
    const low = Math.min(open, close) - 3 - ((i + 2) % 3) * 2.2;
    candles.push({ open, close, high, low, vol: 20 + (i * 17) % 55 });
    price = close;
  }

  let lastDraw = -1;
  const update = (time, mode = 'bull', liveLabel = '') => {
    if (time - lastDraw < 0.32) return;
    lastDraw = time;
    const w = 768, h = 448;
    ctx.fillStyle = '#0c131d';
    ctx.fillRect(0, 0, w, h);

    // Subtle chart grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.10)';
    ctx.lineWidth = 1;
    for (let gx = 48; gx < w - 24; gx += 68) {
      ctx.beginPath(); ctx.moveTo(gx, 52); ctx.lineTo(gx, h - 68); ctx.stroke();
    }
    for (let gy = 68; gy < h - 68; gy += 56) {
      ctx.beginPath(); ctx.moveTo(42, gy); ctx.lineTo(w - 24, gy); ctx.stroke();
    }

    // Header ticker bar
    ctx.fillStyle = '#131d2c';
    ctx.fillRect(0, 0, w, 46);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 18px Inter, system-ui, sans-serif';
    ctx.fillText(liveLabel || 'PORTFOLIO · ALPHA INDEX', 20, 29);
    const trendUp = mode !== 'bear';
    ctx.fillStyle = trendUp ? '#34d399' : '#f87171';
    ctx.font = '700 16px Consolas, monospace';
    const pct = trendUp ? `+${(4.28 + Math.sin(time * 0.8) * 0.4).toFixed(2)}%` : `-${(2.15 + Math.cos(time * 0.8) * 0.3).toFixed(2)}%`;
    ctx.fillText(mode === 'bull' ? `BULL TREND ${pct}` : mode === 'bear' ? `CORRECTION ${pct}` : `CONSOLIDATION +0.84%`, w - 260, 29);

    // Animated price curve + candlesticks
    const step = (w - 86) / candles.length;
    const phase = Math.floor(time * 0.9);
    const maPts = [];

    for (let i = 0; i < candles.length; i++) {
      const c = candles[(i + phase) % candles.length];
      const bias = mode === 'bull' ? i * 1.45 : mode === 'bear' ? (candles.length - i) * 1.25 : Math.sin(i * 0.35) * 18;
      const o = c.open + bias * 0.5;
      const cl = c.close + bias * 0.52;
      const hi = Math.max(o, cl) + (c.high - Math.max(c.open, c.close));
      const lo = Math.min(o, cl) - (Math.min(c.open, c.close) - c.low);
      const mapY = (v) => h - 86 - ((v - 85) / 185) * (h - 150);
      const x = 48 + i * step;
      const up = cl >= o;

      // Volume bar
      ctx.fillStyle = up ? 'rgba(52, 211, 153, 0.25)' : 'rgba(248, 113, 113, 0.25)';
      ctx.fillRect(x - 4, h - 22 - c.vol * 0.72, 8, c.vol * 0.72);

      // Wick & body
      ctx.strokeStyle = up ? '#34d399' : '#fb7185';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, mapY(hi));
      ctx.lineTo(x, mapY(lo));
      ctx.stroke();

      ctx.fillStyle = up ? '#10b981' : '#f43f5e';
      const yTop = Math.min(mapY(o), mapY(cl));
      const bodyH = Math.max(4, Math.abs(mapY(o) - mapY(cl)));
      ctx.fillRect(x - 4.5, yTop, 9, bodyH);
      maPts.push([x, (mapY(o) + mapY(cl)) * 0.5]);
    }

    // Glowing MA trend line + gradient area under curve
    const grad = ctx.createLinearGradient(0, 60, 0, h - 76);
    grad.addColorStop(0, trendUp ? 'rgba(56, 189, 248, 0.28)' : 'rgba(251, 113, 133, 0.24)');
    grad.addColorStop(1, 'rgba(12, 19, 29, 0.0)');
    ctx.beginPath();
    maPts.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.lineTo(maPts[maPts.length - 1][0], h - 76);
    ctx.lineTo(maPts[0][0], h - 76);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    maPts.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();

    texture.needsUpdate = true;
  };
  update(0, 'bull');
  return { texture, update };
}

export function createNleTimelineScreen() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  const texture = makeTex(canvas);
  let lastDraw = -1;

  const update = (time) => {
    if (time - lastDraw < 0.18) return;
    lastDraw = time;
    ctx.fillStyle = '#111318';
    ctx.fillRect(0, 0, 512, 320);

    // Top video preview monitor (warm sunset landscape frame)
    const pg = ctx.createLinearGradient(120, 18, 392, 178);
    pg.addColorStop(0, '#1e3a5f');
    pg.addColorStop(0.55, '#c26d3a');
    pg.addColorStop(1, '#f4b96c');
    ctx.fillStyle = pg;
    ctx.fillRect(118, 16, 276, 152);
    // Animated sun / camera framing brackets
    ctx.fillStyle = '#fff5d6';
    ctx.beginPath(); ctx.arc(256 + Math.sin(time * 0.6) * 28, 84, 18, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1c1917';
    ctx.beginPath(); ctx.moveTo(118, 168); ctx.lineTo(195, 118); ctx.lineTo(265, 146); ctx.lineTo(340, 110); ctx.lineTo(394, 168); ctx.fill();

    // Media bin left + color wheels right
    ctx.fillStyle = '#1a1e26';
    ctx.fillRect(10, 16, 98, 152);
    ctx.fillRect(404, 16, 98, 152);
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = ['#f59e0b', '#38bdf8', '#a855f7', '#10b981'][i];
      ctx.fillRect(18, 28 + i * 32, 82, 22);
    }
    // 3 Color grading wheels
    for (let c = 0; c < 3; c++) {
      ctx.strokeStyle = ['#38bdf8', '#fbbf24', '#f472b6'][c];
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(453, 46 + c * 46, 16, 0, Math.PI * 2); ctx.stroke();
    }

    // Bottom multi-track NLE Timeline
    ctx.fillStyle = '#161922';
    ctx.fillRect(10, 180, 492, 130);
    const tracks = [
      { y: 194, color: '#3b82f6', clips: [[22, 130], [160, 180], [348, 138]] },
      { y: 224, color: '#f59e0b', clips: [[45, 95], [210, 140], [380, 90]] },
      { y: 254, color: '#10b981', clips: [[22, 460]] },
      { y: 282, color: '#a855f7', clips: [[70, 160], [265, 195]] }
    ];
    for (const tr of tracks) {
      ctx.fillStyle = tr.color;
      for (const [cx, cw] of tr.clips) {
        ctx.fillRect(cx, tr.y, cw, 20);
      }
    }
    // Moving red playhead
    const px = 24 + ((time * 42) % 462);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(px, 180); ctx.lineTo(px, 310); ctx.stroke();
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(px - 5, 178, 10, 8);

    texture.needsUpdate = true;
  };
  update(0);
  return { texture, update };
}

export function createGameWorldScreen() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  const texture = makeTex(canvas);
  let lastDraw = -1;

  const update = (time) => {
    if (time - lastDraw < 0.22) return;
    lastDraw = time;
    // Vivid stylized fantasy/adventure game scene matching photo's right monitor!
    const sky = ctx.createLinearGradient(0, 0, 0, 200);
    sky.addColorStop(0, '#38bdf8');
    sky.addColorStop(0.65, '#bae6fd');
    sky.addColorStop(1, '#fef3c7');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 512, 320);

    // Distant mountains
    ctx.fillStyle = '#64748b';
    ctx.beginPath(); ctx.moveTo(0, 210); ctx.lineTo(95, 125); ctx.lineTo(195, 185); ctx.lineTo(310, 105); ctx.lineTo(430, 178); ctx.lineTo(512, 130); ctx.lineTo(512, 320); ctx.lineTo(0, 320); ctx.fill();
    // Rolling emerald hills
    ctx.fillStyle = '#22c55e';
    ctx.beginPath(); ctx.ellipse(140, 260, 210, 85, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#16a34a';
    ctx.beginPath(); ctx.ellipse(380, 275, 220, 90, 0, 0, Math.PI * 2); ctx.fill();
    // Floating glowing orb / game hero marker
    const oy = 165 + Math.sin(time * 2.4) * 10;
    ctx.fillStyle = '#facc15';
    ctx.beginPath(); ctx.arc(256, oy, 16, 0, Math.PI * 2); ctx.fill();
    // Minimal game HUD bars
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(14, 14, 150, 24);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(20, 20, 110, 12);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(390, 14, 108, 24);
    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 12px Consolas, monospace';
    ctx.fillText('UE/3D 60FPS', 402, 30);

    texture.needsUpdate = true;
  };
  update(0);
  return { texture, update };
}

export function createCadSlicerScreen() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  const texture = makeTex(canvas);
  let lastDraw = -1;

  const update = (time, printing = true, layerPct = 50) => {
    if (time - lastDraw < 0.25) return;
    lastDraw = time;
    ctx.fillStyle = '#121821';
    ctx.fillRect(0, 0, 512, 320);
    // Isometric build plate grid
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.lineWidth = 1;
    for (let i = -5; i <= 5; i++) {
      ctx.beginPath(); ctx.moveTo(256 + i * 24 - 70, 235 - i * 8); ctx.lineTo(256 + i * 24 + 70, 155 - i * 8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(256 + i * 24 - 70, 155 + i * 8); ctx.lineTo(256 + i * 24 + 70, 235 + i * 8); ctx.stroke();
    }
    // Wireframe rotating gear/part preview
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.5;
    const r = 42;
    const cx = 256, cy = 152;
    ctx.beginPath();
    for (let k = 0; k <= 12; k++) {
      const a = (k / 12) * Math.PI * 2 + time * 0.6;
      const rad = k % 2 === 0 ? r : r * 0.72;
      const x = cx + Math.cos(a) * rad;
      const y = cy + Math.sin(a) * rad * 0.62;
      if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, 512, 34);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 13px Consolas, monospace';
    ctx.fillText(`COREXY SLICER · NOZZLE 215°C · BED 60°C · ${printing ? `PRINTING ${Math.round(layerPct)}%` : 'PAUSED'}`, 14, 22);
    texture.needsUpdate = true;
  };
  update(0, true, 50);
  return { texture, update };
}

export function createTreadmillConsoleScreen() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 144;
  const ctx = canvas.getContext('2d');
  const texture = makeTex(canvas);
  let lastDraw = -1;

  const update = (time, speedMode = 1) => {
    if (time - lastDraw < 0.25) return;
    lastDraw = time;
    ctx.fillStyle = '#090e14';
    ctx.fillRect(0, 0, 256, 144);
    const speeds = ['0.0', '7.8', '12.4'];
    const hrs = ['72', '136', '164'];
    ctx.fillStyle = speedMode > 0 ? '#34d399' : '#94a3b8';
    ctx.font = '700 34px Consolas, monospace';
    ctx.fillText(`${speeds[speedMode]} km/h`, 18, 56);
    ctx.fillStyle = '#fb7185';
    ctx.font = '700 20px Consolas, monospace';
    ctx.fillText(`♥ ${hrs[speedMode]} BPM`, 18, 92);
    ctx.fillStyle = '#38bdf8';
    ctx.font = '600 13px Consolas, monospace';
    ctx.fillText(speedMode === 0 ? 'READY · CLICK TO RUN' : speedMode === 1 ? 'ZONE 2 JOG · ACTIVE' : 'HIIT SPRINT · MAX', 18, 124);
    texture.needsUpdate = true;
  };
  update(0, 1);
  return { texture, update };
}

export function createHabitBoardTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  const texture = makeTex(canvas);

  const render = (stats = null) => {
    ctx.fillStyle = '#f8f5ef';
    ctx.fillRect(0, 0, 512, 384);
    ctx.fillStyle = '#292524';
    ctx.font = '700 24px "PingFang SC", "Microsoft YaHei UI", sans-serif';
    ctx.fillText('习惯追踪与执行清单', 136, 44);

    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    ctx.fillStyle = '#78716c';
    ctx.font = '600 13px Consolas, monospace';
    days.forEach((d, i) => ctx.fillText(d, 174 + i * 44, 78));

    const habits = [
      ['深度编码', [1, 1, 1, 1, 1, 1, 0]],
      ['AI 创作输出', [1, 0, 1, 1, 1, 1, 1]],
      ['运动健身', [1, 1, 0, 1, 1, 0, 1]],
      ['宏观阅读', [1, 1, 1, 0, 1, 1, 1]],
      ['早睡复盘', [1, 1, 1, 1, 0, 1, 1]]
    ];

    habits.forEach(([name, checks], r) => {
      const y = 112 + r * 48;
      ctx.strokeStyle = '#e7e0d5';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(26, y + 18); ctx.lineTo(486, y + 18); ctx.stroke();

      ctx.fillStyle = '#44403c';
      ctx.font = '600 16px "PingFang SC", "Microsoft YaHei UI", sans-serif';
      ctx.fillText(name, 30, y + 4);

      checks.forEach((ok, c) => {
        const cx = 178 + c * 44;
        ctx.strokeStyle = '#cbd5e1';
        ctx.strokeRect(cx, y - 14, 22, 22);
        if (ok) {
          ctx.strokeStyle = '#c26d2d';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(cx + 4, y - 3);
          ctx.lineTo(cx + 9, y + 3);
          ctx.lineTo(cx + 18, y - 10);
          ctx.stroke();
        }
      });
    });

    ctx.fillStyle = '#b4692c';
    ctx.font = '700 14px Consolas, monospace';
    ctx.fillText(stats || 'WEEKLY COMPLETION · 86% STREAK', 30, 362);
    texture.needsUpdate = true;
  };
  render();
  return { texture, render };
}

export function createRadarBoardTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  const texture = makeTex(canvas);

  const render = (scores = [0.92, 0.84, 0.78, 0.86, 0.80]) => {
    ctx.fillStyle = '#1e2228';
    ctx.fillRect(0, 0, 512, 384);
    ctx.fillStyle = '#f5efe6';
    ctx.font = '700 22px "PingFang SC", "Microsoft YaHei UI", sans-serif';
    ctx.fillText('核心能力五维雷达', 162, 42);

    const cx = 256, cy = 212, R = 122;
    const labels = ['系统架构', 'AI Agent', '内容表达', '视觉审美', '长期复利'];

    // 4 Concentric pentagon webs
    for (let ring = 1; ring <= 4; ring++) {
      const rr = (R * ring) / 4;
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i <= 5; i++) {
        const a = -Math.PI / 2 + (i / 5) * Math.PI * 2;
        const x = cx + Math.cos(a) * rr;
        const y = cy + Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // Axis spokes & labels
    ctx.font = '600 15px "PingFang SC", "Microsoft YaHei UI", sans-serif';
    ctx.fillStyle = '#cbd5e1';
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i / 5) * Math.PI * 2;
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.25)';
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); ctx.stroke();
      const lx = cx + Math.cos(a) * (R + 28) - 28;
      const ly = cy + Math.sin(a) * (R + 22) + 5;
      ctx.fillText(labels[i], lx, ly);
    }
    // Golden filled data polygon
    ctx.beginPath();
    scores.forEach((sc, i) => {
      const a = -Math.PI / 2 + (i / 5) * Math.PI * 2;
      const x = cx + Math.cos(a) * R * sc;
      const y = cy + Math.sin(a) * R * sc;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(245, 180, 75, 0.38)';
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 3.5;
    ctx.stroke();

    // Glowing vertices
    ctx.fillStyle = '#fde68a';
    scores.forEach((sc, i) => {
      const a = -Math.PI / 2 + (i / 5) * Math.PI * 2;
      ctx.beginPath(); ctx.arc(cx + Math.cos(a) * R * sc, cy + Math.sin(a) * R * sc, 5, 0, Math.PI * 2); ctx.fill();
    });
    texture.needsUpdate = true;
  };
  render();
  return { texture, render };
}

export function createIdeaSketchTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 480;
  const ctx = canvas.getContext('2d');
  const texture = makeTex(canvas);

  ctx.fillStyle = '#f8f2e6';
  ctx.fillRect(0, 0, 384, 480);
  // Subtle paper grain
  ctx.strokeStyle = '#3b332c';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  // Lightbulb sketch top-center (matches reference photo's rooftop easel!)
  ctx.beginPath(); ctx.arc(192, 138, 46, Math.PI * 0.72, Math.PI * 2.28); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(164, 174); ctx.lineTo(172, 206); ctx.lineTo(212, 206); ctx.lineTo(220, 174); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(176, 218); ctx.lineTo(208, 218); ctx.stroke();
  // Warm yellow glow wash behind bulb
  ctx.fillStyle = 'rgba(251, 191, 36, 0.34)';
  ctx.beginPath(); ctx.arc(192, 138, 36, 0, Math.PI * 2); ctx.fill();
  // Light rays
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI * 0.9 + (i / 6) * Math.PI * 0.8;
    ctx.strokeStyle = '#d97706';
    ctx.beginPath(); ctx.moveTo(192 + Math.cos(a) * 58, 138 + Math.sin(a) * 58); ctx.lineTo(192 + Math.cos(a) * 76, 138 + Math.sin(a) * 76); ctx.stroke();
  }
  // Flowchart mind-map sketch underneath
  ctx.strokeStyle = '#44403c';
  ctx.lineWidth = 3;
  ctx.strokeRect(58, 268, 96, 52);
  ctx.strokeRect(228, 268, 96, 52);
  ctx.strokeRect(132, 370, 120, 56);
  ctx.beginPath(); ctx.moveTo(154, 294); ctx.lineTo(228, 294); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(106, 320); ctx.lineTo(175, 370); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(276, 320); ctx.lineTo(212, 370); ctx.stroke();
  texture.needsUpdate = true;
  return texture;
}

/**
 * Procedural feline fur CanvasTexture:
 * - 'tabby': Silver American Shorthair mackerel stripes ("七七")
 * - 'calico': Cream-white coat with warm ginger & espresso patches ("糖糖")
 */
export function createCatFurTexture(kind = 'tabby') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  if (kind === 'tabby') {
    ctx.fillStyle = '#c4c7cb';
    ctx.fillRect(0, 0, 512, 512);
    // Soft silver belly lightening
    const g = ctx.createLinearGradient(0, 0, 512, 0);
    g.addColorStop(0, '#dde0e4');
    g.addColorStop(0.5, '#b2b6bc');
    g.addColorStop(1, '#dde0e4');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);
    // Classic American Shorthair charcoal tabby stripes & swirls
    ctx.strokeStyle = '#3f434a';
    ctx.lineCap = 'round';
    for (let y = 18; y < 500; y += 36) {
      ctx.lineWidth = 10 + (y % 3) * 3;
      ctx.beginPath();
      for (let x = 0; x <= 512; x += 24) {
        const wave = Math.sin(x * 0.025 + y * 0.04) * 12;
        if (x === 0) ctx.moveTo(x, y + wave); else ctx.lineTo(x, y + wave);
      }
      ctx.stroke();
    }
    // Fine fur bristle texture
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    for (let i = 0; i < 900; i++) {
      ctx.fillRect((i * 73) % 512, (i * 131) % 512, 6, 2);
    }
  } else {
    // Calico ("糖糖"): warm cream-white base + vivid ginger & chocolate patches!
    ctx.fillStyle = '#f5efe6';
    ctx.fillRect(0, 0, 512, 512);
    const ginger = [
      [110, 120, 95, 70], [360, 180, 105, 80], [210, 380, 110, 75], [420, 410, 80, 60]
    ];
    ctx.fillStyle = '#d97a38';
    for (const [x, y, rx, ry] of ginger) {
      ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0.35, 0, Math.PI * 2); ctx.fill();
    }
    const dark = [
      [180, 175, 78, 56], [395, 115, 72, 54], [95, 340, 82, 58], [315, 355, 68, 52]
    ];
    ctx.fillStyle = '#382a24';
    for (const [x, y, rx, ry] of dark) {
      ctx.beginPath(); ctx.ellipse(x, y, rx, ry, -0.3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,250,242,0.18)';
    for (let i = 0; i < 900; i++) {
      ctx.fillRect((i * 89) % 512, (i * 149) % 512, 6, 2);
    }
  }
  return makeTex(canvas);
}
