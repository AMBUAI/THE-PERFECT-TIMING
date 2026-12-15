/* ==========================================================================
   THE PERFECT TIMING
   A precision one-tap arcade game. No dependencies, no build step.
   All gameplay timing is derived from a monotonic game clock, so hit
   detection is independent of frame rate.
   ========================================================================== */

(function () {
  'use strict';

  /* ---------------------------------------------------------------- utils */
  const TAU = Math.PI * 2;
  const RAD = Math.PI / 180;
  const DEG = 180 / Math.PI;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const norm = (deg) => ((deg % 360) + 360) % 360;
  const shortest = (deg) => ((deg % 360) + 540) % 360 - 180;
  const rand = (lo, hi) => lo + Math.random() * (hi - lo);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const fmt = (n) => Math.round(n).toLocaleString();

  function hexA(hex, a) {
    const h = hex.replace('#', '');
    const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
    const n = parseInt(full, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }

  function deepMerge(base, saved) {
    const out = Array.isArray(base) ? base.slice() : Object.assign({}, base);
    if (!saved || typeof saved !== 'object') return out;
    Object.keys(saved).forEach(k => {
      const bv = base ? base[k] : undefined;
      const sv = saved[k];
      if (sv && typeof sv === 'object' && !Array.isArray(sv) && bv && typeof bv === 'object' && !Array.isArray(bv)) {
        out[k] = deepMerge(bv, sv);
      } else {
        out[k] = sv;
      }
    });
    return out;
  }

  /* -------------------------------------------------------------- balancing */
  const CONFIG = {
    // Accuracy thresholds in degrees from the target centre. Presets are
    // selectable in Settings; edit these values when balancing the game.
    accuracy: { perfect: 2, excellent: 5, great: 9, good: 15 },
    tolerancePresets: {
      strict: { perfect: 1.5, excellent: 3.5, great: 6, good: 10 },
      normal: { perfect: 2, excellent: 5, great: 9, good: 15 },
      relaxed: { perfect: 3, excellent: 7, great: 12, good: 19 }
    },
    zoneWidths: [16, 14, 12.5, 11, 9.5, 9], // half-width in degrees
    baseSpeed: 116,          // deg / second
    maxSpeed: 300,
    minLeadMs: 560,          // never place a target closer than this
    maxLeadMs: 2150,
    resolveDelay: 760,
    perfectResolveDelay: 900,
    goldenStreak: 12,
    goldenGuarantee: 20,
    goldenChance: 0.22,
    goldenCooldownMs: 14000,
    centerTapTarget: 5,
    centerTapWindow: 4000,
    musicBaseBpm: 96,
    musicMaxBpm: 148,
    specialChance: 0.34
  };

  const BAND_POINTS = { perfect: 100, excellent: 65, great: 40, good: 20 };
  const BAND_LABELS = { perfect: 'PERFECT', excellent: 'EXCELLENT', great: 'GREAT', good: 'GOOD', miss: 'MISS' };
  const BAND_COLORS = { perfect: '#e0b861', excellent: '#67b7d1', great: '#9d9be8', good: '#68b996', miss: '#d96b76' };

  const MODES = {
    classic: { label: 'CLASSIC', lives: 3 },
    oneshot: { label: 'ONE SHOT', lives: 1 },
    endless: { label: 'ENDLESS', lives: 0 },
    zen: { label: 'ZEN', lives: 0 },
    challenge: { label: 'CHALLENGE', lives: 3 }
  };

  const CHALLENGE_STEPS = [
    { level: 0, speed: 116, width: 16, dir: 1, special: null, pattern: 'steady' },
    { level: 1, speed: 138, width: 14, dir: -1, special: 'reverse', pattern: 'steady' },
    { level: 2, speed: 148, width: 13, dir: 1, special: 'moving', pattern: 'steady' },
    { level: 3, speed: 166, width: 12, dir: 1, special: 'vanish', pattern: 'steady' },
    { level: 4, speed: 182, width: 11, dir: -1, special: 'slow', pattern: 'steady' },
    { level: 5, speed: 196, width: 10, dir: 1, special: 'invisible', pattern: 'steady' },
    { level: 6, speed: 212, width: 10, dir: -1, special: 'pulse', pattern: 'pulse' },
    { level: 7, speed: 232, width: 9, dir: 1, special: 'double', pattern: 'accelerate' }
  ];

  const SPECIAL_INFO = {
    reverse: { title: 'REVERSE ROTATION', desc: 'Needle changes direction — read the new angle.', cls: '' },
    vanish: { title: 'VANISHING TARGET', desc: 'The zone disappears, then returns before impact.', cls: '' },
    double: { title: 'DOUBLE TARGET', desc: 'Two zones. The smaller one pays ×1.6.', cls: '' },
    slow: { title: 'SLOW MOTION', desc: 'Needle slows, then returns to full speed.', cls: '' },
    invisible: { title: 'INVISIBLE DIAL', desc: 'Markings hidden. The target stays visible.', cls: '' },
    moving: { title: 'MOVING TARGET', desc: 'The target drifts — lead your timing.', cls: '' },
    pulse: { title: 'PULSE PATTERN', desc: 'Speed surges and eases. Watch the rhythm.', cls: '' },
    pause: { title: 'PAUSE PATTERN', desc: 'The needle stops briefly, then resumes.', cls: '' },
    accelerate: { title: 'ACCELERATION', desc: 'The needle builds speed through the swing.', cls: '' },
    golden: { title: 'GOLDEN TARGET', desc: 'Rare reward — 2.5× points. Strike it clean.', cls: 'gold' }
  };

  const SKINS = {
    neon: { accent: '#67b7d1', accent2: '#8e9ec4', gold: '#e0b861', needle: '#eef4fa' },
    aurora: { accent: '#62bfa8', accent2: '#8b8fd4', gold: '#e0c170', needle: '#eaf6f3' },
    ember: { accent: '#d98c5f', accent2: '#c76c7e', gold: '#e6be6a', needle: '#f7eee8' },
    mono: { accent: '#cfd8e3', accent2: '#8a96a3', gold: '#c2cbd4', needle: '#f5f7fa' },
    clock: { accent: '#cfc7b4', accent2: '#b89f68', gold: '#e2c478', needle: '#f7f2e4' }
  };

  const COSMETICS = {
    skins: [
      { id: 'neon', name: 'Orbital Slate', desc: 'Calibrated steel-cyan telemetry.', req: 'Default' },
      { id: 'aurora', name: 'Aurora', desc: 'Mineral sage with muted indigo.', req: 'Land 25 perfect hits.' },
      { id: 'ember', name: 'Ember', desc: 'Warm copper and slate rose.', req: 'Reach a 10-hit streak.' },
      { id: 'mono', name: 'Monochrome', desc: 'Everything in shades of light.', req: 'A hidden centre on the title dial.' },
      { id: 'clock', name: 'Clockface', desc: 'Numerals and hour marks.', req: 'A perfect strike at twelve in Zen.' }
    ],
    needles: [
      { id: 'blade', name: 'Blade', desc: 'Clean tapered needle.', req: 'Default' },
      { id: 'comet', name: 'Comet', desc: 'Leaves a short motion trail.', req: 'Score 5,000 in one run.' },
      { id: 'orb', name: 'Orb', desc: 'Weighted glowing tip.', req: 'Complete Challenge mode.' },
      { id: 'spark', name: 'Spark', desc: 'Segmented electric line.', req: 'Hit a golden target.' }
    ],
    backgrounds: [
      { id: 'charcoal', name: 'Deep Charcoal', desc: 'The standard dark stage.', req: 'Default' },
      { id: 'midnight', name: 'Midnight', desc: 'A deeper indigo field.', req: 'Make 100 total attempts.' },
      { id: 'aurora', name: 'Aurora Field', desc: 'Faint green-blue wash.', req: 'Land 50 perfect hits.' },
      { id: 'mono', name: 'Monochrome', desc: 'Pure grayscale interface.', req: 'Unlocked with the monochrome secret.' }
    ]
  };

  const ACHIEVEMENTS = [
    { id: 'first_perfect', icon: '✦', name: 'First Contact', desc: 'Land your first perfect hit.' },
    { id: 'streak_10', icon: '↗', name: 'Ten in a Row', desc: 'Reach a 10-hit streak.' },
    { id: 'streak_25', icon: '∞', name: 'Unbroken', desc: 'Reach a 25-hit streak.' },
    { id: 'score_5000', icon: '◆', name: 'High Roller', desc: 'Score 5,000 in a single run.' },
    { id: 'overdrive', icon: '×', name: 'Overdrive', desc: 'Reach the ×5 multiplier.' },
    { id: 'golden_touch', icon: '★', name: 'Golden Touch', desc: 'Strike a rare golden target.' },
    { id: 'challenge_done', icon: '✓', name: 'Sequence Cleared', desc: 'Complete Challenge mode.' },
    { id: 'flawless', icon: '◇', name: 'Flawless Sequence', desc: 'SECRET — a challenge with zero non-perfect hits.' },
    { id: 'zen_master', icon: '○', name: 'Zen Master', desc: 'Reach a 50-hit streak in Zen.' },
    { id: 'survivor', icon: '♢', name: 'Survivor', desc: 'Land 20 hits in one Classic run.' },
    { id: 'mono', icon: '◐', name: 'Quiet Mode', desc: 'SECRET — found at the centre of the title dial.' },
    { id: 'clockwork', icon: '◷', name: 'Clockwork', desc: 'SECRET — perfect at twelve in Zen.' }
  ];

  /* --------------------------------------------------------------- storage */
  const STORE_KEY = 'perfectTiming.v1';
  const DEFAULT_STORE = {
    stats: {
      bestByMode: { classic: 0, oneshot: 0, endless: 0, zen: 0, challenge: 0 },
      highestStreak: 0,
      totalAttempts: 0,
      totalPerfect: 0
    },
    unlocks: {
      skins: ['neon'],
      needles: ['blade'],
      backgrounds: ['charcoal'],
      achievements: []
    },
    equipped: { skin: 'neon', needle: 'blade', background: 'charcoal' },
    settings: {
      master: 0.8, music: 0.5, sfx: 0.85,
      muted: false, movement: true, tolerance: 'normal'
    },
    secrets: { monoTaps: [] }
  };

  function loadStore() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      return raw ? deepMerge(DEFAULT_STORE, JSON.parse(raw)) : deepMerge(DEFAULT_STORE, {});
    } catch (e) {
      return deepMerge(DEFAULT_STORE, {});
    }
  }

  let store = loadStore();
  function saveStore() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) { /* storage unavailable */ }
  }

  function currentAccuracy() {
    return CONFIG.tolerancePresets[store.settings.tolerance] || CONFIG.accuracy;
  }

  function bestScore() {
    return Math.max(0, ...Object.values(store.stats.bestByMode || {}));
  }

  /* ------------------------------------------------------------------ audio */
  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.timer = null;
      this.nextStepTime = 0;
      this.step = 0;
      this.bpm = CONFIG.musicBaseBpm;
      this.targetBpm = CONFIG.musicBaseBpm;
      this.needle = null;
      this.noiseBuf = null;
    }

    ensure() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.comp = this.ctx.createDynamicsCompressor();
      this.comp.threshold.value = -16;
      this.comp.ratio.value = 8;
      this.musicGain.connect(this.comp);
      this.sfxGain.connect(this.comp);
      this.comp.connect(this.master);
      this.master.connect(this.ctx.destination);

      const len = Math.floor(this.ctx.sampleRate * 0.6);
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

      this.applyVolumes();
      this.nextStepTime = this.ctx.currentTime + 0.08;
      this.timer = setInterval(() => this.schedule(), 25);
    }

    applyVolumes() {
      if (!this.ctx) return;
      const s = store.settings;
      this.master.gain.setTargetAtTime(s.muted ? 0 : s.master, this.ctx.currentTime, 0.02);
      this.musicGain.gain.setTargetAtTime(s.music, this.ctx.currentTime, 0.04);
      this.sfxGain.gain.setTargetAtTime(s.sfx, this.ctx.currentTime, 0.02);
    }

    setIntensity(streak) {
      this.targetBpm = clamp(CONFIG.musicBaseBpm + streak * 3, CONFIG.musicBaseBpm, CONFIG.musicMaxBpm);
    }

    schedule() {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const ahead = 0.14;
      while (this.nextStepTime < this.ctx.currentTime + ahead) {
        this.playStep(this.step, this.nextStepTime);
        this.bpm += (this.targetBpm - this.bpm) * 0.08;
        this.nextStepTime += (60 / this.bpm) / 4;
        this.step = (this.step + 1) % 16;
      }
    }

    playStep(step, t) {
      if (store.settings.muted || store.settings.music <= 0) return;
      if (step % 4 === 0) this.kick(t, step === 0 ? 1 : 0.72);
      if (step % 2 === 1) this.noise(0.035, 0.05, t, this.musicGain, 7000, 'highpass');
      const bass = [55, 55, 65.41, 55, 73.42, 55, 65.41, 49];
      if (step % 2 === 0) this.tone(bass[Math.floor(step / 2) % 8], 0.2, 'triangle', 0.075, t, this.musicGain);
      if (step === 0 || step === 8) {
        [220, 261.63, 329.63].forEach((f, i) => this.tone(f, 1.05, 'sine', 0.016, t + i * 0.012, this.musicGain));
      }
    }

    tone(freq, dur, type, gain, when, dest, glide) {
      if (!this.ctx) return;
      const t = when == null ? this.ctx.currentTime : when;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (glide) o.frequency.exponentialRampToValueAtTime(Math.max(20, glide), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(dest || this.sfxGain);
      o.start(t);
      o.stop(t + dur + 0.03);
    }

    noise(dur, gain, when, dest, freq, type) {
      if (!this.ctx || !this.noiseBuf) return;
      const t = when == null ? this.ctx.currentTime : when;
      const src = this.ctx.createBufferSource();
      const f = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      src.buffer = this.noiseBuf;
      f.type = type || 'highpass';
      f.frequency.value = freq || 5000;
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f).connect(g).connect(dest || this.sfxGain);
      src.start(t);
      src.stop(t + dur + 0.03);
    }

    kick(t, amp) {
      if (!this.ctx) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(120, t);
      o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
      g.gain.setValueAtTime(0.17 * amp, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.23);
      o.connect(g).connect(this.musicGain);
      o.start(t);
      o.stop(t + 0.25);
    }

    tap() {
      this.ensure();
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      this.tone(920, 0.045, 'square', 0.045, t);
      this.noise(0.028, 0.03, t, null, 3200);
    }

    hit(band, golden) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      if (band === 'perfect') {
        this.tone(65.4, 0.32, 'sine', 0.1, t);
        this.tone(1318.5, 0.4, 'sine', 0.11, t);
        this.tone(1975.5, 0.3, 'sine', 0.065, t + 0.014);
        this.tone(2637, 0.55, 'triangle', 0.035, t + 0.03);
        [523.25, 659.25, 783.99].forEach((f, i) => this.tone(f, 0.65, 'sine', 0.023, t + 0.05 + i * 0.012));
        this.noise(0.4, 0.028, t + 0.02, null, 5600);
      } else if (band === 'excellent') {
        this.tone(1046.5, 0.22, 'sine', 0.085, t);
        this.tone(1568, 0.2, 'sine', 0.045, t + 0.02);
        this.tone(523.25, 0.28, 'triangle', 0.03, t);
      } else if (band === 'great') {
        this.tone(784, 0.16, 'triangle', 0.07, t);
        this.tone(1174.7, 0.12, 'sine', 0.03, t + 0.015);
      } else {
        this.tone(587.33, 0.13, 'triangle', 0.055, t);
      }
      if (golden) this.golden();
    }

    miss() {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      this.tone(110, 0.34, 'sawtooth', 0.065, t, null, 52);
      this.tone(82.4, 0.4, 'sine', 0.07, t);
      this.noise(0.22, 0.05, t, null, 760, 'lowpass');
    }

    combo() {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      [659.25, 880, 1318.5].forEach((f, i) => this.tone(f, 0.14, 'triangle', 0.045, t + i * 0.055));
    }

    multiplier() {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      this.tone(220, 0.5, 'sawtooth', 0.06, t, null, 880);
      [440, 554.37, 659.25, 880].forEach((f, i) => this.tone(f, 0.6, 'sine', 0.025, t + 0.08 + i * 0.03));
    }

    roundComplete() {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      [783.99, 987.77, 1174.66].forEach((f, i) => this.tone(f, 0.28, 'sine', 0.04, t + i * 0.07));
    }

    golden() {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      [1046.5, 1318.5, 1568, 2093].forEach((f, i) => this.tone(f, 0.9, 'sine', 0.03, t + 0.04 + i * 0.05));
    }

    startNeedle() {
      this.ensure();
      if (!this.ctx || !store.settings.movement || store.settings.muted) return;
      if (this.needle) return;
      const o = this.ctx.createOscillator();
      const f = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.value = 190;
      f.type = 'bandpass';
      f.frequency.value = 900;
      f.Q.value = 1.1;
      g.gain.value = 0;
      o.connect(f).connect(g).connect(this.sfxGain);
      o.start();
      this.needle = { o, f, g };
    }

    setNeedleSpeed(speed) {
      if (!this.needle || !this.ctx) return;
      const t = this.ctx.currentTime;
      const target = speed > 3 ? clamp(0.008 + speed / 42000, 0.008, 0.02) : 0;
      this.needle.g.gain.setTargetAtTime(target, t, 0.08);
      this.needle.o.frequency.setTargetAtTime(150 + Math.min(170, speed / 2), t, 0.1);
    }

    stopNeedle() {
      if (!this.needle || !this.ctx) return;
      const n = this.needle;
      this.needle = null;
      n.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
      try { n.o.stop(this.ctx.currentTime + 0.18); } catch (e) { /* already stopped */ }
    }
  }

  const audio = new AudioEngine();

  /* --------------------------------------------------------- motion engine */
  class Motion {
    constructor(t0, angle, speed, dir, pattern) {
      this.pattern = pattern || 'steady';
      this.segments = [{ t0, t1: Infinity, a0: norm(angle), v: speed * dir }];
    }

    static _indexAt(segments, t) {
      for (let i = 0; i < segments.length; i++) {
        if (t < segments[i].t1) return i;
      }
      return segments.length - 1;
    }

    static _angleAt(segments, t) {
      const s = segments[Motion._indexAt(segments, t)];
      return norm(s.a0 + s.v * (t - s.t0) / 1000);
    }

    angleAt(t) { return Motion._angleAt(this.segments, t); }
    velocityAt(t) { return this.segments[Motion._indexAt(this.segments, t)].v; }

    // Re-time the motion from t. Finite duration restores the previous
    // trajectory with a constant angular offset, so the needle never jumps.
    setVelocity(t, newV, duration) {
      const old = this.segments.map(s => Object.assign({}, s));
      const a = Motion._angleAt(old, t);
      const idx = Motion._indexAt(old, t);
      const segs = old.slice(0, idx).map(s => Object.assign({}, s));
      if (old[idx]) segs.push(Object.assign({}, old[idx], { t1: t }));

      if (!isFinite(duration)) {
        segs.push({ t0: t, t1: Infinity, a0: a, v: newV });
        this.segments = segs;
        return;
      }

      const tEnd = t + duration;
      segs.push({ t0: t, t1: tEnd, a0: a, v: newV });
      const oldEnd = Motion._angleAt(old, tEnd);
      const newEnd = norm(a + newV * duration / 1000);
      const offset = shortest(newEnd - oldEnd);
      for (let i = idx; i < old.length; i++) {
        const s = old[i];
        if (s.t1 <= tEnd) continue;
        const start = Math.max(s.t0, tEnd);
        segs.push({
          t0: start,
          t1: s.t1,
          a0: norm(Motion._angleAt(old, start) + offset),
          v: s.v
        });
      }
      this.segments = segs;
    }

    freezeAt(t) { this.setVelocity(t, 0, Infinity); }
  }

  function buildMotion(t0, startAngle, speed, dir, pattern) {
    const m = new Motion(t0, startAngle, speed, dir, pattern);
    if (pattern === 'steady') return m;

    const segs = [];
    let a = norm(startAngle);
    let cursor = t0 + 420;
    segs.push({ t0, t1: cursor, a0: a, v: speed * dir });
    let i = 0;

    while (cursor < t0 + 26000) {
      let dur, mult;
      if (pattern === 'pulse') {
        dur = i % 2 === 0 ? 760 : 440;
        mult = i % 2 === 0 ? 1.18 : 0.42;
      } else if (pattern === 'pause') {
        dur = i % 2 === 0 ? 1150 : 300;
        mult = i % 2 === 0 ? 1 : 0;
      } else { // accelerate
        dur = 900;
        mult = [0.78, 1.08, 1.42][i % 3];
      }
      const v = speed * dir * mult;
      segs.push({ t0: cursor, t1: cursor + dur, a0: a, v });
      a = norm(a + v * dur / 1000);
      cursor += dur;
      i++;
    }
    segs.push({ t0: cursor, t1: Infinity, a0: a, v: speed * dir });
    m.segments = segs;
    return m;
  }

  class Target {
    constructor(o) {
      this.base = norm(o.angle);
      this.t0 = o.t0;
      this.drift = o.drift || 0;
      this.wobbleAmp = o.wobbleAmp || 0;
      this.wobblePeriod = o.wobblePeriod || 2000;
      this.phase = o.phase || 0;
      this.halfWidth = o.halfWidth;
      this.kind = o.kind || 'normal';
      this.reward = o.reward || 1;
      this.label = o.label || '';
      this.vanish = !!o.vanish;
      this.hideUntil = 0;
      this.revealAt = 0;
    }

    angleAt(t) {
      const s = (t - this.t0) / 1000;
      const wobble = this.wobbleAmp ? this.wobbleAmp * Math.sin(TAU * s / this.wobblePeriod + this.phase) : 0;
      return norm(this.base + this.drift * s + wobble);
    }

    alphaAt(t) {
      if (!this.vanish) return 1;
      if (t < this.hideUntil || t > this.revealAt) return 1;
      return 0.1 + 0.05 * Math.sin(t / 55);
    }
  }

  function findAlignment(motion, target, from, windowMs) {
    let bestT = null;
    let bestD = Infinity;
    for (let dt = 40; dt <= windowMs; dt += 16) {
      const t = from + dt;
      const d = Math.abs(shortest(motion.angleAt(t) - target.angleAt(t)));
      if (d < bestD) { bestD = d; bestT = t; }
    }
    if (bestT === null || bestD > 2.5) return null;

    let lo = bestT - 20;
    let hi = bestT + 20;
    for (let i = 0; i < 22; i++) {
      const m1 = lo + (hi - lo) / 3;
      const m2 = hi - (hi - lo) / 3;
      const d1 = Math.abs(shortest(motion.angleAt(m1) - target.angleAt(m1)));
      const d2 = Math.abs(shortest(motion.angleAt(m2) - target.angleAt(m2)));
      if (d1 < d2) hi = m2; else lo = m1;
    }
    return (lo + hi) / 2;
  }

  function placeTarget(motion, t, opts) {
    const leadMin = opts.leadMin || CONFIG.minLeadMs;
    const leadMax = opts.leadMax || CONFIG.maxLeadMs;

    for (let attempt = 0; attempt < 42; attempt++) {
      const lead = rand(leadMin + 180, leadMax) / 1000;
      const mag = opts.driftMag || 0;
      const sameDir = Math.random() < 0.2;
      const drift = mag ? (sameDir ? opts.dir * mag * 0.35 : -opts.dir * mag * rand(0.75, 1.25)) : 0;
      const wobbleAmp = opts.wobble ? rand(3, 7) : 0;
      const wobblePeriod = rand(1500, 2500);
      const phase = rand(0, TAU);
      const predictedNeedle = motion.angleAt(t + lead * 1000);
      const base = predictedNeedle - drift * lead;

      const target = new Target({
        angle: base, t0: t, drift, wobbleAmp, wobblePeriod, phase,
        halfWidth: opts.halfWidth, kind: 'normal', reward: 1
      });
      const hit = findAlignment(motion, target, t, 3400);
      if (hit && (hit - t) >= leadMin && (hit - t) <= leadMax) return { target, hit };
    }

    // Deterministic fallback: one comfortable swing ahead in the direction
    // of travel. Still verified by the same hit test on tap.
    const lead = 1.25;
    const target = new Target({
      angle: motion.angleAt(t) + opts.dir * opts.baseSpeed * lead,
      t0: t, drift: 0, halfWidth: opts.halfWidth
    });
    return { target, hit: t + lead * 1000 };
  }

  /* --------------------------------------------------------------- dom refs */
  const byId = (id) => document.getElementById(id);
  const els = {};
  [
    'titleScreen', 'gameScreen', 'modeGrid', 'statsStrip',
    'statBest', 'statStreak', 'statPerfect', 'statAttempts',
    'titleCanvas', 'gameCanvas', 'fullscreenBtn', 'fullscreenIcon',
    'soundBtn', 'soundIcon', 'settingsBtn',
    'pauseBtn', 'modeLabel', 'roundLabel', 'scoreVal', 'bestVal', 'streakVal',
    'multVal', 'specialBanner', 'tapHint', 'livesDisplay', 'accuracyLegend',
    'gameoverOverlay', 'resultKicker', 'resultTitle', 'resultSub',
    'resultScore', 'resultStreak', 'resultPerfect', 'resultRate', 'resultNew',
    'retryBtn', 'menuBtn', 'pauseOverlay', 'resumeBtn', 'quitBtn',
    'modalOverlay', 'modalClose', 'modalContent', 'toastLayer'
  ].forEach(id => { els[id] = byId(id); });

  const tctx = els.titleCanvas.getContext('2d');
  const gctx = els.gameCanvas.getContext('2d');

  /* ------------------------------------------------------------------ state */
  let screenName = 'title';
  let game = null;
  let pausedAccum = 0;
  let pauseStart = null;
  let autoPausedByModal = false;
  let modalType = null;
  let modalTab = 'skins';
  let lastWall = performance.now();
  let lastGeom = null;
  const titleAnim = { angle: -28, centerTaps: [] };

  function now() {
    return (pauseStart !== null ? pauseStart : performance.now()) - pausedAccum;
  }

  /* --------------------------------------------------------------- feedback */
  function toast(title, message, cls) {
    const d = document.createElement('div');
    d.className = 'toast' + (cls ? ' ' + cls : '');
    const s = document.createElement('strong');
    s.textContent = title;
    const p = document.createElement('span');
    p.textContent = message;
    d.appendChild(s);
    d.appendChild(p);
    els.toastLayer.appendChild(d);
    setTimeout(() => {
      d.classList.add('out');
      setTimeout(() => d.remove(), 300);
    }, 3000);
  }

  function showBanner(title, desc, cls) {
    els.specialBanner.className = 'special-banner show' + (cls ? ' ' + cls : '');
    els.specialBanner.innerHTML = '';
    const dot = document.createElement('span');
    dot.className = 'banner-dot';
    const text = document.createElement('span');
    text.textContent = title + (desc ? ' — ' + desc : '');
    els.specialBanner.appendChild(dot);
    els.specialBanner.appendChild(text);
    if (game) game.bannerUntil = now() + 2400;
  }

  function hideBanner() {
    els.specialBanner.className = 'special-banner';
    els.specialBanner.innerHTML = '';
    if (game) game.bannerUntil = 0;
  }

  /* -------------------------------------------------------------- unlocks */
  function hasUnlock(type, id) {
    return (store.unlocks[type] || []).indexOf(id) !== -1;
  }

  function equipKeyFor(type) {
    if (type === 'backgrounds') return 'background';
    if (type === 'needles') return 'needle';
    return 'skin';
  }

  function unlockItem(type, id) {
    if (hasUnlock(type, id)) return false;
    if (!store.unlocks[type]) store.unlocks[type] = [];
    store.unlocks[type].push(id);
    const list = COSMETICS[type] || [];
    const item = list.find(x => x.id === id);
    toast('UNLOCKED', (item ? item.name : id) + ' — ' + type.replace(/s$/, '') + ' added to your collection.', 'gold');
    saveStore();
    return true;
  }

  function unlockAchievement(id) {
    if (hasUnlock('achievements', id)) return false;
    const a = ACHIEVEMENTS.find(x => x.id === id);
    if (!a) return false;
    store.unlocks.achievements.push(id);
    toast('ACHIEVEMENT', a.name + ' — ' + a.desc, 'gold');
    if (id === 'mono') {
      unlockItem('skins', 'mono');
      unlockItem('backgrounds', 'mono');
    }
    if (id === 'clockwork') unlockItem('skins', 'clock');
    saveStore();
    return true;
  }

  function checkUnlocks() {
    const st = store.stats;
    if (st.totalPerfect >= 1) unlockAchievement('first_perfect');
    if (st.totalPerfect >= 25) unlockItem('skins', 'aurora');
    if (st.totalPerfect >= 50) unlockItem('backgrounds', 'aurora');
    if (st.highestStreak >= 10) unlockAchievement('streak_10');
    if (st.highestStreak >= 10) unlockItem('skins', 'ember');
    if (st.highestStreak >= 25) unlockAchievement('streak_25');
    if (st.totalAttempts >= 100) unlockItem('backgrounds', 'midnight');
    if (bestScore() >= 5000) {
      unlockAchievement('score_5000');
      unlockItem('needles', 'comet');
    }
  }

  function multiplierFor(perfectStreak) {
    if (perfectStreak >= 10) return 5;
    if (perfectStreak >= 5) return 3;
    if (perfectStreak >= 3) return 2;
    return 1;
  }

  function bandFor(dist) {
    const a = currentAccuracy();
    if (dist <= a.perfect) return 'perfect';
    if (dist <= a.excellent) return 'excellent';
    if (dist <= a.great) return 'great';
    return 'good';
  }

  /* ------------------------------------------------------------------- ui */
  function applyTheme() {
    const bg = store.equipped.background;
    document.body.dataset.theme = bg === 'mono' ? 'mono' : bg;
  }

  function applySettings() {
    audio.applyVolumes();
    applyTheme();
    els.soundIcon.textContent = store.settings.muted ? '×' : '♪';
    els.soundBtn.classList.toggle('muted', !!store.settings.muted);
    updateAccuracyLegend();
    if (store.settings.movement && screenName === 'game' && game && game.phase === 'aim' && pauseStart === null) audio.startNeedle();
    if (!store.settings.movement) audio.stopNeedle();
  }

  function updateTitleStats() {
    const st = store.stats;
    els.statBest.textContent = fmt(bestScore());
    els.statStreak.textContent = fmt(st.highestStreak);
    els.statPerfect.textContent = (st.totalAttempts ? Math.round(st.totalPerfect / st.totalAttempts * 100) : 0) + '%';
    els.statAttempts.textContent = fmt(st.totalAttempts);
  }

  function updateAccuracyLegend() {
    const a = currentAccuracy();
    els.accuracyLegend.innerHTML = '';
    [['perfect', a.perfect], ['excellent', a.excellent], ['great', a.great], ['good', a.good], ['miss', '—']].forEach(([band, val]) => {
      const s = document.createElement('span');
      s.className = 'acc-' + band;
      s.innerHTML = '<b>' + BAND_LABELS[band] + '</b> ' + (band === 'miss' ? '> zone' : '≤' + val + '°');
      els.accuracyLegend.appendChild(s);
    });
  }

  function updateHUD() {
    if (!game) return;
    els.modeLabel.textContent = MODES[game.mode].label;
    els.roundLabel.textContent = game.mode === 'challenge'
      ? 'TEST ' + Math.min(game.roundIndex, game.totalRounds) + ' / ' + game.totalRounds
      : 'ROUND ' + game.roundIndex;
    els.scoreVal.textContent = fmt(game.score);
    els.bestVal.textContent = fmt(Math.max(store.stats.bestByMode[game.mode] || 0, game.score));
    els.streakVal.textContent = fmt(game.streak);
    els.multVal.textContent = '×' + game.multiplier;

    els.livesDisplay.innerHTML = '';
    if (game.mode === 'classic' || game.mode === 'challenge') {
      const info = document.createElement('span');
      info.textContent = (MODES[game.mode].lives - game.lives) + ' MISSES USED';
      els.livesDisplay.appendChild(info);
      for (let i = 0; i < MODES[game.mode].lives; i++) {
        const dot = document.createElement('i');
        dot.className = 'life-dot' + (i >= game.lives ? ' spent' : '');
        els.livesDisplay.appendChild(dot);
      }
    } else {
      const info = document.createElement('span');
      info.textContent = game.mode === 'zen' ? 'NO FAILURE — PURE PRACTICE'
        : game.mode === 'endless' ? 'MISS ENDS THE RUN'
          : 'ONE TAP — ONE ROUND';
      els.livesDisplay.appendChild(info);
    }
  }

  function pulseMultiplier() {
    const p = els.multVal.parentElement;
    p.classList.remove('pulse');
    void p.offsetWidth;
    p.classList.add('pulse');
  }

  /* ------------------------------------------------------------ game flow */
  function startGame(mode) {
    audio.ensure();
    const t = performance.now();
    pausedAccum = 0;
    pauseStart = null;
    autoPausedByModal = false;
    els.modalOverlay.hidden = true;
    els.pauseOverlay.hidden = true;
    els.gameoverOverlay.hidden = true;
    els.titleScreen.classList.remove('active');
    els.gameScreen.classList.add('active');
    screenName = 'game';
    hideBanner();

    game = {
      mode,
      score: 0, streak: 0, bestStreak: 0, perfectStreak: 0, multiplier: 1,
      lives: MODES[mode].lives,
      attempts: 0, hits: 0, perfects: 0, misses: 0, nonPerfect: 0,
      roundIndex: 0, totalRounds: mode === 'challenge' ? CHALLENGE_STEPS.length : 0,
      currentAngle: -90, lastDir: pick([1, -1]), baseSpeed: CONFIG.baseSpeed,
      motion: null, targets: [], predictedHit: 0, special: null,
      specialStart: t, bannerUntil: 0,
      phase: 'aim', resolveAt: 0, pendingFinish: false, finishReason: '',
      particles: [], floaters: [], flashUntil: 0,
      goldenLastAt: -999999
    };

    audio.setIntensity(0);
    audio.startNeedle();
    startRound();
    updateHUD();
  }

  function chooseSpecial(level) {
    if (game.roundIndex < 2) return null;
    if (Math.random() > CONFIG.specialChance) return null;
    const pool = ['reverse', 'moving', 'vanish', 'slow', 'double', 'invisible', 'pulse', 'pause', 'accelerate'];
    if (level < 2) return pick(['reverse', 'moving', 'vanish', 'slow']);
    if (game.special && Math.random() < 0.5) {
      const filtered = pool.filter(x => x !== game.special);
      return pick(filtered);
    }
    return pick(pool);
  }

  function startRound(override) {
    if (!game || game.phase === 'over') return;
    const t = now();
    const cfg = override || (game.mode === 'challenge' ? CHALLENGE_STEPS[game.roundIndex] : null);
    const level = cfg ? (cfg.level != null ? cfg.level : game.roundIndex) : Math.min(9, Math.floor(game.roundIndex / 2));
    const special = cfg ? cfg.special : chooseSpecial(level);
    const pattern = cfg ? (cfg.pattern || 'steady') : (
      level >= 4 ? pick(['steady', 'steady', 'pulse', 'pause', 'accelerate']) : 'steady'
    );
    const dir = cfg ? (cfg.dir || 1) : (special === 'reverse' ? -game.lastDir : game.lastDir);
    game.lastDir = dir;
    game.roundIndex++;

    const speed = cfg ? (cfg.speed || CONFIG.baseSpeed)
      : Math.min(CONFIG.maxSpeed, CONFIG.baseSpeed + level * 15);
    game.baseSpeed = speed;
    game.motion = buildMotion(t, game.currentAngle, speed, dir, pattern);
    game.special = special;
    game.specialStart = t;
    game.phase = 'aim';
    game.pendingFinish = false;
    game.targets = [];
    game.flashUntil = 0;
    els.tapHint.classList.remove('hide');

    if (special === 'slow') {
      game.motion.setVelocity(t, game.motion.velocityAt(t) * 0.5, 2200);
    }

    const halfWidth = cfg ? cfg.width : CONFIG.zoneWidths[Math.min(level, CONFIG.zoneWidths.length - 1)];
    const driftMag = (special === 'moving' || level >= 3) ? Math.min(19, 5 + level * 1.8) : 0;
    const placed = placeTarget(game.motion, t, {
      t0: t, dir, baseSpeed: speed, halfWidth, driftMag,
      wobble: special === 'moving' || (level >= 6 && Math.random() < 0.4),
      leadMin: CONFIG.minLeadMs, leadMax: CONFIG.maxLeadMs
    });
    const main = placed.target;
    main.t0 = t;
    game.targets.push(main);
    game.predictedHit = placed.hit;

    if (special === 'vanish') {
      main.vanish = true;
      main.hideUntil = t + 280;
      main.revealAt = Math.max(main.hideUntil + 520, placed.hit - 300);
    }

    if (special === 'double') {
      const separation = rand(105, 190) * (Math.random() < 0.5 ? -1 : 1);
      const bonus = new Target({
        angle: main.base + separation,
        t0: t,
        drift: -main.drift * 0.6,
        halfWidth: Math.max(6, halfWidth - 1.5),
        kind: 'bonus',
        reward: 1.6,
        label: 'BONUS'
      });
      if (Math.abs(shortest(bonus.base - main.base)) < main.halfWidth + bonus.halfWidth + 30) {
        bonus.base = norm(main.base + 150);
      }
      game.targets.push(bonus);
    }

    // Rare golden target after an exceptionally long perfect streak.
    const canGolden = !cfg && game.perfectStreak >= CONFIG.goldenStreak &&
      t - game.goldenLastAt > CONFIG.goldenCooldownMs &&
      (game.perfectStreak >= CONFIG.goldenGuarantee || Math.random() < CONFIG.goldenChance);
    if (canGolden) {
      main.kind = 'golden';
      main.reward = 2.5;
      main.label = 'GOLDEN';
      game.goldenLastAt = t;
    }

    const info = SPECIAL_INFO[special];
    if (info) showBanner(info.title, info.desc, info.cls);
    else if (main.kind === 'golden') showBanner(SPECIAL_INFO.golden.title, SPECIAL_INFO.golden.desc, 'gold');
    else hideBanner();

    updateHUD();
  }

  function handleTap() {
    if (screenName !== 'game' || !game || game.phase !== 'aim' || pauseStart !== null) return;
    audio.ensure();
    const t = now();
    const needleAngle = game.motion.angleAt(t);
    game.attempts++;
    store.stats.totalAttempts++;
    game.lastTapAt = t;
    audio.tap();
    els.tapHint.classList.add('hide');

    let best = null;
    game.targets.forEach(target => {
      const targetAngle = target.angleAt(t);
      const dist = Math.abs(shortest(needleAngle - targetAngle));
      if (dist <= target.halfWidth && (!best || dist < best.dist)) {
        best = { target, dist, targetAngle };
      }
    });

    game.motion.freezeAt(t);
    game.currentAngle = needleAngle;
    game.phase = 'resolve';
    game.resolveAt = t + (best && best.dist <= currentAccuracy().perfect ? CONFIG.perfectResolveDelay : CONFIG.resolveDelay);

    if (best) onHit(best, t, needleAngle);
    else onMiss(t, needleAngle);

    store.stats.highestStreak = Math.max(store.stats.highestStreak, game.bestStreak);
    updateHUD();
    saveStore();
  }

  function onHit(hit, t, needleAngle) {
    const { target, dist } = hit;
    const band = bandFor(dist);
    const base = BAND_POINTS[band];
    const reward = target.reward;

    game.hits++;
    game.streak++;
    game.bestStreak = Math.max(game.bestStreak, game.streak);
    game.nonPerfect += band === 'perfect' ? 0 : 1;

    if (band === 'perfect') {
      game.perfects++;
      game.perfectStreak++;
      store.stats.totalPerfect++;
      game.flashUntil = t + 150;
    } else {
      game.perfectStreak = 0;
    }

    const newMult = multiplierFor(game.perfectStreak);
    if (newMult > game.multiplier) {
      game.multiplier = newMult;
      pulseMultiplier();
      audio.multiplier();
      toast('MULTIPLIER ×' + newMult, band === 'perfect' ? 'Perfect streak is paying off.' : 'Streak bonus active.', 'gold');
    } else if (band === 'perfect' && game.perfectStreak > 1 && game.perfectStreak % 3 === 0) {
      audio.combo();
    }

    const gained = Math.round(base * reward * game.multiplier);
    game.score += gained;

    const color = target.kind === 'golden' ? '#f4c75a' : BAND_COLORS[band];
    spawnFloater(BAND_LABELS[band] + '  +' + fmt(gained), color, needleAngle);
    if (band === 'perfect') spawnParticles(needleAngle, target.kind === 'golden' ? '#f4c75a' : color);
    if (target.kind === 'golden') {
      toast('GOLDEN STRIKE', '×2.5 reward collected.', 'gold');
      unlockAchievement('golden_touch');
      unlockItem('needles', 'spark');
    }

    audio.hit(band, target.kind === 'golden');
    audio.setIntensity(game.streak);

    // Hidden clock skin: a perfect strike at the twelve position in Zen.
    if (game.mode === 'zen' && band === 'perfect' && Math.abs(shortest(hit.targetAngle)) <= 4) {
      unlockAchievement('clockwork');
    }

    if (game.mode === 'challenge' && game.roundIndex >= game.totalRounds) {
      game.pendingFinish = true;
      game.finishReason = 'complete';
    }
    if (game.roundIndex % 5 === 0 || (game.mode === 'challenge' && game.pendingFinish)) audio.roundComplete();
    checkUnlocks();
  }

  function onMiss(t, needleAngle) {
    game.misses++;
    game.nonPerfect++;
    game.streak = 0;
    game.bestStreak = Math.max(game.bestStreak, 0);
    game.perfectStreak = 0;
    game.multiplier = 1;
    if (game.mode === 'classic' || game.mode === 'challenge') game.lives--;
    audio.miss();
    audio.setIntensity(0);
    spawnFloater('MISS', BAND_COLORS.miss, needleAngle);

    if (game.mode === 'endless' || game.mode === 'oneshot' ||
      ((game.mode === 'classic' || game.mode === 'challenge') && game.lives <= 0)) {
      game.pendingFinish = true;
      game.finishReason = game.mode === 'challenge' && game.lives <= 0 ? 'failed' : 'miss';
    }
  }

  function endRun(reason) {
    if (!game || game.phase === 'over') return;
    game.phase = 'over';
    audio.stopNeedle();
    audio.setIntensity(0);

    const prevBest = store.stats.bestByMode[game.mode] || 0;
    const isNew = game.score > prevBest;
    if (isNew) store.stats.bestByMode[game.mode] = game.score;
    store.stats.highestStreak = Math.max(store.stats.highestStreak, game.bestStreak);
    saveStore();
    checkUnlocks();
    updateTitleStats();

    if (game.mode === 'challenge' && reason === 'complete') {
      unlockAchievement('challenge_done');
      unlockItem('needles', 'orb');
      if (game.nonPerfect === 0) unlockAchievement('flawless');
    }

    const titles = {
      complete: game.nonPerfect === 0 ? 'FLAWLESS SEQUENCE' : 'SEQUENCE CLEARED',
      miss: 'TIMING LOST',
      failed: 'SEQUENCE FAILED'
    };
    const subs = {
      complete: game.nonPerfect === 0
        ? 'Every strike was perfect. A secret has been revealed.'
        : game.mode === 'challenge'
          ? 'All eight precision tests completed.'
          : 'Run complete.',
      miss: game.mode === 'endless' ? 'Your streak ends here.' : 'One tap was enough to end the attempt.',
      failed: 'No lives remain. The dial waits for another run.'
    };

    els.resultKicker.textContent = game.mode === 'challenge' && reason === 'complete' ? 'CHALLENGE COMPLETE' : 'RUN COMPLETE';
    els.resultTitle.textContent = titles[reason] || 'RUN COMPLETE';
    els.resultSub.textContent = subs[reason] || '';
    els.resultScore.textContent = fmt(game.score);
    els.resultStreak.textContent = fmt(game.bestStreak);
    els.resultPerfect.textContent = fmt(game.perfects);
    els.resultRate.textContent = (game.attempts ? Math.round(game.perfects / game.attempts * 100) : 0) + '%';
    els.resultNew.hidden = !isNew;
    els.gameoverOverlay.hidden = false;
  }

  function goTitle() {
    game = null;
    screenName = 'title';
    pauseStart = null;
    pausedAccum = 0;
    audio.stopNeedle();
    audio.setIntensity(0);
    els.gameScreen.classList.remove('active');
    els.titleScreen.classList.add('active');
    els.gameoverOverlay.hidden = true;
    els.pauseOverlay.hidden = true;
    els.modalOverlay.hidden = true;
    hideBanner();
    updateTitleStats();
    applyTheme();
  }

  function togglePause(force) {
    if (screenName !== 'game' || !game || game.phase === 'over' || game.pendingFinish) return;
    const shouldPause = force == null ? pauseStart === null : force;
    if (shouldPause && pauseStart === null) {
      pauseStart = performance.now();
      els.pauseOverlay.hidden = false;
      audio.stopNeedle();
    } else if (!shouldPause && pauseStart !== null) {
      pausedAccum += performance.now() - pauseStart;
      pauseStart = null;
      els.pauseOverlay.hidden = true;
      lastWall = performance.now();
      if (game.phase === 'aim') audio.startNeedle();
    }
  }

  /* ------------------------------------------------------------- effects */
  function effectGeometry() {
    return lastGeom || { cx: 200, cy: 200, R: 150 };
  }

  function spawnFloater(text, color, angle) {
    if (!game) return;
    const g = effectGeometry();
    const r = g.R * 0.52;
    game.floaters.push({
      x: g.cx + Math.sin(angle * RAD) * r,
      y: g.cy - Math.cos(angle * RAD) * r,
      text, color, life: 900, maxLife: 900
    });
  }

  function spawnParticles(angle, color) {
    if (!game) return;
    const g = effectGeometry();
    const x = g.cx + Math.sin(angle * RAD) * g.R * 0.79;
    const y = g.cy - Math.cos(angle * RAD) * g.R * 0.79;
    for (let i = 0; i < 36; i++) {
      const a = rand(0, TAU);
      const sp = rand(35, 210);
      game.particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: rand(420, 850), maxLife: 850,
        size: rand(1, 3.2), color
      });
    }
  }

  function updateEffects(dt) {
    if (!game) return;
    game.particles = game.particles.filter(p => {
      p.life -= dt;
      p.x += p.vx * dt / 1000;
      p.y += p.vy * dt / 1000;
      p.vx *= 0.985;
      p.vy = p.vy * 0.985 + 22 * dt / 1000;
      return p.life > 0;
    });
    game.floaters = game.floaters.filter(f => {
      f.life -= dt;
      f.y -= 26 * dt / 1000;
      return f.life > 0;
    });
  }

  /* ------------------------------------------------------------- drawing */
  function fitCanvas(canvas, ctx) {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w: rect.width, h: rect.height };
  }

  function palette() {
    const theme = document.body.dataset.theme;
    if (theme === 'mono') return { accent: '#cfd8e3', accent2: '#8a96a3', gold: '#c2cbd4', needle: '#f5f7fa' };
    return SKINS[store.equipped.skin] || SKINS.neon;
  }

  function drawBase(ctx, cx, cy, R, C, opts) {
    const t = opts.t || 0;
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);

    const halo = ctx.createRadialGradient(cx, cy, R * 0.05, cx, cy, R * 1.25);
    halo.addColorStop(0, hexA(C.accent, 0.045));
    halo.addColorStop(0.6, hexA(C.accent, 0.015));
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.25, 0, TAU);
    ctx.fill();

    // subtle radar sweep
    if (!opts.invisibleDial) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((t / 2800) % TAU);
      const sweep = ctx.createLinearGradient(0, 0, R, 0);
      sweep.addColorStop(0, hexA(C.accent, 0.065));
      sweep.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sweep;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, R * 0.96, -0.36, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // structural rings
    ctx.save();
    ctx.lineWidth = 1;
    ctx.strokeStyle = hexA(C.accent, 0.32);
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.stroke();
    ctx.strokeStyle = hexA(C.accent, 0.09);
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.62, 0, TAU); ctx.stroke();
    ctx.setLineDash([3, 9]);
    ctx.strokeStyle = hexA(C.accent, 0.16);
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.79, 0, TAU); ctx.stroke();
    ctx.setLineDash([2, 7]);
    ctx.strokeStyle = hexA(C.accent2, 0.18);
    ctx.beginPath(); ctx.arc(cx, cy, R * 1.09, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // crosshair axes
    ctx.save();
    ctx.setLineDash([5, 12]);
    ctx.strokeStyle = hexA(C.accent, 0.1);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - R * 1.03, cy); ctx.lineTo(cx + R * 1.03, cy);
    ctx.moveTo(cx, cy - R * 1.03); ctx.lineTo(cx, cy + R * 1.03);
    ctx.stroke();
    ctx.restore();

    // corner brackets
    ctx.save();
    const b = R * 1.16, s = R * 0.085;
    ctx.strokeStyle = hexA(C.accent, 0.38);
    ctx.lineWidth = 1.5;
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sy]) => {
      const x = cx + sx * b, y = cy + sy * b;
      ctx.beginPath();
      ctx.moveTo(x - sx * s, y);
      ctx.lineTo(x, y);
      ctx.lineTo(x, y - sy * s);
      ctx.stroke();
    });
    ctx.restore();

    if (!opts.invisibleDial) {
      // cardinal data labels
      ctx.save();
      ctx.fillStyle = hexA(C.accent2, 0.65);
      ctx.font = '500 ' + Math.round(R * 0.046) + 'px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const labels = [['000', 0], ['090', 90], ['180', 180], ['270', 270]];
      labels.forEach(([txt, deg]) => {
        const a = deg * RAD;
        ctx.fillText(txt, cx + Math.sin(a) * R * 1.2, cy - Math.cos(a) * R * 1.2);
      });
      ctx.restore();

      const skin = store.equipped.skin;
      const count = skin === 'clock' ? 60 : 48;
      for (let i = 0; i < count; i++) {
        const deg = i / count * 360;
        const major = skin === 'clock' ? i % 5 === 0 : i % 4 === 0;
        const r1 = R * 0.945;
        const r2 = r1 - (major ? R * 0.08 : R * 0.035);
        const a = deg * RAD;
        const x1 = cx + Math.sin(a) * r1, y1 = cy - Math.cos(a) * r1;
        const x2 = cx + Math.sin(a) * r2, y2 = cy - Math.cos(a) * r2;
        ctx.strokeStyle = major ? hexA(C.accent, 0.62) : hexA(C.accent, 0.16);
        ctx.lineWidth = major ? 1.6 : 1;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      }
      if (skin === 'clock') {
        ctx.fillStyle = hexA(C.accent2, 0.6);
        ctx.font = '600 ' + Math.round(R * 0.085) + 'px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let n = 1; n <= 12; n++) {
          const a = n * 30 * RAD;
          ctx.fillText(String(n), cx + Math.sin(a) * R * 0.71, cy - Math.cos(a) * R * 0.71);
        }
      }
    }
  }

  function drawTarget(ctx, cx, cy, R, target, angle, C, t) {
    const color = target.kind === 'golden' ? C.gold : target.kind === 'bonus' ? C.accent2 : C.accent;
    const alpha = target.alphaAt(t);
    const a0 = (angle - target.halfWidth) * RAD - Math.PI / 2;
    const a1 = (angle + target.halfWidth) * RAD - Math.PI / 2;
    const pulse = target.kind === 'golden' ? 0.8 + 0.2 * Math.sin(t / 130) : 1;
    const track = R * 0.79;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'butt';

    // calibrated zone fill
    ctx.strokeStyle = hexA(color, 0.16 * pulse);
    ctx.lineWidth = R * 0.1;
    ctx.beginPath(); ctx.arc(cx, cy, track, a0, a1); ctx.stroke();

    // crisp precision rail
    ctx.strokeStyle = color;
    ctx.lineWidth = R * 0.02;
    ctx.beginPath(); ctx.arc(cx, cy, track, a0, a1); ctx.stroke();

    // end gates
    [angle - target.halfWidth, angle + target.halfWidth].forEach(a => {
      const rad = a * RAD;
      const nx = Math.sin(rad), ny = -Math.cos(rad);
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.2, R * 0.011);
      ctx.beginPath();
      ctx.moveTo(cx + nx * (track - R * 0.072), cy + ny * (track - R * 0.072));
      ctx.lineTo(cx + nx * (track + R * 0.072), cy + ny * (track + R * 0.072));
      ctx.stroke();
    });

    // centre diamond
    const a = angle * RAD;
    const x = cx + Math.sin(a) * track;
    const y = cy - Math.cos(a) * track;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#eef4fa';
    ctx.fillRect(-R * 0.011, -R * 0.011, R * 0.022, R * 0.022);
    ctx.restore();

    if (target.kind === 'golden') {
      for (let i = 0; i < 6; i++) {
        const sa = angle + (i - 2.5) * 4.5 + Math.sin(t / 240 + i) * 2;
        const sx = cx + Math.sin(sa * RAD) * R * 0.93;
        const sy = cy - Math.cos(sa * RAD) * R * 0.93;
        ctx.globalAlpha = alpha * (0.35 + 0.45 * Math.sin(t / 180 + i * 1.7));
        ctx.fillStyle = color;
        ctx.fillRect(sx - 1, sy - 1, 2.2, 2.2);
      }
    }
    ctx.restore();
  }

  function drawNeedle(ctx, cx, cy, R, angle, dir, C, t) {
    const style = store.equipped.needle;
    const len = R * 0.86;
    const a = angle * RAD;
    const dx = Math.sin(a), dy = -Math.cos(a);
    const px = -dy, py = dx;
    const tipX = cx + dx * len, tipY = cy + dy * len;

    ctx.save();
    ctx.lineCap = 'round';

    // subtle precision motion trail
    const trail = style === 'comet' ? 8 : 3;
    for (let i = trail; i >= 1; i--) {
      const ta = angle - dir * i * (style === 'comet' ? 2.8 : 1.7);
      const tr = len * (1 - i * 0.02);
      ctx.strokeStyle = hexA(C.accent, 0.02 + (trail - i) * 0.014);
      ctx.lineWidth = R * 0.022 * (1 - i / (trail + 2));
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.sin(ta * RAD) * tr, cy - Math.cos(ta * RAD) * tr);
      ctx.stroke();
    }

    // subtle backing rail
    ctx.strokeStyle = hexA(C.accent, 0.22);
    ctx.lineWidth = R * 0.032;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(tipX, tipY); ctx.stroke();

    const beam = ctx.createLinearGradient(cx, cy, tipX, tipY);
    beam.addColorStop(0, hexA(C.needle, 0.28));
    beam.addColorStop(0.55, C.needle);
    beam.addColorStop(1, '#ffffff');

    if (style === 'spark') {
      ctx.strokeStyle = beam;
      ctx.lineWidth = R * 0.014;
      ctx.setLineDash([R * 0.1, R * 0.03, R * 0.05, R * 0.07]);
      ctx.lineDashOffset = -(t / 10) % (R * 0.25);
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(tipX, tipY); ctx.stroke();
      ctx.setLineDash([]);
    } else if (style === 'orb') {
      ctx.strokeStyle = beam;
      ctx.lineWidth = R * 0.01;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(tipX, tipY); ctx.stroke();
      ctx.fillStyle = C.needle;
      ctx.beginPath(); ctx.arc(tipX, tipY, R * 0.03, 0, TAU); ctx.fill();
      ctx.strokeStyle = hexA(C.accent, 0.85);
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(tipX, tipY, R * 0.05, 0, TAU); ctx.stroke();
    } else {
      // blade
      const wBase = R * 0.013;
      const wTip = R * 0.0022;
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(cx + px * wBase, cy + py * wBase);
      ctx.lineTo(tipX + px * wTip, tipY + py * wTip);
      ctx.lineTo(tipX - px * wTip, tipY - py * wTip);
      ctx.lineTo(cx - px * wBase, cy - py * wBase);
      ctx.closePath();
      ctx.fill();
    }

    // tip reticle
    ctx.strokeStyle = hexA(C.accent, 0.9);
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(tipX, tipY, R * 0.026, 0, TAU); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(tipX - R * 0.04, tipY); ctx.lineTo(tipX - R * 0.032, tipY);
    ctx.moveTo(tipX + R * 0.032, tipY); ctx.lineTo(tipX + R * 0.04, tipY);
    ctx.moveTo(tipX, tipY - R * 0.04); ctx.lineTo(tipX, tipY - R * 0.032);
    ctx.moveTo(tipX, tipY + R * 0.032); ctx.lineTo(tipX, tipY + R * 0.04);
    ctx.stroke();

    ctx.restore();
  }

  function drawHub(ctx, cx, cy, R, C, t) {
    ctx.save();
    const pulse = (Math.sin(t / 320) + 1) / 2;

    // pulse ring
    ctx.strokeStyle = hexA(C.accent, 0.12 + pulse * 0.14);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, R * (0.085 + pulse * 0.02), 0, TAU); ctx.stroke();

    // rotating hex reticle
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t / 1600);
    ctx.strokeStyle = hexA(C.accent, 0.52);
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const ang = i / 6 * TAU;
      const x = Math.cos(ang) * R * 0.072;
      const y = Math.sin(ang) * R * 0.072;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    // crosshair
    ctx.strokeStyle = hexA(C.accent, 0.36);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - R * 0.14, cy); ctx.lineTo(cx - R * 0.06, cy);
    ctx.moveTo(cx + R * 0.06, cy); ctx.lineTo(cx + R * 0.14, cy);
    ctx.moveTo(cx, cy - R * 0.14); ctx.lineTo(cx, cy - R * 0.06);
    ctx.moveTo(cx, cy + R * 0.06); ctx.lineTo(cx, cy + R * 0.14);
    ctx.stroke();

    // core
    ctx.fillStyle = '#080b10';
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.044, 0, TAU); ctx.fill();
    ctx.strokeStyle = hexA(C.needle, 0.85);
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.044, 0, TAU); ctx.stroke();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = C.needle;
    ctx.fillRect(-R * 0.013, -R * 0.013, R * 0.026, R * 0.026);
    ctx.restore();

    ctx.restore();
  }

  function drawEffects(ctx) {
    if (!game) return;
    ctx.save();
    game.particles.forEach(p => {
      ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill();
    });
    ctx.restore();

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    game.floaters.forEach(f => {
      ctx.globalAlpha = clamp(f.life / f.maxLife, 0, 1);
      ctx.font = '700 ' + Math.round(effectGeometry().R * 0.052) + 'px ' + getComputedStyle(document.body).fontFamily;
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    });
    ctx.restore();
  }

  function drawTitle(t) {
    const dims = fitCanvas(els.titleCanvas, tctx);
    const w = dims.w, h = dims.h;
    const cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.39;
    const C = palette();
    drawBase(tctx, cx, cy, R, C, { t });

    const targetAngle = 42 + Math.sin(t / 2300) * 26;
    drawTarget(tctx, cx, cy, R, new Target({ angle: targetAngle, t0: t, halfWidth: 11 }), targetAngle, C, t);
    drawNeedle(tctx, cx, cy, R, titleAnim.angle, 1, C, t);
    drawHub(tctx, cx, cy, R, C, t);
  }

  function drawGame(t) {
    const dims = fitCanvas(els.gameCanvas, gctx);
    const w = dims.w, h = dims.h;
    const cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.39;
    lastGeom = { cx, cy, R };
    const C = palette();

    const invisible = game.special === 'invisible';
    drawBase(gctx, cx, cy, R, C, { invisibleDial: invisible, t });

    game.targets.forEach(target => {
      drawTarget(gctx, cx, cy, R, target, target.angleAt(t), C, t);
    });

    const needleAngle = game.motion.angleAt(t);
    const dir = Math.sign(game.motion.velocityAt(t)) || game.lastDir;
    drawNeedle(gctx, cx, cy, R, needleAngle, dir, C, t);
    drawHub(gctx, cx, cy, R, C, t);

    if (game.flashUntil > t) {
      gctx.save();
      gctx.globalAlpha = (game.flashUntil - t) / 150 * 0.18;
      gctx.fillStyle = C.gold;
      gctx.fillRect(0, 0, w, h);
      gctx.restore();
    }

    drawEffects(gctx);
  }

  /* -------------------------------------------------------------- main loop */
  // Gameplay state is advanced by a timer as well as the render loop. This
  // keeps rounds resolving correctly when a browser throttles animation
  // frames (background tabs, low-power devices, orientation changes).
  function logicTick() {
    if (screenName !== 'game' || !game || pauseStart !== null) return;
    const t = now();
    if (game.phase === 'resolve' && t >= game.resolveAt) {
      if (game.pendingFinish) endRun(game.finishReason);
      else startRound();
    }
    if (game.bannerUntil && t > game.bannerUntil) hideBanner();
    if (game.phase === 'aim' && !game.pendingFinish) {
      audio.setNeedleSpeed(Math.abs(game.motion.velocityAt(t)));
    } else {
      audio.setNeedleSpeed(0);
    }
  }

  function frame(wall) {
    requestAnimationFrame(frame);
    const dt = Math.min(50, wall - lastWall);
    lastWall = wall;
    const t = now();

    if (screenName === 'title') {
      titleAnim.angle = norm(titleAnim.angle + 46 * dt / 1000);
      drawTitle(wall);
      return;
    }

    if (screenName === 'game' && game) {
      logicTick();
      updateEffects(dt);
      drawGame(t);
    }
  }

  /* --------------------------------------------------------------- modal ui */
  function modalHeader(title, intro) {
    return '<h2 id="modalTitle">' + title + '</h2><p class="modal-intro">' + intro + '</p>';
  }

  function renderCollection() {
    const tabs = [['skins', 'Dial skins'], ['needles', 'Needles'], ['backgrounds', 'Backgrounds']];
    let html = modalHeader('The Collection', 'Cosmetics change how the game looks. They never change hit detection.');
    html += '<div class="tabs">' + tabs.map(([id, label]) =>
      '<button class="tab' + (modalTab === id ? ' active' : '') + '" data-tab="' + id + '" type="button">' + label + '</button>'
    ).join('') + '</div>';

    const items = COSMETICS[modalTab] || [];
    html += '<div class="item-grid">' + items.map(item => {
      const unlocked = hasUnlock(modalTab, item.id);
      const equipped = store.equipped[equipKeyFor(modalTab)] === item.id;
      const swatch = modalTab === 'skins' ? (SKINS[item.id] || {}).accent : null;
      return '<div class="item' + (equipped ? ' equipped' : '') + (unlocked ? '' : ' locked') + '">' +
        '<div class="item-name">' + (swatch ? '<i class="item-swatch" style="--swatch:' + swatch + '"></i>' : '') + item.name + '</div>' +
        '<div class="item-meta">' + (unlocked ? item.desc : '🔒 ' + item.req) + '</div>' +
        '<button class="item-btn" type="button" data-equip="' + item.id + '" ' + (unlocked ? '' : 'disabled') + '>' +
        (equipped ? 'EQUIPPED' : unlocked ? 'EQUIP' : 'LOCKED') + '</button></div>';
    }).join('') + '</div>';
    return html;
  }

  function renderAchievements() {
    const got = store.unlocks.achievements.length;
    let html = modalHeader('Achievements', got + ' of ' + ACHIEVEMENTS.length + ' discovered. Some are hidden.');
    html += '<div class="item-grid">' + ACHIEVEMENTS.map(a => {
      const unlocked = hasUnlock('achievements', a.id);
      return '<div class="item achievement-item' + (unlocked ? ' unlocked' : '') + '">' +
        '<div class="achievement-icon">' + (unlocked ? a.icon : '?') + '</div>' +
        '<div><div class="item-name">' + (unlocked ? a.name : 'Locked') + '</div>' +
        '<div class="item-meta">' + (unlocked ? a.desc : (/SECRET/.test(a.desc) ? 'SECRET — keep playing.' : a.desc)) + '</div></div></div>';
    }).join('') + '</div>';
    return html;
  }

  function renderSettings() {
    const s = store.settings;
    let html = modalHeader('Settings', 'Tune the feel. Nothing here changes hit detection except the accuracy preset.');
    html += '<div class="setting-row"><div class="setting-label"><strong>Master volume</strong><span>Overall output</span></div>' +
      '<input type="range" min="0" max="1" step="0.05" value="' + s.master + '" data-setting="master"></div>';
    html += '<div class="setting-row"><div class="setting-label"><strong>Music</strong><span>Minimal electronic pulse</span></div>' +
      '<input type="range" min="0" max="1" step="0.05" value="' + s.music + '" data-setting="music"></div>';
    html += '<div class="setting-row"><div class="setting-label"><strong>Sound effects</strong><span>Taps, hits and alerts</span></div>' +
      '<input type="range" min="0" max="1" step="0.05" value="' + s.sfx + '" data-setting="sfx"></div>';
    html += '<div class="setting-row"><div class="setting-label"><strong>Needle movement</strong><span>Subtle continuous tone</span></div>' +
      '<label class="switch"><input type="checkbox" data-setting="movement" ' + (s.movement ? 'checked' : '') + '><span></span></label></div>';
    html += '<div class="setting-row"><div class="setting-label"><strong>Accuracy preset</strong><span>Perfect / Excellent / Great / Good in degrees</span></div>' +
      '<select data-setting="tolerance">' +
      Object.keys(CONFIG.tolerancePresets).map(k => {
        const a = CONFIG.tolerancePresets[k];
        return '<option value="' + k + '"' + (s.tolerance === k ? ' selected' : '') + '>' +
          k[0].toUpperCase() + k.slice(1) + ' — ' + a.perfect + '° / ' + a.excellent + '° / ' + a.great + '° / ' + a.good + '°</option>';
      }).join('') + '</select></div>';
    html += '<div class="setting-row"><div class="setting-label"><strong>Mute all</strong><span>Sound button in the top bar</span></div>' +
      '<label class="switch"><input type="checkbox" data-setting="muted" ' + (s.muted ? 'checked' : '') + '><span></span></label></div>';
    return html;
  }

  function renderHow() {
    const a = currentAccuracy();
    let html = modalHeader('How to Play', 'One tap. One angle. No second chances in some modes.');
    const steps = [
      ['Watch', 'The needle rotates around the dial. A glowing target marks the zone.'],
      ['Time', 'Tap anywhere on the dial, or press Space, when the needle reaches the target centre.'],
      ['Score', 'Closer to the centre means a higher grade. Perfect hits build the multiplier.'],
      ['Survive', 'A miss resets your streak and multiplier. Mode rules decide what happens next.']
    ];
    html += '<div class="how-list">' + steps.map((s, i) =>
      '<div class="how-step"><div class="how-num">' + (i + 1) + '</div><div><strong>' + s[0] + '</strong><p>' + s[1] + '</p></div></div>'
    ).join('') + '</div>';
    html += '<div class="how-bands">' +
      [['PERFECT', a.perfect + '°', 'perfect'], ['EXCELLENT', a.excellent + '°', 'excellent'],
       ['GREAT', a.great + '°', 'great'], ['GOOD', a.good + '°', 'good']].map(([n, v, c]) =>
        '<div class="band-chip ' + c + '"><b class="acc-' + c + '">' + n + '</b>within ' + v + '</div>'
      ).join('') + '</div>';
    html += '<p class="modal-intro" style="margin-top:24px">Multiplier rises at 3, 5 and 10 consecutive perfect hits (×2, ×3, ×5). Only a miss resets it.</p>';
    return html;
  }

  function renderModal() {
    if (modalType === 'collection') els.modalContent.innerHTML = renderCollection();
    else if (modalType === 'achievements') els.modalContent.innerHTML = renderAchievements();
    else if (modalType === 'settings') els.modalContent.innerHTML = renderSettings();
    else if (modalType === 'how') els.modalContent.innerHTML = renderHow();
  }

  function openModal(type) {
    audio.ensure();
    modalType = type;
    modalTab = 'skins';
    renderModal();
    els.modalOverlay.hidden = false;
    if (screenName === 'game' && game && game.phase !== 'over' && pauseStart === null) {
      pauseStart = performance.now();
      autoPausedByModal = true;
      audio.stopNeedle();
      els.pauseOverlay.hidden = true;
    }
  }

  function closeModal() {
    els.modalOverlay.hidden = true;
    modalType = null;
    if (autoPausedByModal) {
      autoPausedByModal = false;
      if (pauseStart !== null) {
        pausedAccum += performance.now() - pauseStart;
        pauseStart = null;
        lastWall = performance.now();
        if (game && game.phase === 'aim') audio.startNeedle();
      }
    }
  }

  /* ---------------------------------------------------------------- events */
  document.addEventListener('pointerdown', () => audio.ensure());

  els.modeGrid.addEventListener('click', e => {
    const btn = e.target.closest('[data-mode]');
    if (btn) startGame(btn.dataset.mode);
  });

  document.querySelectorAll('[data-modal]').forEach(btn => {
    btn.addEventListener('click', () => openModal(btn.dataset.modal));
  });

  els.settingsBtn.addEventListener('click', () => openModal('settings'));
  els.modalClose.addEventListener('click', closeModal);
  els.modalOverlay.addEventListener('click', e => { if (e.target === els.modalOverlay) closeModal(); });

  els.modalContent.addEventListener('click', e => {
    const tab = e.target.closest('[data-tab]');
    if (tab) { modalTab = tab.dataset.tab; renderModal(); return; }
    const equip = e.target.closest('[data-equip]');
    if (equip && !equip.disabled) {
      const id = equip.dataset.equip;
      const key = equipKeyFor(modalTab);
      if (hasUnlock(modalTab, id)) {
        store.equipped[key] = id;
        saveStore();
        applySettings();
        renderModal();
        toast('EQUIPPED', equip.parentElement.querySelector('.item-name').textContent + ' is now active.', null);
      }
    }
  });

  els.modalContent.addEventListener('input', e => {
    const el = e.target;
    const key = el.dataset.setting;
    if (!key) return;
    if (el.type === 'checkbox') store.settings[key] = el.checked;
    else if (el.type === 'range') store.settings[key] = parseFloat(el.value);
    else store.settings[key] = el.value;
    saveStore();
    applySettings();
  });

  const FULLSCREEN_ENTER_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>';
  const FULLSCREEN_EXIT_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square"><path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/></svg>';

  function getFullscreenElement() {
    return document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.mozFullScreenElement ||
      document.msFullscreenElement ||
      null;
  }

  function isNativeFullscreenAllowed() {
    if (typeof document.fullscreenEnabled === 'boolean') return document.fullscreenEnabled;
    if (typeof document.webkitFullscreenEnabled === 'boolean') return document.webkitFullscreenEnabled;
    if (typeof document.mozFullScreenEnabled === 'boolean') return document.mozFullScreenEnabled;
    if (typeof document.msFullscreenEnabled === 'boolean') return document.msFullscreenEnabled;
    const el = document.documentElement;
    return !!(el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen || el.msRequestFullscreen);
  }

  function isPseudoFullscreen() {
    return document.body.classList.contains('pseudo-fullscreen');
  }

  function setPseudoFullscreen(active) {
    document.documentElement.classList.toggle('pseudo-fullscreen', !!active);
    document.body.classList.toggle('pseudo-fullscreen', !!active);
    lastWall = performance.now();
    updateFullscreenButton();
  }

  function isFullscreenActive() {
    return !!getFullscreenElement() || isPseudoFullscreen();
  }

  function updateFullscreenButton() {
    if (!els.fullscreenBtn || !els.fullscreenIcon) return;
    const active = isFullscreenActive();
    els.fullscreenIcon.innerHTML = active ? FULLSCREEN_EXIT_SVG : FULLSCREEN_ENTER_SVG;
    els.fullscreenBtn.classList.toggle('is-active', active);
    els.fullscreenBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
    els.fullscreenBtn.setAttribute('aria-label', active ? 'Exit fullscreen' : 'Enter fullscreen');
    els.fullscreenBtn.title = active ? 'Exit fullscreen' : 'Enter fullscreen';
  }

  function requestNativeFullscreenOn(target) {
    const reqFn = target.requestFullscreen ||
      target.webkitRequestFullscreen ||
      target.mozRequestFullScreen ||
      target.msRequestFullscreen;
    if (!reqFn) return Promise.reject(new Error('Unsupported'));
    try {
      const res = reqFn.call(target);
      if (res && typeof res.then === 'function') return res;
      return Promise.resolve();
    } catch (err) {
      return Promise.reject(err);
    }
  }

  function toggleFullscreen() {
    const activeEl = getFullscreenElement();
    if (activeEl) {
      const exitFn = document.exitFullscreen ||
        document.webkitExitFullscreen ||
        document.mozCancelFullScreen ||
        document.msExitFullscreen;
      if (exitFn) {
        try {
          const res = exitFn.call(document);
          if (res && typeof res.catch === 'function') {
            res.catch(() => setPseudoFullscreen(false));
          }
        } catch (_e) {
          setPseudoFullscreen(false);
        }
      }
      if (isPseudoFullscreen()) setPseudoFullscreen(false);
      return;
    }

    if (isPseudoFullscreen()) {
      setPseudoFullscreen(false);
      return;
    }

    if (!isNativeFullscreenAllowed()) {
      setPseudoFullscreen(true);
      toast('FULLSCREEN VIEW', 'Expanded viewport active (OS fullscreen restricted by embed/browser).', null);
      return;
    }

    requestNativeFullscreenOn(document.documentElement)
      .catch(() => requestNativeFullscreenOn(document.body))
      .catch(() => {
        setPseudoFullscreen(true);
        toast('FULLSCREEN VIEW', 'Expanded viewport active (OS fullscreen restricted by embed/browser).', null);
      });
  }

  if (els.fullscreenBtn) {
    els.fullscreenBtn.addEventListener('click', () => {
      toggleFullscreen();
      els.fullscreenBtn.blur();
    });
  }

  ['fullscreenchange', 'webkitfullscreenchange', 'mozfullscreenchange', 'MSFullscreenChange'].forEach(evt => {
    document.addEventListener(evt, () => {
      if (!getFullscreenElement() && isPseudoFullscreen()) {
        document.documentElement.classList.remove('pseudo-fullscreen');
        document.body.classList.remove('pseudo-fullscreen');
      }
      lastWall = performance.now();
      updateFullscreenButton();
    });
  });

  els.soundBtn.addEventListener('click', () => {
    audio.ensure();
    store.settings.muted = !store.settings.muted;
    saveStore();
    applySettings();
  });

  els.gameCanvas.addEventListener('pointerdown', e => {
    e.preventDefault();
    handleTap();
  });

  els.titleCanvas.addEventListener('pointerdown', e => {
    e.preventDefault();
    audio.ensure();
    const r = els.titleCanvas.getBoundingClientRect();
    const cx = r.width / 2, cy = r.height / 2;
    const R = Math.min(r.width, r.height) * 0.39;
    const x = e.clientX - r.left, y = e.clientY - r.top;
    if (Math.hypot(x - cx, y - cy) <= R * 0.17) registerCenterTap();
  });

  function registerCenterTap() {
    const t = now();
    titleAnim.centerTaps = titleAnim.centerTaps.filter(x => t - x <= CONFIG.centerTapWindow);
    titleAnim.centerTaps.push(t);
    audio.tone(1320 + titleAnim.centerTaps.length * 110, 0.09, 'sine', 0.035);
    if (titleAnim.centerTaps.length >= CONFIG.centerTapTarget && !hasUnlock('achievements', 'mono')) {
      titleAnim.centerTaps = [];
      unlockAchievement('mono');
      store.equipped.skin = 'mono';
      store.equipped.background = 'mono';
      saveStore();
      applySettings();
    }
  }

  els.pauseBtn.addEventListener('click', () => togglePause());
  els.resumeBtn.addEventListener('click', () => togglePause(false));
  els.quitBtn.addEventListener('click', () => goTitle());
  els.retryBtn.addEventListener('click', () => { if (game) startGame(game.mode); });
  els.menuBtn.addEventListener('click', goTitle);

  document.addEventListener('keydown', e => {
    if (e.code === 'Space' || e.code === 'Enter') {
      if (!els.modalOverlay.hidden) return;
      if (screenName !== 'game' && els.gameoverOverlay.hidden) return;
      e.preventDefault();
      if (screenName === 'game' && game && game.phase !== 'over') handleTap();
      else if (!els.gameoverOverlay.hidden && game) startGame(game.mode);
      return;
    }
    if (e.key === 'Escape') {
      if (!els.modalOverlay.hidden) closeModal();
      else if (screenName === 'game') togglePause();
      else if (isPseudoFullscreen()) setPseudoFullscreen(false);
      return;
    }
    if ((e.key === 'p' || e.key === 'P') && screenName === 'game' && els.modalOverlay.hidden) togglePause();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screenName === 'game' && game && game.phase !== 'over' && pauseStart === null) {
      togglePause(true);
    }
  });

  window.addEventListener('resize', () => { lastWall = performance.now(); });
  window.addEventListener('orientationchange', () => { lastWall = performance.now(); });

  /* ------------------------------------------------------------------ boot */
  applySettings();
  updateFullscreenButton();
  updateTitleStats();
  updateAccuracyLegend();
  setInterval(logicTick, 60);
  requestAnimationFrame(frame);
})();
