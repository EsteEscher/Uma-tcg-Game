/**
 * Synthétiseur sonore Web Audio API — Aucun fichier audio externe requis.
 * Génère les effets pour les boosters, cartes rares, lancer de pièce, attaques, soins et K.O.
 */

((ns) => {
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  _ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  isMuted() {
    return this.muted;
  }

  _tone({ freq = 440, endFreq = null, type = 'sine', duration = 0.12, gain = 0.12, delay = 0 }) {
    const ctx = this._ensureContext();
    if (!ctx) return;

    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
    }

    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(gain, start + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  _noise({ duration = 0.08, gain = 0.08, filterFreq = 1800, delay = 0 }) {
    const ctx = this._ensureContext();
    if (!ctx) return;

    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = 1.2;

    const g = ctx.createGain();
    const start = ctx.currentTime + delay;
    g.gain.setValueAtTime(gain, start);
    g.gain.exponentialRampToValueAtTime(0.001, start + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start(start);
  }

  playClick() {
    this._tone({ freq: 620, endFreq: 860, type: 'triangle', duration: 0.06, gain: 0.08 });
  }

  playSoftPop() {
    this._tone({ freq: 420, endFreq: 540, type: 'sine', duration: 0.07, gain: 0.07 });
  }

  playTearTick(progress = 0.5) {
    this._noise({ duration: 0.045, gain: 0.07, filterFreq: 1800 + progress * 2200 });
  }

  playPackBurst() {
    this._noise({ duration: 0.18, gain: 0.16, filterFreq: 2400 });
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this._tone({ freq: n, type: 'triangle', duration: 0.22, gain: 0.11, delay: idx * 0.055 });
    });
  }

  playCardReveal(rarity = 'Common') {
    this._noise({ duration: 0.06, gain: 0.05, filterFreq: 3200 });
    if (rarity === 'Illustration Rare') {
      const notes = [587.33, 739.99, 880, 1174.66, 1479.98];
      notes.forEach((n, idx) => {
        this._tone({ freq: n, type: 'triangle', duration: 0.3, gain: 0.12, delay: idx * 0.06 });
      });
    } else if (rarity === 'Super Rare') {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, idx) => {
        this._tone({ freq: n, type: 'sine', duration: 0.24, gain: 0.1, delay: idx * 0.06 });
      });
    } else if (rarity === 'Rare') {
      this._tone({ freq: 523.25, endFreq: 783.99, type: 'sine', duration: 0.14, gain: 0.09 });
    } else {
      this._tone({ freq: 380, endFreq: 520, type: 'sine', duration: 0.09, gain: 0.07 });
    }
  }

  playSupportBoost() {
    this._tone({ freq: 440, endFreq: 880, type: 'sine', duration: 0.14, gain: 0.1 });
    this._tone({ freq: 880, endFreq: 1175, type: 'triangle', duration: 0.14, gain: 0.08, delay: 0.07 });
  }

  playSingleCoinTick() {
    this._tone({ freq: 1550, type: 'sine', duration: 0.05, gain: 0.07 });
    this._tone({ freq: 1950, type: 'sine', duration: 0.05, gain: 0.05, delay: 0.08 });
  }

  playCoinSpin() {
    for (let i = 0; i < 6; i++) {
      this._tone({
        freq: 1400 + (i % 2) * 350,
        type: 'sine',
        duration: 0.045,
        gain: 0.06,
        delay: i * 0.09,
      });
    }
  }

  playCoinResult(isHeads) {
    if (isHeads) {
      this._tone({ freq: 880, type: 'triangle', duration: 0.14, gain: 0.11 });
      this._tone({ freq: 1318.5, type: 'triangle', duration: 0.22, gain: 0.11, delay: 0.08 });
    } else {
      this._tone({ freq: 440, endFreq: 280, type: 'sine', duration: 0.2, gain: 0.09 });
    }
  }

  playAttack(isStrong = false) {
    this._noise({ duration: 0.12, gain: isStrong ? 0.18 : 0.12, filterFreq: 900 });
    this._tone({ freq: isStrong ? 220 : 180, endFreq: 55, type: 'sawtooth', duration: 0.18, gain: 0.12 });
    if (isStrong) {
      this._tone({ freq: 660, endFreq: 330, type: 'square', duration: 0.12, gain: 0.07, delay: 0.04 });
    }
  }

  playHeal() {
    [523.25, 659.25, 783.99].forEach((f, idx) => {
      this._tone({ freq: f, type: 'sine', duration: 0.2, gain: 0.08, delay: idx * 0.07 });
    });
  }

  playKO() {
    this._noise({ duration: 0.22, gain: 0.16, filterFreq: 650 });
    this._tone({ freq: 310, endFreq: 70, type: 'sawtooth', duration: 0.35, gain: 0.14 });
    this._tone({ freq: 220, endFreq: 55, type: 'triangle', duration: 0.4, gain: 0.12, delay: 0.08 });
  }

  playTurnChange() {
    this._tone({ freq: 480, type: 'sine', duration: 0.08, gain: 0.06 });
    this._tone({ freq: 640, type: 'sine', duration: 0.1, gain: 0.06, delay: 0.06 });
  }

  playVictory() {
    const melody = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    const times = [0, 0.1, 0.2, 0.32, 0.48, 0.6];
    melody.forEach((freq, i) => {
      this._tone({ freq, type: 'triangle', duration: i === melody.length - 1 ? 0.42 : 0.15, gain: 0.12, delay: times[i] });
    });
  }

  playDefeat() {
    const melody = [440, 392, 349.23, 293.66];
    melody.forEach((freq, i) => {
      this._tone({ freq, type: 'sine', duration: 0.24, gain: 0.09, delay: i * 0.14 });
    });
  }
}

  ns.soundEngine = new SoundEngine();
})(window.UmaTCG = window.UmaTCG || {});
