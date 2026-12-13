/**
 * Lightweight Procedural WebAudio Mechanical Foley Synthesizer (Zero external audio assets)
 */

export class FoleyAudio {
  constructor() {
    this.enabled = true;
    this.ctx = null;
    this._weatherBed = null; // { src, filter, gain, mode }
    this._desiredWeather = 'clear';
  }

  _ensureCtx() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setEnabled(on) {
    this.enabled = Boolean(on);
    if (!this.enabled && this._weatherBed && this.ctx) {
      this._weatherBed.gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.12);
    } else if (this.enabled) {
      this.setWeatherAmbience(this._desiredWeather);
    }
  }

  playSwitch(isOn = true) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isOn ? 520 : 340, now);
    osc.frequency.exponentialRampToValueAtTime(isOn ? 780 : 210, now + 0.045);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  playKeypadBeep(freq = 680) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  playVaultMechanism(opening = true) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Ratchet ticks as spoke wheel turns
    for (let i = 0; i < 6; i++) {
      const t = now + i * 0.075;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(220 + i * 28, t);
      osc.frequency.exponentialRampToValueAtTime(95, t + 0.035);
      g.gain.setValueAtTime(0.04, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.045);
    }
    // Heavy steel bolt thud
    const thudTime = now + 0.5;
    const osc2 = ctx.createOscillator();
    const g2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(opening ? 135 : 105, thudTime);
    osc2.frequency.exponentialRampToValueAtTime(36, thudTime + 0.24);
    g2.gain.setValueAtTime(0.16, thudTime);
    g2.gain.exponentialRampToValueAtTime(0.001, thudTime + 0.26);
    osc2.connect(g2).connect(ctx.destination);
    osc2.start(thudTime);
    osc2.stop(thudTime + 0.28);
  }

  playCarChime(on = true) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = on ? [523.25, 659.25, 783.99] : [659.25, 523.25];
    freqs.forEach((f, idx) => {
      const t = now + idx * 0.07;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.055, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  playRobotChirp() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(540, now);
    osc.frequency.exponentialRampToValueAtTime(1080, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.18);
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  playCatPurr() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(52, now);
    lfo.frequency.setValueAtTime(24, now);
    lfoGain.gain.setValueAtTime(0.03, now);
    g.gain.setValueAtTime(0.04, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    lfo.connect(lfoGain).connect(g.gain);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + 0.58);
    lfo.stop(now + 0.58);
  }

  playEspressoBrew() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const bufferSize = Math.floor(ctx.sampleRate * 0.45);
    const buf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * 0.25;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1800, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(now);
  }

  playDoorToggle(opening = true) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Metallic latch click
    const latch = ctx.createOscillator();
    const lg = ctx.createGain();
    latch.type = 'triangle';
    latch.frequency.setValueAtTime(opening ? 920 : 620, now);
    latch.frequency.exponentialRampToValueAtTime(opening ? 480 : 260, now + 0.04);
    lg.gain.setValueAtTime(0.075, now);
    lg.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    latch.connect(lg).connect(ctx.destination);
    latch.start(now);
    latch.stop(now + 0.06);
    // Warm wooden panel thud on close / soft hinge sweep on open
    const body = ctx.createOscillator();
    const bg = ctx.createGain();
    body.type = 'sine';
    const t0 = now + (opening ? 0.06 : 0.14);
    body.frequency.setValueAtTime(opening ? 190 : 125, t0);
    body.frequency.exponentialRampToValueAtTime(opening ? 120 : 52, t0 + 0.14);
    bg.gain.setValueAtTime(opening ? 0.04 : 0.11, t0);
    bg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.16);
    body.connect(bg).connect(ctx.destination);
    body.start(t0);
    body.stop(t0 + 0.18);
  }

  setWeatherAmbience(mode = 'clear') {
    this._desiredWeather = mode;
    if (!this.enabled) return;
    // Only spin up looping weather noise bed if user has interacted (or create lazily)
    const targetGain = mode === 'storm' ? 0.042 : mode === 'rain' ? 0.026 : mode === 'snow' ? 0.011 : mode === 'sakura' ? 0.009 : 0.0;
    const targetFreq = mode === 'storm' ? 920 : mode === 'rain' ? 1480 : mode === 'snow' ? 480 : 620;
    if (targetGain === 0 && !this._weatherBed) return;
    const ctx = this._ensureCtx();
    if (!ctx) return;

    if (!this._weatherBed) {
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.950 * b2 + w * 0.048;
        ch[i] = (b0 + b1 + b2 + w * 0.08) * 0.55;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = targetFreq;
      filter.Q.value = 0.7;
      const gain = ctx.createGain();
      gain.gain.value = 0.0001;
      src.connect(filter).connect(gain).connect(ctx.destination);
      src.start();
      this._weatherBed = { src, filter, gain };
    }
    const now = ctx.currentTime;
    this._weatherBed.filter.frequency.setTargetAtTime(targetFreq, now, 0.35);
    this._weatherBed.gain.gain.setTargetAtTime(Math.max(0.0001, targetGain), now, 0.45);
  }

  playThunder() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * 1.9);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, 1.5) * (0.65 + 0.35 * Math.sin(i * 0.0014));
      last = last * 0.96 + (Math.random() * 2 - 1) * 0.35;
      data[i] = last * env * 1.6;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(190, now);
    lp.frequency.exponentialRampToValueAtTime(62, now + 1.7);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.22, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.85);
    src.connect(lp).connect(g).connect(ctx.destination);
    src.start(now);
  }

  playFountainToggle(on = true) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = on ? [440, 587, 740, 880] : [740, 520, 392];
    freqs.forEach((f, idx) => {
      const t = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.045, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.18);
    });
  }

  playFireToggle(on = true) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * 0.32);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filt = ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(on ? 520 : 1400, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.30);
    src.connect(filt).connect(g).connect(ctx.destination);
    src.start(now);
  }
}
