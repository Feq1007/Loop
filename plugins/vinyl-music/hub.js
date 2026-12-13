/**
 * Vinyl Music Hub Plugin (plugins/vinyl-music/hub.js)
 * Native ES Module, zero window pollution, .vm- scoped styles,
 * container event delegation, SWR cache, realistic walnut & brass vinyl turntable,
 * and persistent floating mini vinyl bar across category switches.
 */

const LABEL_PALETTES = [
  { bg: '#c84b31', ring: '#f5d08a', text: '#fff7ed' },
  { bg: '#1e6b52', ring: '#d7f3e6', text: '#f0fdf4' },
  { bg: '#255c99', ring: '#c9e2fb', text: '#eff6ff' },
  { bg: '#9a5b13', ring: '#fde68a', text: '#fffbeb' },
  { bg: '#6d28d9', ring: '#ddd6fe', text: '#f5f3ff' },
  { bg: '#9f1239', ring: '#fecdd3', text: '#fff1f2' },
  { bg: '#334155', ring: '#e2e8f0', text: '#f8fafc' }
];

function hashColor(str) {
  let h = 0;
  const s = String(str || 'vinyl');
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) - h) + s.charCodeAt(i);
    h |= 0;
  }
  return LABEL_PALETTES[Math.abs(h) % LABEL_PALETTES.length];
}

function fmtTime(sec) {
  const n = Number(sec);
  if (!Number.isFinite(n) || n < 0) return '0:00';
  const m = Math.floor(n / 60);
  const s = Math.floor(n % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function isDirectAudioUrl(url) {
  return /\.(mp3|wav|flac|m4a|ogg|aac|opus)(\?.*)?$/i.test(String(url || '').trim());
}

function extractHost(urlStr) {
  if (!urlStr) return '';
  try {
    return new URL(urlStr).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function ensureStyles() {
  if (document.getElementById('vm-plugin-styles')) return;
  const style = document.createElement('style');
  style.id = 'vm-plugin-styles';
  style.textContent = `
    .vm-shell { display:flex; flex-direction:column; gap:14px; }
    .vm-bar {
      display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px;
      background:var(--surface); border:1px solid var(--border); border-radius:var(--radius);
      padding:11px 16px; box-shadow:var(--shadow-xs);
    }
    .vm-layout {
      display:grid; grid-template-columns:minmax(0, 1.35fr) minmax(300px, 1fr);
      gap:16px; align-items:start;
    }
    @media (max-width: 1120px) { .vm-layout { grid-template-columns:1fr; } }

    .vm-card {
      background:var(--surface); border:1px solid var(--border); border-radius:var(--radius);
      padding:15px 17px; box-shadow:var(--shadow-xs);
    }
    .vm-card-head {
      font-family:var(--font-display); font-size:15px; font-weight:700;
      display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;
      margin-bottom:10px;
    }

    /* Walnut & Brushed Metal Turntable Deck */
    .vm-deck {
      background:
        repeating-linear-gradient(92deg, rgba(255,255,255,0.018) 0px, rgba(255,255,255,0.018) 2px, transparent 2px, transparent 9px),
        linear-gradient(145deg, #2c1e16 0%, #3d281c 45%, #241711 100%);
      border:1px solid #593b29; border-radius:18px; padding:22px 24px; color:#f6efe4;
      box-shadow:0 18px 42px rgba(20, 13, 9, 0.34), inset 0 1px 0 rgba(255, 224, 180, 0.14);
      display:grid; grid-template-columns:306px minmax(0, 1fr); gap:24px; align-items:center;
      position:relative; overflow:hidden;
    }
    @media (max-width: 780px) { .vm-deck { grid-template-columns:1fr; justify-items:center; } }

    .vm-platter-well {
      width:296px; height:276px; border-radius:14px;
      background:radial-gradient(circle at 46% 50%, #242126 0%, #151317 72%, #0e0c10 100%);
      border:1px solid rgba(255, 226, 184, 0.14);
      box-shadow:inset 0 8px 24px rgba(0,0,0,0.72), 0 1px 0 rgba(255,255,255,0.08);
      position:relative; display:flex; align-items:center; justify-content:flex-start; padding-left:14px;
    }
    .vm-strobe-dots {
      position:absolute; left:10px; top:50%; transform:translateY(-50%);
      width:242px; height:242px; border-radius:50%;
      border:3px dotted rgba(212, 186, 144, 0.25); pointer-events:none;
    }
    .vm-disc {
      width:232px; height:232px; border-radius:50%;
      background:radial-gradient(circle at center, #111 0%, #161618 32%, #0d0d10 68%, #1a191d 100%);
      box-shadow:0 10px 26px rgba(0,0,0,0.75), inset 0 0 0 2px rgba(255,255,255,0.06);
      position:relative; display:flex; align-items:center; justify-content:center;
      cursor:pointer; will-change:transform;
    }
    .vm-grooves {
      position:absolute; inset:6px; border-radius:50%;
      background:repeating-radial-gradient(
        circle at center,
        rgba(255,255,255,0.045) 0px, rgba(255,255,255,0.045) 1px,
        rgba(0,0,0,0.22) 1px, rgba(0,0,0,0.22) 3.5px
      );
      pointer-events:none;
    }
    .vm-sheen {
      position:absolute; inset:0; border-radius:50%;
      background:conic-gradient(
        from 20deg, transparent 0deg, rgba(255,240,215,0.13) 36deg, transparent 75deg,
        transparent 180deg, rgba(255,240,215,0.11) 218deg, transparent 258deg
      );
      pointer-events:none;
    }
    .vm-label {
      width:86px; height:86px; border-radius:50%; border:2.5px solid #f5d08a;
      display:flex; flex-direction:column; align-items:center; justify-content:center;
      text-align:center; padding:6px; position:relative; z-index:2;
      box-shadow:inset 0 0 12px rgba(0,0,0,0.28);
    }
    .vm-label-sub { font-family:var(--font-mono); font-size:7.5px; letter-spacing:0.08em; opacity:0.85; margin-bottom:2px; }
    .vm-label-title {
      font-family:var(--font-display); font-size:9.5px; font-weight:700; line-height:1.2;
      max-width:66px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;
    }
    .vm-label-artist {
      font-size:7.5px; opacity:0.8; max-width:62px;
      overflow:hidden; text-overflow:ellipsis; white-space:nowrap; margin-top:2px;
    }
    .vm-spindle {
      position:absolute; width:10px; height:10px; border-radius:50%;
      background:radial-gradient(circle at 35% 35%, #f5e6c8, #8c7a5b 70%, #3d3324 100%);
      box-shadow:0 1px 3px rgba(0,0,0,0.65);
    }
    .vm-tonearm-base {
      position:absolute; right:14px; top:24px; width:44px; height:44px; border-radius:50%;
      background:radial-gradient(circle at 35% 35%, #665f59, #292524 72%, #141211 100%);
      border:2px solid #8c7961; box-shadow:0 6px 14px rgba(0,0,0,0.6); z-index:5;
    }
    .vm-tonearm-pivot {
      position:absolute; left:50%; top:50%; transform:translate(-50%, -50%);
      width:18px; height:18px; border-radius:50%;
      background:radial-gradient(circle at 30% 30%, #e7d7bc, #7c6a50);
    }
    .vm-tonearm {
      position:absolute; left:50%; top:50%; width:0; height:0;
      transform-origin:0 0; will-change:transform;
    }
    .vm-arm-counterweight {
      position:absolute; left:-7px; top:-28px; width:14px; height:20px; border-radius:4px;
      background:linear-gradient(90deg, #4b4540, #a89984, #3d3732); box-shadow:0 2px 6px rgba(0,0,0,0.5);
    }
    .vm-arm-tube {
      position:absolute; left:-2.5px; top:0; width:5px; height:152px; border-radius:3px;
      background:linear-gradient(90deg, #8a7e6e, #f1e6d2, #6f6457); box-shadow:2px 4px 8px rgba(0,0,0,0.45);
    }
    .vm-arm-headshell {
      position:absolute; left:-8px; top:146px; width:16px; height:28px; border-radius:3px 3px 5px 5px;
      background:linear-gradient(180deg, #2b2725, #141211); border:1px solid #a89272;
      transform:rotate(16deg); box-shadow:2px 5px 10px rgba(0,0,0,0.6);
    }
    .vm-arm-stylus {
      position:absolute; left:50%; bottom:4px; transform:translateX(-50%);
      width:4px; height:6px; border-radius:2px; background:#f59e0b;
    }
    .vm-power-led {
      position:absolute; right:16px; bottom:34px; width:8px; height:8px; border-radius:50%;
      background:#443b34; border:1px solid rgba(255,255,255,0.16); transition:all 0.25s;
    }
    .vm-power-led.on { background:#f59e0b; box-shadow:0 0 10px #f59e0b, 0 0 4px #fde68a; }
    .vm-brand-plate {
      position:absolute; right:12px; bottom:10px; font-family:var(--font-mono);
      font-size:9px; letter-spacing:0.12em; color:#c8b290; opacity:0.72;
    }

    .vm-deck-right { display:flex; flex-direction:column; gap:12px; min-width:0; }
    .vm-now-badge { display:flex; align-items:center; gap:8px; flex-wrap:wrap; font-size:11.5px; color:#d6c5ad; }
    .vm-dot { width:8px; height:8px; border-radius:50%; background:#78716c; }
    .vm-dot.playing { background:#f59e0b; box-shadow:0 0 10px #f59e0b; }
    .vm-album-pill {
      padding:2px 9px; border-radius:999px; background:rgba(245,208,138,0.14);
      border:1px solid rgba(245,208,138,0.28); color:#f6d594; font-size:11px;
    }
    .vm-track-title {
      font-family:var(--font-display); font-size:22px; font-weight:700; color:#fffaf2;
      line-height:1.3; word-break:break-word;
    }
    .vm-track-artist { font-size:13px; color:#cbbba6; }
    .vm-range { width:100%; accent-color:#e07a3f; cursor:pointer; height:5px; }
    .vm-time-row { display:flex; justify-content:space-between; font-family:var(--font-mono); font-size:11px; color:#b7a58e; margin-top:4px; }
    .vm-controls { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
    .vm-btn {
      border:1px solid rgba(245,215,168,0.22); background:rgba(255,255,255,0.08); color:#faf3e8;
      padding:7px 14px; border-radius:10px; font-size:13px; cursor:pointer; font-family:inherit; transition:all 0.16s;
    }
    .vm-btn:hover { background:rgba(255,255,255,0.16); border-color:rgba(245,215,168,0.45); }
    .vm-btn-play {
      background:linear-gradient(135deg, #c84b31, #d97706); border-color:#f59e0b; color:#fff;
      font-weight:700; padding:8px 20px; box-shadow:0 4px 16px rgba(200,75,49,0.38);
    }
    .vm-btn-play:hover { filter:brightness(1.08); }
    .vm-btn-sm { padding:6px 11px; font-size:12px; }
    .vm-aux-row {
      display:flex; align-items:center; gap:12px; flex-wrap:wrap;
      padding-top:8px; border-top:1px solid rgba(255,232,198,0.12);
    }
    .vm-chip-btn {
      border:1px solid rgba(255,232,198,0.18); background:rgba(255,255,255,0.06); color:#d6c5ad;
      padding:4px 10px; border-radius:999px; font-size:11.5px; cursor:pointer; font-family:inherit; transition:all 0.15s;
    }
    .vm-chip-btn.active { background:rgba(245,158,11,0.22); border-color:rgba(246,213,148,0.48); color:#fde68a; }
    .vm-vol-wrap { display:flex; align-items:center; gap:6px; font-size:13px; }
    .vm-vol-range { width:96px; accent-color:#f59e0b; cursor:pointer; }

    /* Track List & Dropzone */
    .vm-drop {
      border:1.5px dashed var(--border-strong); border-radius:10px; padding:12px 14px;
      background:var(--surface-warm); color:var(--ink-2); font-size:12.5px; text-align:center;
      cursor:pointer; transition:all 0.15s;
    }
    .vm-drop:hover, .vm-drop.dragover { border-color:var(--accent); background:var(--accent-soft); color:var(--accent); }
    .vm-track-list { display:flex; flex-direction:column; gap:7px; max-height:420px; overflow-y:auto; }
    .vm-track-row {
      display:flex; align-items:center; justify-content:space-between; gap:10px;
      padding:9px 11px; border-radius:10px; border:1px solid var(--border);
      background:var(--surface-warm); cursor:pointer; transition:all 0.15s;
    }
    .vm-track-row:hover { border-color:var(--accent); background:#fff; }
    .vm-track-row.active { border-color:#d97706; background:#fff9ed; box-shadow:0 2px 10px rgba(217,119,6,0.12); }
    .vm-track-disc-dot {
      width:28px; height:28px; border-radius:50%;
      background:radial-gradient(circle, #c84b31 0%, #c84b31 28%, #1c1917 30%, #292524 100%);
      flex-shrink:0; display:flex; align-items:center; justify-content:center; color:#fff; font-size:10px;
    }
    .vm-track-row.playing .vm-track-disc-dot { animation:vmSpin 3.6s linear infinite; }
    @keyframes vmSpin { from { transform:rotate(0deg); } to { transform:rotate(360deg); } }

    .vm-link-grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(260px, 1fr)); gap:12px; }
    .vm-link-card {
      background:var(--surface); border:1px solid var(--border); border-radius:var(--radius);
      padding:13px 15px; display:flex; flex-direction:column; gap:7px; box-shadow:var(--shadow-xs);
    }
    .vm-empty { text-align:center; padding:22px 12px; color:var(--ink-3); font-size:12.5px; }

    /* Persistent Floating Mini Vinyl Bar */
    .vm-mini-bar {
      position:fixed; right:22px; bottom:20px; z-index:10050;
      display:flex; align-items:center; gap:11px; padding:8px 12px 8px 9px; border-radius:999px;
      background:linear-gradient(135deg, rgba(35,24,18,0.94), rgba(22,17,15,0.94));
      backdrop-filter:blur(14px); border:1px solid rgba(246,213,148,0.32);
      box-shadow:0 14px 36px rgba(0,0,0,0.42); color:#faf3e8; max-width:340px;
      opacity:0; transform:translateY(18px); pointer-events:none;
      transition:opacity 0.25s ease, transform 0.25s ease;
    }
    .vm-mini-bar.open { opacity:1; transform:translateY(0); pointer-events:auto; }
    .vm-mini-disc-wrap { cursor:pointer; flex-shrink:0; }
    .vm-mini-disc {
      width:38px; height:38px; border-radius:50%;
      background:radial-gradient(circle, #18181b 45%, #27272a 75%, #09090b 100%);
      border:1px solid rgba(255,255,255,0.14); display:flex; align-items:center; justify-content:center;
      will-change:transform;
    }
    .vm-mini-label { width:14px; height:14px; border-radius:50%; border:1.5px solid #f5d08a; }
    .vm-mini-info { min-width:0; flex:1; cursor:pointer; }
    .vm-mini-title { font-size:12.5px; font-weight:700; color:#fffaf2; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .vm-mini-sub { font-size:11px; color:#c8b69e; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .vm-mini-actions { display:flex; align-items:center; gap:4px; flex-shrink:0; }
    .vm-mini-btn {
      width:28px; height:28px; border-radius:50%; border:1px solid rgba(255,232,198,0.2);
      background:rgba(255,255,255,0.08); color:#fff; font-size:12px; cursor:pointer;
      display:inline-flex; align-items:center; justify-content:center; transition:all 0.15s;
    }
    .vm-mini-btn:hover { background:rgba(245,158,11,0.35); border-color:#f59e0b; }
    .vm-mini-close:hover { background:rgba(200,75,49,0.7); border-color:#f87171; }
  `;
  document.head.appendChild(style);
}

// Module-scoped persistent audio + turntable physics engine (survives Hub unmount so music never drops)
class VinylEngine {
  constructor() {
    this.audio = new Audio();
    this.audio.preload = 'metadata';
    this.audio.crossOrigin = 'anonymous';
    this.audio.volume = 0.8;

    this.playlist = [];
    this.currentIndex = -1;
    this.isPlaying = false;
    this.loopMode = 'list'; // list | one | shuffle
    this.crackleEnabled = true;
    this.volume = 0.8;

    this.angleDeg = 0;
    this.currentRpm = 0;
    this.targetRpm = 0;
    this.armAngleDeg = -2;
    this.lastFrameTs = 0;

    this.demoMode = false;
    this.demoDuration = 48;
    this.demoElapsed = 0;
    this.demoTimer = null;

    this.audioCtx = null;
    this.crackleGain = null;
    this.crackleNode = null;

    this.hubMounted = false;
    this.onStateChange = null;
    this.lastCtx = null;
    this.miniEl = null;
    this.rafId = null;

    this.bindAudioEvents();
  }

  bindAudioEvents() {
    this.audio.addEventListener('ended', () => {
      if (this.loopMode === 'one') {
        this.audio.currentTime = 0;
        this.audio.play().catch(() => {});
      } else {
        this.next(true);
      }
    });
    this.audio.addEventListener('play', () => {
      this.isPlaying = true;
      this.targetRpm = 33.33;
      this.syncCrackle();
      this.notify();
    });
    this.audio.addEventListener('pause', () => {
      if (!this.demoMode) {
        this.isPlaying = false;
        this.targetRpm = 0;
        this.syncCrackle();
        this.notify();
      }
    });
    this.audio.addEventListener('timeupdate', () => this.syncProgressDom());
    this.audio.addEventListener('loadedmetadata', () => this.syncProgressDom());
    this.audio.addEventListener('error', () => {
      if (this.currentTrack && !this.currentTrack.isDemo) {
        this.isPlaying = false;
        this.targetRpm = 0;
        this.syncCrackle();
        this.notify();
        this.lastCtx?.toast?.(`无法播放「${this.currentTrack.title}」，请检查音频格式或链接`);
      }
    });
  }

  get currentTrack() {
    if (this.currentIndex < 0 || this.currentIndex >= this.playlist.length) return null;
    return this.playlist[this.currentIndex];
  }

  setPlaylist(tracks) {
    const prevId = this.currentTrack?.id || '';
    const keepDemo = this.demoMode ? this.playlist.find((t) => t.isDemo) : null;
    this.playlist = keepDemo ? [keepDemo, ...tracks] : [...tracks];
    if (prevId) {
      const idx = this.playlist.findIndex((t) => t.id === prevId);
      if (idx >= 0) {
        this.currentIndex = idx;
        return;
      }
    }
    if (!this.playlist.length) {
      this.currentIndex = -1;
    } else if (this.currentIndex < 0 || this.currentIndex >= this.playlist.length) {
      this.currentIndex = 0;
    }
  }

  ensureAudioCtx() {
    if (!this.audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      this.audioCtx = new Ctx();
    }
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  syncCrackle() {
    if (!this.isPlaying || !this.crackleEnabled) {
      if (this.crackleGain && this.audioCtx) {
        this.crackleGain.gain.setTargetAtTime(0, this.audioCtx.currentTime, 0.08);
      }
      return;
    }
    const ctx = this.ensureAudioCtx();
    if (!ctx) return;
    if (!this.crackleNode) {
      const sr = ctx.sampleRate;
      const len = sr * 3;
      const buf = ctx.createBuffer(1, len, sr);
      const data = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.950 * b2 + w * 0.048;
        let sample = (b0 + b1 + b2) * 0.07;
        if (Math.random() < 0.00038) sample += (Math.random() * 2 - 1) * 0.55;
        data[i] = sample;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1850;
      filter.Q.value = 0.65;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start();
      this.crackleNode = src;
      this.crackleGain = gain;
    }
    this.crackleGain.gain.setTargetAtTime(0.075 * this.volume, ctx.currentTime, 0.15);
  }

  stopDemo() {
    this.demoMode = false;
    if (this.demoTimer) {
      clearInterval(this.demoTimer);
      this.demoTimer = null;
    }
  }

  playDemoTrack() {
    this.audio.pause();
    this.stopDemo();
    const demoTrack = {
      id: 'demo://lofi-warm',
      title: '午夜黑胶 · 暖调和弦试听',
      artist: 'WorkPlatform Analog Demo',
      album: '内置试听唱片',
      src: '',
      isDemo: true,
      vinylColor: '#9a5b13'
    };
    if (!this.playlist.some((t) => t.id === demoTrack.id)) {
      this.playlist = [demoTrack, ...this.playlist];
    }
    this.currentIndex = this.playlist.findIndex((t) => t.id === demoTrack.id);
    this.demoMode = true;
    this.demoElapsed = 0;
    this.isPlaying = true;
    this.targetRpm = 33.33;
    this.syncCrackle();
    this.playDemoChord(0);
    let step = 1;
    this.demoTimer = setInterval(() => {
      if (!this.demoMode || !this.isPlaying) return;
      this.playDemoChord(step++);
    }, 2400);
    this.notify();
  }

  playDemoChord(step) {
    const ctx = this.ensureAudioCtx();
    if (!ctx) return;
    const chords = [
      [174.61, 220.0, 261.63, 329.63],
      [164.81, 196.0, 246.94, 293.66],
      [146.83, 174.61, 220.0, 261.63],
      [130.81, 196.0, 246.94, 329.63]
    ];
    const notes = chords[step % chords.length];
    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(Math.max(0.001, 0.08 * this.volume), now + 0.14);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 2.3);
    master.connect(ctx.destination);
    for (const freq of notes) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.connect(master);
      osc.start(now);
      osc.stop(now + 2.35);
    }
  }

  playIndex(idx) {
    if (!this.playlist.length) {
      this.playDemoTrack();
      return;
    }
    const wrapped = ((idx % this.playlist.length) + this.playlist.length) % this.playlist.length;
    const track = this.playlist[wrapped];
    if (!track) return;
    if (track.isDemo) {
      this.playDemoTrack();
      return;
    }
    this.stopDemo();
    this.currentIndex = wrapped;
    if (this.audio.src !== new URL(track.src, window.location.origin).href) {
      this.audio.src = track.src;
    }
    this.audio.volume = this.volume;
    this.audio.play().catch((err) => {
      this.lastCtx?.toast?.('播放失败：' + err.message);
    });
    this.isPlaying = true;
    this.targetRpm = 33.33;
    this.syncCrackle();
    this.notify();
  }

  playById(id) {
    const idx = this.playlist.findIndex((t) => t.id === id);
    if (idx >= 0) this.playIndex(idx);
  }

  togglePlay() {
    if (!this.currentTrack) {
      if (this.playlist.length) this.playIndex(0);
      else this.playDemoTrack();
      return;
    }
    if (this.demoMode) {
      this.isPlaying = !this.isPlaying;
      this.targetRpm = this.isPlaying ? 33.33 : 0;
      if (this.isPlaying) this.playDemoChord(Math.floor(this.demoElapsed / 2.4));
      this.syncCrackle();
      this.notify();
      return;
    }
    if (this.isPlaying) {
      this.audio.pause();
    } else {
      if (!this.audio.src && this.currentTrack.src) this.audio.src = this.currentTrack.src;
      this.audio.play().catch(() => {});
    }
  }

  stopAndHide() {
    this.stopDemo();
    this.audio.pause();
    this.audio.currentTime = 0;
    this.isPlaying = false;
    this.targetRpm = 0;
    this.currentIndex = -1;
    this.syncCrackle();
    this.notify();
  }

  next(auto = false) {
    if (!this.playlist.length) return;
    if (this.loopMode === 'shuffle' && this.playlist.length > 1) {
      let nextIdx = this.currentIndex;
      while (nextIdx === this.currentIndex) nextIdx = Math.floor(Math.random() * this.playlist.length);
      this.playIndex(nextIdx);
      return;
    }
    if (auto && this.loopMode === 'one') {
      this.playIndex(this.currentIndex);
      return;
    }
    this.playIndex((this.currentIndex + 1) % this.playlist.length);
  }

  prev() {
    if (!this.playlist.length) return;
    if (!this.demoMode && this.audio.currentTime > 3) {
      this.audio.currentTime = 0;
      return;
    }
    this.playIndex((this.currentIndex - 1 + this.playlist.length) % this.playlist.length);
  }

  seekRatio(ratio) {
    const r = Math.max(0, Math.min(1, Number(ratio) || 0));
    if (this.demoMode) {
      this.demoElapsed = r * this.demoDuration;
      this.syncProgressDom();
      return;
    }
    if (Number.isFinite(this.audio.duration) && this.audio.duration > 0) {
      this.audio.currentTime = r * this.audio.duration;
      this.syncProgressDom();
    }
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, Number(val)));
    this.audio.volume = this.volume;
    this.syncCrackle();
  }

  toggleCrackle() {
    this.crackleEnabled = !this.crackleEnabled;
    this.syncCrackle();
    this.notify();
  }

  cycleLoopMode() {
    if (this.loopMode === 'list') this.loopMode = 'one';
    else if (this.loopMode === 'one') this.loopMode = 'shuffle';
    else this.loopMode = 'list';
    this.notify();
  }

  getProgress() {
    if (this.demoMode) {
      return { cur: this.demoElapsed, dur: this.demoDuration, ratio: this.demoElapsed / this.demoDuration };
    }
    const dur = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
    const cur = Number.isFinite(this.audio.currentTime) ? this.audio.currentTime : 0;
    return { cur, dur, ratio: dur > 0 ? cur / dur : 0 };
  }

  syncProgressDom() {
    const prog = this.getProgress();
    const seek = document.getElementById('vm-seek');
    const curEl = document.getElementById('vm-cur-time');
    const durEl = document.getElementById('vm-dur-time');
    if (seek) seek.value = String(Math.round(prog.ratio * 1000));
    if (curEl) curEl.textContent = fmtTime(prog.cur);
    if (durEl) durEl.textContent = fmtTime(prog.dur);
  }

  notify() {
    if (typeof this.onStateChange === 'function') {
      this.onStateChange();
    }
    this.syncMiniBar();
    this.ensureLoop();
  }

  syncMiniBar() {
    const track = this.currentTrack;
    const show = Boolean(track && !this.hubMounted);
    if (!show) {
      if (this.miniEl) this.miniEl.classList.remove('open');
      return;
    }
    ensureStyles();
    if (!this.miniEl) {
      const el = document.createElement('div');
      el.id = 'vm-mini-bar';
      el.className = 'vm-mini-bar';
      el.addEventListener('click', (ev) => {
        const btn = ev.target.closest('[data-mini-act]');
        if (!btn) return;
        const act = btn.dataset.miniAct;
        if (act === 'toggle') this.togglePlay();
        else if (act === 'next') this.next(false);
        else if (act === 'close') this.stopAndHide();
        else if (act === 'jump') {
          if (this.lastCtx?.mountMode === 'personalTab' && typeof window.openPersonalPluginTab === 'function') {
            window.openPersonalPluginTab(this.lastCtx.plugin.id);
          } else if (this.lastCtx?.plugin?.categoryDir) {
            this.lastCtx.selectCategory(this.lastCtx.plugin.categoryDir);
          } else if (typeof window.openPersonalPluginTab === 'function') {
            window.openPersonalPluginTab('vinyl-music');
          }
        }
      });
      document.body.appendChild(el);
      this.miniEl = el;
    }

    const esc = this.lastCtx?.escapeHtml || ((s) => String(s ?? ''));
    const palette = track.vinylColor
      ? { bg: track.vinylColor, ring: '#f5d08a' }
      : hashColor(track.title);

    this.miniEl.innerHTML = `
      <div class="vm-mini-disc-wrap" data-mini-act="jump" title="回到黑胶音乐馆">
        <div class="vm-mini-disc" id="vm-mini-disc" style="transform:rotate(${this.angleDeg.toFixed(2)}deg)">
          <div class="vm-mini-label" style="background:${palette.bg};border-color:${palette.ring};"></div>
        </div>
      </div>
      <div class="vm-mini-info" data-mini-act="jump" title="点击打开黑胶音乐馆">
        <div class="vm-mini-title">${esc(track.title)}</div>
        <div class="vm-mini-sub">${esc(track.artist || track.album || '黑胶播放中')}</div>
      </div>
      <div class="vm-mini-actions">
        <button class="vm-mini-btn" data-mini-act="toggle" title="播放/暂停">${this.isPlaying ? '⏸' : '▶'}</button>
        <button class="vm-mini-btn" data-mini-act="next" title="下一首">⏭</button>
        <button class="vm-mini-btn vm-mini-close" data-mini-act="close" title="停止并关闭">✕</button>
      </div>
    `;
    this.miniEl.classList.add('open');
  }

  ensureLoop() {
    if (this.rafId !== null) return;
    this.lastFrameTs = 0;
    const tick = (ts) => {
      const dt = this.lastFrameTs ? Math.min(0.05, (ts - this.lastFrameTs) / 1000) : 0.016;
      this.lastFrameTs = ts;

      if (this.demoMode && this.isPlaying) {
        this.demoElapsed += dt;
        if (this.demoElapsed >= this.demoDuration) this.demoElapsed = 0;
        this.syncProgressDom();
      }

      const accel = this.targetRpm > this.currentRpm ? 4.2 : 2.8;
      this.currentRpm += (this.targetRpm - this.currentRpm) * (1 - Math.exp(-accel * dt));
      if (this.currentRpm < 0.05 && this.targetRpm === 0) this.currentRpm = 0;
      if (this.currentRpm > 0) {
        this.angleDeg = (this.angleDeg + (this.currentRpm / 60) * 360 * dt) % 360;
      }

      const prog = this.getProgress();
      const targetArm = this.isPlaying ? (18 + prog.ratio * 16) : -2;
      this.armAngleDeg += (targetArm - this.armAngleDeg) * (1 - Math.exp(-6.5 * dt));

      const disc = document.getElementById('vm-disc');
      const arm = document.getElementById('vm-arm');
      if (disc) disc.style.transform = `rotate(${this.angleDeg.toFixed(2)}deg)`;
      if (arm) arm.style.transform = `rotate(${this.armAngleDeg.toFixed(2)}deg)`;

      const miniDisc = document.getElementById('vm-mini-disc');
      if (miniDisc) miniDisc.style.transform = `rotate(${this.angleDeg.toFixed(2)}deg)`;

      const armMoving = Math.abs(targetArm - this.armAngleDeg) > 0.15;
      const stillActive = this.isPlaying || this.currentRpm > 0.05 || armMoving;
      if (stillActive) {
        this.rafId = requestAnimationFrame(tick);
      } else {
        this.armAngleDeg = targetArm;
        if (arm) arm.style.transform = `rotate(${this.armAngleDeg.toFixed(2)}deg)`;
        this.rafId = null;
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }
}

const engine = new VinylEngine();

export async function mount(container, ctx) {
  ensureStyles();
  const esc = ctx.escapeHtml;
  const API = ctx.plugin.baseApiUrl;

  let data = ctx.getCachedHubData?.(ctx.plugin.id) || null;
  let selectedAlbum = 'ALL';
  let searchQuery = '';
  let destroyed = false;

  engine.lastCtx = ctx;
  engine.hubMounted = true;
  engine.syncMiniBar();

  function getFilteredTracks() {
    const list = data?.tracks || [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((t) => {
      if (selectedAlbum === '__UNCAT__' && t.album) return false;
      if (selectedAlbum !== 'ALL' && selectedAlbum !== '__UNCAT__' && t.album !== selectedAlbum) return false;
      if (q) {
        const hay = `${t.title} ${t.artist} ${t.album} ${t.caption}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function syncPlaylist() {
    const localTracks = getFilteredTracks().map((t) => ({
      id: t.relPath,
      relPath: t.relPath,
      title: t.title,
      artist: t.artist || '',
      album: t.album || '',
      vinylColor: t.vinylColor || '',
      src: `${API}/stream?path=${encodeURIComponent(t.relPath)}`,
      isDemo: false
    }));
    const directLinks = (data?.links || [])
      .filter((l) => isDirectAudioUrl(l.url))
      .map((l) => ({
        id: l.id,
        relPath: '',
        title: l.title,
        artist: l.artist || '',
        album: '在线音频直链',
        vinylColor: '',
        src: l.url,
        isDemo: false
      }));
    engine.setPlaylist([...localTracks, ...directLinks]);
  }

  async function loadOverview(force = false) {
    if (!data) {
      container.innerHTML = ctx.renderLoadingSkeleton(`正在加载「${ctx.plugin.name}」...`);
    }
    const fresh = await ctx.api(`${API}/overview${force ? '?force=1' : ''}`);
    data = fresh;
    ctx.setCachedHubData?.(ctx.plugin.id, fresh);
    syncPlaylist();
    if (!destroyed) render();
  }

  function toggleTaskBoard(showTasks) {
    window.__pluginHubTaskMode = window.__pluginHubTaskMode || {};
    window.__pluginHubTaskMode[ctx.plugin.id] = Boolean(showTasks);
    const taskBoardEl = document.getElementById('task-board-section');
    if (taskBoardEl) taskBoardEl.style.display = showTasks ? 'block' : 'none';
    if (showTasks) {
      window.renderParentFilter?.();
      window.renderTasksBoard?.();
    }
    render();
  }

  async function uploadFiles(fileList) {
    if (!fileList || !fileList.length) return;
    const album = selectedAlbum !== 'ALL' && selectedAlbum !== '__UNCAT__' ? selectedAlbum : '';
    ctx.toast(`正在上传 ${fileList.length} 首音乐...`);
    let latest = null;
    for (const file of fileList) {
      const qs = `filename=${encodeURIComponent(file.name)}${album ? '&album=' + encodeURIComponent(album) : ''}`;
      const resp = await fetch(`${API}/upload?${qs}`, { method: 'POST', body: file });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        ctx.toast(`上传 ${file.name} 失败：${err.error || resp.status}`);
      } else {
        latest = await resp.json();
      }
    }
    if (latest) {
      data = { tracks: latest.tracks, albums: latest.albums, links: latest.links, dir: latest.dir };
      ctx.setCachedHubData?.(ctx.plugin.id, data);
      syncPlaylist();
      if (!destroyed) render();
      ctx.toast('音乐已上传到黑胶唱片库！');
    }
  }

  function renderDeckHtml() {
    const track = engine.currentTrack;
    const palette = track?.vinylColor
      ? { bg: track.vinylColor, ring: '#f5d08a', text: '#fff8eb' }
      : hashColor(track?.title || 'WorkPlatform');
    const loopMeta = engine.loopMode === 'one'
      ? { icon: '🔂', label: '单曲循环' }
      : (engine.loopMode === 'shuffle' ? { icon: '🔀', label: '随机播放' } : { icon: '🔁', label: '列表循环' });

    return `
      <div class="vm-deck">
        <div class="vm-platter-well">
          <div class="vm-strobe-dots"></div>
          <div class="vm-disc" id="vm-disc" data-act="toggle-play" title="点击唱盘播放/暂停" style="transform:rotate(${engine.angleDeg.toFixed(2)}deg)">
            <div class="vm-grooves"></div>
            <div class="vm-sheen"></div>
            <div class="vm-label" style="background:${palette.bg};border-color:${palette.ring};color:${palette.text};">
              <div class="vm-label-sub">33⅓ RPM</div>
              <div class="vm-label-title">${esc(track ? track.title : '等待放入唱片')}</div>
              <div class="vm-label-artist">${esc(track ? (track.artist || track.album || 'PERSONAL VINYL') : 'WORKPLATFORM')}</div>
              <div class="vm-spindle"></div>
            </div>
          </div>

          <div class="vm-tonearm-base">
            <div class="vm-tonearm-pivot"></div>
            <div class="vm-tonearm" id="vm-arm" style="transform:rotate(${engine.armAngleDeg.toFixed(2)}deg)">
              <div class="vm-arm-counterweight"></div>
              <div class="vm-arm-tube"></div>
              <div class="vm-arm-headshell"><div class="vm-arm-stylus"></div></div>
            </div>
          </div>

          <div class="vm-power-led ${engine.isPlaying ? 'on' : ''}"></div>
          <div class="vm-brand-plate">ATELIER · HI-FI 33⅓</div>
        </div>

        <div class="vm-deck-right">
          <div class="vm-now-badge">
            <span class="vm-dot ${engine.isPlaying ? 'playing' : ''}"></span>
            <span>${engine.isPlaying ? '正在播放 · 33⅓ RPM' : (track ? '已暂停' : '待机中')}</span>
            ${track?.album ? `<span class="vm-album-pill">💿 ${esc(track.album)}</span>` : ''}
          </div>
          <div class="vm-track-title">${esc(track ? track.title : '还没有选择唱片')}</div>
          <div class="vm-track-artist">${esc(track ? (track.artist || track.album || '本地黑胶藏馆') : '从右侧曲库点选歌曲，或点击下方「试听黑胶机」')}</div>

          <div>
            <input type="range" class="vm-range" id="vm-seek" data-input="seek" min="0" max="1000" value="0" />
            <div class="vm-time-row"><span id="vm-cur-time">0:00</span><span id="vm-dur-time">0:00</span></div>
          </div>

          <div class="vm-controls">
            <button class="vm-btn" data-act="prev" title="上一首">⏮</button>
            <button class="vm-btn vm-btn-play" data-act="toggle-play">${engine.isPlaying ? '⏸ 暂停' : '▶ 播放'}</button>
            <button class="vm-btn" data-act="next" title="下一首">⏭</button>
            <button class="vm-btn vm-btn-sm" data-act="loop">${loopMeta.icon} ${loopMeta.label}</button>
          </div>

          <div class="vm-aux-row">
            <button class="vm-chip-btn ${engine.crackleEnabled ? 'active' : ''}" data-act="crackle">✨ 黑胶底噪：${engine.crackleEnabled ? '开' : '关'}</button>
            <div class="vm-vol-wrap">
              <span>🔊</span>
              <input type="range" class="vm-vol-range" data-input="volume" min="0" max="1" step="0.02" value="${engine.volume}" />
            </div>
            ${!(data?.tracks || []).length ? `<button class="vm-chip-btn" data-act="demo">🎹 试听黑胶机</button>` : ''}
          </div>
        </div>
      </div>
    `;
  }

  function render() {
    if (!data || destroyed) return;
    const isPersonalTab = ctx.mountMode === 'personalTab';
    const showTasks = !isPersonalTab && Boolean(window.__pluginHubTaskMode?.[ctx.plugin.id]);
    const allTracks = data.tracks || [];
    const albums = data.albums || [];
    const links = data.links || [];
    const filtered = getFilteredTracks();
    const uncatCount = allTracks.filter((x) => !x.album).length;
    const curId = engine.currentTrack?.id || '';
    const activeAlbumLabel = selectedAlbum === 'ALL'
      ? 'music/'
      : (selectedAlbum === '__UNCAT__' ? 'music/（未分类）' : `music/${selectedAlbum}/`);

    container.innerHTML = `
      <div class="vm-shell">
        <div class="vm-bar">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="font-family:var(--font-display);font-size:15px;">🎵 黑胶音乐馆</strong>
            <span class="id-badge">本地 ${allTracks.length} 首 · 链接 ${links.length} 条</span>
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            ${!isPersonalTab ? `
              <button class="btn btn-sm ${!showTasks ? 'btn-primary' : ''}" data-act="mode-hub">💿 黑胶唱片机</button>
              <button class="btn btn-sm ${showTasks ? 'btn-primary' : ''}" data-act="mode-tasks">📋 原任务看板</button>
            ` : ''}
            <button class="btn btn-sm" data-act="open-dir">📁 打开音乐目录</button>
            <button class="btn btn-sm" data-act="refresh">🔄 重新扫描</button>
          </div>
        </div>

        ${!showTasks ? `
          <div class="vm-layout">
            <div id="vm-deck-slot">${renderDeckHtml()}</div>

            <div class="vm-card" style="display:flex;flex-direction:column;gap:10px;">
              <div class="vm-card-head" style="margin-bottom:0;">
                <span>💿 本地黑胶唱片库 (${filtered.length} / ${allTracks.length})</span>
                <div style="display:flex;gap:6px;">
                  <button class="btn btn-xs" data-act="new-album">＋ 新建歌单</button>
                  <button class="btn btn-xs btn-primary" data-act="pick-upload">⬆ 上传音乐</button>
                  <input type="file" id="vm-file-input" multiple accept="audio/*,.mp3,.flac,.wav,.m4a,.ogg,.aac,.opus" style="display:none;" />
                </div>
              </div>

              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <span class="parent-chip ${selectedAlbum === 'ALL' ? 'active' : ''}" data-act="album" data-val="ALL">全部 (${allTracks.length})</span>
                <span class="parent-chip ${selectedAlbum === '__UNCAT__' ? 'active' : ''}" data-act="album" data-val="__UNCAT__">未分类 (${uncatCount})</span>
                ${albums.map((al) => {
                  const cnt = allTracks.filter((x) => x.album === al).length;
                  return `<span class="parent-chip ${selectedAlbum === al ? 'active' : ''}" data-act="album" data-val="${esc(al)}">📂 ${esc(al)} (${cnt})</span>`;
                }).join('')}
              </div>

              <input class="input" id="vm-search" data-input="search" value="${esc(searchQuery)}" placeholder="🔍 搜索歌名、歌手或备注..." />

              <div class="vm-drop" id="vm-dropzone" data-act="pick-upload">
                🎵 拖拽音频文件（MP3 / FLAC / WAV / M4A / OGG）到此处上传至 <code>00_个人看板/${esc(activeAlbumLabel)}</code>
              </div>

              <div class="vm-track-list" id="vm-track-list">
                ${filtered.length ? filtered.map((tr) => {
                  const active = curId === tr.relPath;
                  return `
                    <div class="vm-track-row ${active ? 'active' : ''} ${active && engine.isPlaying ? 'playing' : ''}" data-act="play-track" data-id="${esc(tr.relPath)}">
                      <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">
                        <div class="vm-track-disc-dot">${active && engine.isPlaying ? '❚❚' : '▶'}</div>
                        <div style="min-width:0;flex:1;">
                          <div style="font-weight:600;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(tr.title)}</div>
                          <div style="font-size:11.5px;color:var(--ink-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                            ${esc(tr.artist || '未知歌手')}${tr.album ? ` · 📂 ${esc(tr.album)}` : ''} · ${esc((tr.ext || '').toUpperCase().replace('.', ''))} · ${(tr.size / 1024 / 1024).toFixed(1)}MB
                          </div>
                        </div>
                      </div>
                      <div style="display:flex;gap:4px;flex-shrink:0;">
                        <button class="btn btn-xs btn-ghost" data-act="edit-track" data-id="${esc(tr.relPath)}" title="编辑歌名与歌手">✏️</button>
                        <button class="btn btn-xs btn-ghost" data-act="del-track" data-id="${esc(tr.relPath)}" title="删除">删除</button>
                      </div>
                    </div>
                  `;
                }).join('') : '<div class="vm-empty">暂无本地音乐，拖拽 MP3 / FLAC / WAV 进来，或点左侧「🎹 试听黑胶机」立即体验！</div>'}
              </div>
            </div>
          </div>

          <div class="vm-card">
            <div class="vm-card-head">
              <span>🌐 外部音乐 / 歌单链接收藏 (${links.length})</span>
              <span style="font-size:11.5px;color:var(--ink-3);font-weight:400;">支持网易云 / QQ音乐 / Spotify / B站，音频直链可直接上黑胶机播放</span>
            </div>
            <div style="display:grid;grid-template-columns:1.2fr 0.9fr 1.6fr 1fr auto;gap:8px;margin-bottom:12px;">
              <input class="input" id="vm-link-title" placeholder="歌名 / 歌单名称 *" />
              <input class="input" id="vm-link-artist" placeholder="歌手 / 创作者" />
              <input class="input" id="vm-link-url" placeholder="链接地址 https://..." />
              <input class="input" id="vm-link-note" placeholder="喜欢的理由 / 氛围备注" />
              <button class="btn btn-primary" data-act="add-link">＋ 收藏链接</button>
            </div>
            ${links.length ? `
              <div class="vm-link-grid">
                ${links.map((l) => {
                  const direct = isDirectAudioUrl(l.url);
                  const host = extractHost(l.url);
                  return `
                    <div class="vm-link-card" style="border-top:3px solid ${direct ? '#d97706' : '#255c99'};">
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                        <span class="id-badge">${direct ? '💿 直链可播' : '🎵 音乐链接'}${host ? ` · ${esc(host)}` : ''}</span>
                        <button class="btn btn-xs btn-ghost" data-act="del-link" data-id="${esc(l.id)}">删除</button>
                      </div>
                      <div style="font-weight:700;font-size:15px;">${esc(l.title)}</div>
                      ${l.artist ? `<div style="font-size:12px;color:var(--ink-3);">${esc(l.artist)}</div>` : ''}
                      ${l.note ? `<div style="font-size:12.5px;color:var(--ink-2);line-height:1.5;">${esc(l.note)}</div>` : ''}
                      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:auto;padding-top:8px;border-top:1px solid var(--border);">
                        <div style="display:flex;gap:6px;">
                          ${direct ? `<button class="btn btn-xs btn-primary" data-act="play-track" data-id="${esc(l.id)}">▶ 黑胶播放</button>` : ''}
                          ${l.url ? `<a class="btn btn-xs btn-cobalt" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">↗ 打开链接</a>` : ''}
                        </div>
                        <span style="font-size:11px;color:var(--ink-3);font-family:var(--font-mono);">${esc(String(l.createdAt || '').slice(0, 10))}</span>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            ` : '<div class="vm-empty">暂无外部音乐链接</div>'}
          </div>
        ` : ''}
      </div>
    `;

    engine.syncProgressDom();

    // Wire file input & drag-drop on current DOM
    const fileInput = container.querySelector('#vm-file-input');
    if (fileInput) {
      fileInput.onchange = () => uploadFiles(fileInput.files);
    }
    const dropzone = container.querySelector('#vm-dropzone');
    if (dropzone) {
      dropzone.ondragover = (e) => { e.preventDefault(); dropzone.classList.add('dragover'); };
      dropzone.ondragleave = () => dropzone.classList.remove('dragover');
      dropzone.ondrop = (e) => {
        e.preventDefault();
        dropzone.classList.remove('dragover');
        uploadFiles(e.dataTransfer.files);
      };
    }
  }

  // Container event delegation (click & input)
  container.onclick = async (ev) => {
    const el = ev.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    if (act === 'mode-hub') toggleTaskBoard(false);
    else if (act === 'mode-tasks') toggleTaskBoard(true);
    else if (act === 'refresh') {
      await loadOverview(true);
      ctx.toast('已重新扫描本地音乐目录');
    } else if (act === 'open-dir') {
      const res = await ctx.api(`${API}/open-dir`, { method: 'POST' });
      ctx.toast(`已打开 ${res.path}`);
    } else if (act === 'toggle-play') engine.togglePlay();
    else if (act === 'prev') engine.prev();
    else if (act === 'next') engine.next(false);
    else if (act === 'loop') engine.cycleLoopMode();
    else if (act === 'crackle') engine.toggleCrackle();
    else if (act === 'demo') engine.playDemoTrack();
    else if (act === 'pick-upload') container.querySelector('#vm-file-input')?.click();
    else if (act === 'album') {
      selectedAlbum = el.dataset.val || 'ALL';
      syncPlaylist();
      render();
    } else if (act === 'new-album') {
      const name = prompt('请输入新的歌单/专辑文件夹名称（如：深夜专注、华语经典、电影原声）：', '');
      if (!name || !name.trim()) return;
      const res = await ctx.api(`${API}/albums`, { method: 'POST', body: JSON.stringify({ name: name.trim() }) });
      data = { tracks: res.tracks, albums: res.albums, links: res.links, dir: res.dir };
      selectedAlbum = res.name;
      ctx.setCachedHubData?.(ctx.plugin.id, data);
      syncPlaylist();
      render();
      ctx.toast(`已创建歌单：${res.name}`);
    } else if (act === 'play-track') {
      syncPlaylist();
      engine.playById(el.dataset.id);
    } else if (act === 'edit-track') {
      ev.stopPropagation();
      const relPath = el.dataset.id;
      const cur = (data?.tracks || []).find((x) => x.relPath === relPath);
      if (!cur) return;
      const title = prompt('歌曲名称：', cur.title || '');
      if (title === null) return;
      const artist = prompt('歌手 / 创作者：', cur.artist || '');
      if (artist === null) return;
      const caption = prompt('备注 / 听歌心情（可选）：', cur.caption || '');
      if (caption === null) return;
      const res = await ctx.api(`${API}/track-meta`, {
        method: 'PATCH',
        body: JSON.stringify({
          relPath,
          title: title.trim() || cur.title,
          artist: artist.trim(),
          caption: caption.trim(),
          vinylColor: cur.vinylColor || ''
        })
      });
      data = { tracks: res.tracks, albums: res.albums, links: res.links, dir: res.dir };
      ctx.setCachedHubData?.(ctx.plugin.id, data);
      syncPlaylist();
      render();
      ctx.toast('已更新歌曲信息');
    } else if (act === 'del-track') {
      ev.stopPropagation();
      const relPath = el.dataset.id;
      if (!confirm(`确定删除本地音频文件 ${relPath} 吗？`)) return;
      const res = await ctx.api(`${API}/track?path=${encodeURIComponent(relPath)}`, { method: 'DELETE' });
      data = { tracks: res.tracks, albums: res.albums, links: res.links, dir: res.dir };
      ctx.setCachedHubData?.(ctx.plugin.id, data);
      syncPlaylist();
      render();
      ctx.toast('已删除歌曲');
    } else if (act === 'add-link') {
      const title = container.querySelector('#vm-link-title')?.value.trim() || '';
      const artist = container.querySelector('#vm-link-artist')?.value.trim() || '';
      const url = container.querySelector('#vm-link-url')?.value.trim() || '';
      const note = container.querySelector('#vm-link-note')?.value.trim() || '';
      if (!title) return ctx.toast('请填写歌名或歌单名称');
      const res = await ctx.api(`${API}/links`, {
        method: 'POST',
        body: JSON.stringify({ title, artist, url, note })
      });
      data = { tracks: res.tracks, albums: res.albums, links: res.links, dir: res.dir };
      ctx.setCachedHubData?.(ctx.plugin.id, data);
      syncPlaylist();
      render();
      ctx.toast('已收藏外部音乐链接');
    } else if (act === 'del-link') {
      const id = el.dataset.id;
      const res = await ctx.api(`${API}/links/${encodeURIComponent(id)}`, { method: 'DELETE' });
      data = { tracks: res.tracks, albums: res.albums, links: res.links, dir: res.dir };
      ctx.setCachedHubData?.(ctx.plugin.id, data);
      syncPlaylist();
      render();
      ctx.toast('已删除音乐链接');
    }
  };

  container.oninput = (ev) => {
    const el = ev.target.closest('[data-input]');
    if (!el) return;
    const kind = el.dataset.input;
    if (kind === 'seek') engine.seekRatio(Number(el.value) / 1000);
    else if (kind === 'volume') engine.setVolume(el.value);
    else if (kind === 'search') {
      searchQuery = el.value;
      const pos = el.selectionStart;
      syncPlaylist();
      render();
      const nextInput = container.querySelector('#vm-search');
      if (nextInput) {
        nextInput.focus();
        if (typeof pos === 'number') nextInput.setSelectionRange(pos, pos);
      }
    }
  };

  engine.onStateChange = () => {
    if (!destroyed) render();
  };

  // SWR: instant render from hover prefetch / cache, refresh silently
  if (data) {
    syncPlaylist();
    render();
    loadOverview(false).catch(() => {});
  } else {
    await loadOverview(false);
  }

  return () => {
    destroyed = true;
    container.onclick = null;
    container.oninput = null;
    engine.onStateChange = null;
    engine.hubMounted = false;
    engine.syncMiniBar();
  };
}
