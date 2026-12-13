// WebAudio player loading handcrafted .wav SFX and looping marimba BGM,
// unlocked cleanly on first pointer/keyboard interaction with zero autoplay warnings.

const SFX_FILES = {
  shoot: './assets/audio/sfx_shoot.wav',
  splat: './assets/audio/sfx_splat.wav',
  dash: './assets/audio/sfx_dash.wav',
  flag_pickup: './assets/audio/sfx_flag_pickup.wav',
  flag_return: './assets/audio/sfx_flag_return.wav',
  capture: './assets/audio/sfx_capture.wav',
  ko: './assets/audio/sfx_ko.wav',
  ui_click: './assets/audio/sfx_ui_click.wav',
};

const BGM_FILE = './assets/audio/bgm_craft_loop.wav';

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.bgmGain = null;
    this.sfxGain = null;
    this.buffers = new Map();
    this.bgmBuffer = null;
    this.bgmSource = null;
    this.bgmWantPlaying = false;
    this.muted = false;
    this.hapticsEnabled = true;
    this.loaded = false;
    this._loadingPromise = null;
    this._rawArrayBuffers = new Map();
    this._rawBgmBuffer = null;
    this._lastWaterStepTime = 0;
    this._waterNoiseBuf = null;

    this._bindUnlock();
  }

  _bindUnlock() {
    const unlock = () => {
      this.ensureContext();
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().then(() => {
          this._decodePending().then(() => {
            if (this.bgmWantPlaying && !this.bgmSource) {
              this._startBgmNode();
            }
          });
        }).catch(() => {});
      } else {
        this._decodePending().then(() => {
          if (this.bgmWantPlaying && !this.bgmSource) {
            this._startBgmNode();
          }
        });
      }
    };

    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  ensureContext() {
    if (this.ctx) return this.ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.9;
      this.masterGain.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.85;
      this.sfxGain.connect(this.masterGain);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = 0.24;
      this.bgmGain.connect(this.masterGain);
    } catch {
      this.ctx = null;
    }
    return this.ctx;
  }

  async preload() {
    if (this._loadingPromise) return this._loadingPromise;
    this._loadingPromise = (async () => {
      const entries = Object.entries(SFX_FILES);
      await Promise.all([
        ...entries.map(async ([key, url]) => {
          try {
            const res = await fetch(url);
            if (!res.ok) return;
            const arr = await res.arrayBuffer();
            this._rawArrayBuffers.set(key, arr);
          } catch {
            // Keep silent fallback if audio fetch fails
          }
        }),
        (async () => {
          try {
            const res = await fetch(BGM_FILE);
            if (!res.ok) return;
            this._rawBgmBuffer = await res.arrayBuffer();
          } catch {
            // Ignore
          }
        })(),
      ]);
      this.loaded = true;
      if (this.ctx) {
        await this._decodePending();
      }
    })();
    return this._loadingPromise;
  }

  async _decodePending() {
    if (!this.ctx) return;
    const tasks = [];
    for (const [key, raw] of this._rawArrayBuffers.entries()) {
      if (this.buffers.has(key)) continue;
      tasks.push(
        this.ctx.decodeAudioData(raw.slice(0))
          .then((buf) => {
            this.buffers.set(key, buf);
            this._rawArrayBuffers.delete(key);
          })
          .catch(() => {})
      );
    }
    if (this._rawBgmBuffer && !this.bgmBuffer) {
      const raw = this._rawBgmBuffer;
      this._rawBgmBuffer = null;
      tasks.push(
        this.ctx.decodeAudioData(raw.slice(0))
          .then((buf) => {
            this.bgmBuffer = buf;
          })
          .catch(() => {})
      );
    }
    if (tasks.length) {
      await Promise.all(tasks);
    }
  }

  playSfx(name, volumeDb = -6.0, pitchVar = 0.08) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const buf = this.buffers.get(name);
    if (!buf) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const rate = 1.0 + (Math.random() * 2.0 - 1.0) * pitchVar;
      src.playbackRate.value = Math.max(0.65, Math.min(1.5, rate));

      const gain = this.ctx.createGain();
      const lin = Math.pow(10, volumeDb / 20);
      gain.gain.value = Math.max(0.02, Math.min(1.4, lin));

      src.connect(gain);
      gain.connect(this.sfxGain);
      src.start();
    } catch {
      // Ignore WebAudio transient errors
    }
  }

  startBgm() {
    this.bgmWantPlaying = true;
    this.ensureContext();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this._decodePending().then(() => {
      if (this.bgmWantPlaying && !this.bgmSource) {
        this._startBgmNode();
      }
    });
  }

  _startBgmNode() {
    if (!this.ctx || !this.bgmBuffer || this.bgmSource) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.bgmBuffer;
      src.loop = true;
      src.connect(this.bgmGain);
      src.start();
      this.bgmSource = src;
      src.onended = () => {
        if (this.bgmSource === src) {
          this.bgmSource = null;
        }
      };
    } catch {
      // Ignore
    }
  }

  stopBgm() {
    this.bgmWantPlaying = false;
    if (this.bgmSource) {
      try {
        this.bgmSource.stop();
        this.bgmSource.disconnect();
      } catch {
        // Ignore
      }
      this.bgmSource = null;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.9, this.ctx.currentTime, 0.02);
    }
    return this.muted;
  }

  setHapticsEnabled(enabled) {
    this.hapticsEnabled = Boolean(enabled);
    return this.hapticsEnabled;
  }

  haptic(pattern = 15) {
    if (!this.hapticsEnabled) return false;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        return Boolean(navigator.vibrate(pattern));
      }
    } catch {
      // Ignore unsupported vibration / sandbox errors
    }
    return false;
  }

  playHitTick(isKill = false) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running' || !this.sfxGain) return;
    try {
      const now = this.ctx.currentTime;
      const out = this.ctx.createGain();
      out.connect(this.sfxGain);

      if (isKill) {
        // Punchy low pop + bright two-note KO confirmation ding
        const thump = this.ctx.createOscillator();
        const tGain = this.ctx.createGain();
        thump.type = 'sine';
        thump.frequency.setValueAtTime(290, now);
        thump.frequency.exponentialRampToValueAtTime(105, now + 0.085);
        tGain.gain.setValueAtTime(0.001, now);
        tGain.gain.linearRampToValueAtTime(0.24, now + 0.006);
        tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
        thump.connect(tGain);
        tGain.connect(out);
        thump.start(now);
        thump.stop(now + 0.10);

        const ding = this.ctx.createOscillator();
        const dGain = this.ctx.createGain();
        ding.type = 'triangle';
        ding.frequency.setValueAtTime(880, now);
        ding.frequency.setValueAtTime(1318.5, now + 0.048);
        dGain.gain.setValueAtTime(0.001, now);
        dGain.gain.linearRampToValueAtTime(0.18, now + 0.008);
        dGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        ding.connect(dGain);
        dGain.connect(out);
        ding.start(now);
        ding.stop(now + 0.17);
      } else {
        // Crisp tactile paint-tag tick
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(980, now);
        osc.frequency.exponentialRampToValueAtTime(540, now + 0.048);

        out.gain.setValueAtTime(0.001, now);
        out.gain.linearRampToValueAtTime(0.16, now + 0.004);
        out.gain.exponentialRampToValueAtTime(0.001, now + 0.056);

        osc.connect(out);
        osc.start(now);
        osc.stop(now + 0.062);
      }
    } catch {
      // Ignore WebAudio transient errors
    }
  }

  playPowerupChime(type = 0) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running' || !this.sfxGain) return;
    try {
      const now = this.ctx.currentTime;
      const chords = [
        [523.25, 659.25, 783.99, 1046.5], // 0: IMMUNITY (warm gold major)
        [587.33, 880.0, 1174.66],          // 1: TWIN_SHOT (bright coral fifth/oct)
        [659.25, 830.61, 987.77, 1318.51], // 2: OBSTACLE_JUMP (airy mint)
        [698.46, 880.0, 1046.5, 1396.91],  // 3: TURBO (zippy cyan)
      ];
      const idx = Math.max(0, Math.min(chords.length - 1, type | 0));
      const notes = chords[idx];
      const step = 0.052;

      for (let i = 0; i < notes.length; i++) {
        const t0 = now + i * step;
        const freq = notes[i];

        const osc = this.ctx.createOscillator();
        const shimmer = this.ctx.createOscillator();
        const g = this.ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t0);
        shimmer.type = 'triangle';
        shimmer.frequency.setValueAtTime(freq * 2.0, t0);

        const sGain = this.ctx.createGain();
        sGain.gain.value = 0.22;

        g.gain.setValueAtTime(0.001, t0);
        g.gain.linearRampToValueAtTime(0.14, t0 + 0.007);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.19);

        osc.connect(g);
        shimmer.connect(sGain);
        sGain.connect(g);
        g.connect(this.sfxGain);

        osc.start(t0);
        shimmer.start(t0);
        osc.stop(t0 + 0.21);
        shimmer.stop(t0 + 0.21);
      }
    } catch {
      // Ignore WebAudio transient errors
    }
  }

  playJumpBoing() {
    if (this.muted || !this.ctx || this.ctx.state !== 'running' || !this.sfxGain) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const overtone = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const oGain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(590, now + 0.09);
      osc.frequency.exponentialRampToValueAtTime(460, now + 0.15);
      osc.frequency.exponentialRampToValueAtTime(550, now + 0.22);

      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(440, now);
      overtone.frequency.exponentialRampToValueAtTime(920, now + 0.14);
      oGain.gain.value = 0.25;

      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.17, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.23);

      osc.connect(g);
      overtone.connect(oGain);
      oGain.connect(g);
      g.connect(this.sfxGain);

      osc.start(now);
      overtone.start(now);
      osc.stop(now + 0.24);
      overtone.stop(now + 0.24);
    } catch {
      // Ignore WebAudio transient errors
    }
  }

  _ensureWaterNoiseBuffer() {
    if (this._waterNoiseBuf || !this.ctx) return this._waterNoiseBuf;
    const sr = this.ctx.sampleRate || 44100;
    const len = Math.max(1, Math.floor(sr * 0.14));
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      // Softly tapered white noise for gentle water splash swish
      const env = Math.sin((i / len) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    this._waterNoiseBuf = buf;
    return buf;
  }

  playWaterStep() {
    if (this.muted || !this.ctx || this.ctx.state !== 'running' || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    if (now - this._lastWaterStepTime < 0.28) return;
    this._lastWaterStepTime = now;

    try {
      // 1. Soft bandpass-filtered splash swish
      const noiseBuf = this._ensureWaterNoiseBuffer();
      if (noiseBuf) {
        const src = this.ctx.createBufferSource();
        src.buffer = noiseBuf;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.Q.setValueAtTime(2.2, now);
        filter.frequency.setValueAtTime(1120 + Math.random() * 220, now);
        filter.frequency.exponentialRampToValueAtTime(520, now + 0.11);

        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(0.001, now);
        nGain.gain.linearRampToValueAtTime(0.11, now + 0.015);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

        src.connect(filter);
        filter.connect(nGain);
        nGain.connect(this.sfxGain);
        src.start(now);
        src.stop(now + 0.13);
      }

      // 2. Soft water bubble plop (rising pitch sine blip)
      const osc = this.ctx.createOscillator();
      const bGain = this.ctx.createGain();
      const baseFreq = 290 + Math.random() * 85;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 2.1, now + 0.068);

      bGain.gain.setValueAtTime(0.001, now);
      bGain.gain.linearRampToValueAtTime(0.075, now + 0.010);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

      osc.connect(bGain);
      bGain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.08);
    } catch {
      // Ignore WebAudio transient errors
    }
  }
}

export const audioEngine = new AudioEngine();
