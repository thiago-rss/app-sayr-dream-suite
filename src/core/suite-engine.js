/**
 * suite-engine.js — Núcleo puro e testável da Sayr Studio Suite (Clock Mestre, Gravador de Gestos XY, Setlist e Radar 3D).
 */

export const DEFAULT_SETLIST = [
  {
    id: 'alvorada-hijaz',
    name: '1. Alvorada Hijaz',
    bpm: 84,
    macroX: 0.25,
    macroY: 0.32,
    binaural: { enabled: true, azimuthDeg: 18, elevationDeg: 14, distance: 1.8, autoOrbitHz: 0.08 },
    targets: {
      'sayr-tape': { presetId: 'hijaz-canon' },
      'sayr-kinetix': { presetId: 'hijaz-pendulums' },
      'sayr-body': { presetId: 'obsidian-vault' },
      'sayr-optic': { presetId: 'hijaz-prism' }
    }
  },
  {
    id: 'tempestade-magnetica',
    name: '2. Tempestade Magnética',
    bpm: 126,
    macroX: 0.78,
    macroY: 0.65,
    binaural: { enabled: true, azimuthDeg: 90, elevationDeg: 25, distance: 1.5, autoOrbitHz: 0.28 },
    targets: {
      'sayr-tape': { presetId: 'magnetic-storm' },
      'sayr-kinetix': { presetId: 'hybrid-collider' },
      'sayr-body': { presetId: 'crystalline-prism' },
      'sayr-optic': { presetId: 'pulsar-lattice' }
    }
  },
  {
    id: 'reliquia-subterranea',
    name: '3. Relíquia Subterrânea',
    bpm: 64,
    macroX: 0.42,
    macroY: 0.72,
    binaural: { enabled: true, azimuthDeg: 210, elevationDeg: -12, distance: 2.4, autoOrbitHz: 0.06 },
    targets: {
      'sayr-tape': { presetId: 'obsidian-drone' },
      'sayr-kinetix': { presetId: 'vortex-swarm' },
      'sayr-body': { presetId: 'cathedral-nave' },
      'sayr-optic': { presetId: 'obsidian-choir' }
    }
  },
  {
    id: 'prisma-cosmico',
    name: '4. Prisma Cósmico',
    bpm: 108,
    macroX: 0.62,
    macroY: 0.48,
    binaural: { enabled: true, azimuthDeg: 320, elevationDeg: 32, distance: 1.6, autoOrbitHz: 0.16 },
    targets: {
      'sayr-tape': { presetId: 'astral-cathedral' },
      'sayr-kinetix': { presetId: 'orbital-chimes' },
      'sayr-body': { presetId: 'amber-lute' },
      'sayr-optic': { presetId: 'aurora-ribbons' }
    }
  }
];

export class MasterClock {
  constructor(initialBpm = 100, onTick = () => {}) {
    this.bpm = Math.max(40, Math.min(220, initialBpm));
    this.playing = false;
    this.beat = 0;
    this.onTick = onTick;
    this._timer = null;
    this._taps = [];
  }

  get intervalMs() {
    return 60000 / this.bpm;
  }

  setBpm(bpm) {
    this.bpm = Math.max(40, Math.min(220, Math.round(bpm)));
    if (this.playing) {
      this._restartTimer();
    }
    return this.bpm;
  }

  tap(nowMs = performance.now()) {
    if (this._taps.length > 0 && nowMs - this._taps[this._taps.length - 1] > 2200) {
      this._taps.length = 0;
    }
    this._taps.push(nowMs);
    if (this._taps.length > 6) this._taps.shift();
    if (this._taps.length >= 2) {
      let sum = 0;
      for (let i = 1; i < this._taps.length; i++) sum += this._taps[i] - this._taps[i - 1];
      const avgMs = sum / (this._taps.length - 1);
      if (avgMs > 0) this.setBpm(60000 / avgMs);
    }
    return this.bpm;
  }

  start() {
    if (this.playing) return;
    this.playing = true;
    this.beat = 0;
    this._emit();
    this._restartTimer();
  }

  stop() {
    this.playing = false;
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
    this.onTick({ playing: false, bpm: this.bpm, beat: this.beat });
  }

  toggle() {
    if (this.playing) this.stop();
    else this.start();
    return this.playing;
  }

  _restartTimer() {
    if (this._timer) clearInterval(this._timer);
    this._timer = setInterval(() => {
      this.beat += 1;
      this._emit();
    }, this.intervalMs);
  }

  _emit() {
    this.onTick({ playing: this.playing, bpm: this.bpm, beat: this.beat });
  }
}

export class GestureLoopRecorder {
  constructor() {
    this.recording = false;
    this.looping = false;
    this.points = [];
    this._startMs = 0;
    this.durationMs = 0;
  }

  startRecording(nowMs = performance.now()) {
    this.recording = true;
    this.looping = false;
    this.points = [];
    this._startMs = nowMs;
    this.durationMs = 0;
  }

  recordPoint(x, y, nowMs = performance.now()) {
    if (!this.recording) return;
    const t = Math.max(0, nowMs - this._startMs);
    this.points.push({
      t,
      x: Math.max(0, Math.min(1, x)),
      y: Math.max(0, Math.min(1, y))
    });
    this.durationMs = Math.max(250, t);
  }

  stopRecording(nowMs = performance.now()) {
    this.recording = false;
    if (this.points.length >= 2) {
      this.durationMs = Math.max(250, nowMs - this._startMs);
      this.looping = true;
      return true;
    }
    this.looping = false;
    return false;
  }

  clear() {
    this.recording = false;
    this.looping = false;
    this.points = [];
    this.durationMs = 0;
  }

  sampleAt(nowMs = performance.now()) {
    if (!this.looping || this.points.length < 2 || this.durationMs <= 0) return null;
    const pos = ((nowMs - this._startMs) % this.durationMs + this.durationMs) % this.durationMs;
    for (let i = 1; i < this.points.length; i++) {
      const a = this.points[i - 1];
      const b = this.points[i];
      if (pos <= b.t) {
        const span = Math.max(1, b.t - a.t);
        const f = Math.max(0, Math.min(1, (pos - a.t) / span));
        return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
      }
    }
    const last = this.points[this.points.length - 1];
    return { x: last.x, y: last.y };
  }
}

export class SetlistManager {
  constructor(initialCues = DEFAULT_SETLIST) {
    this.cues = initialCues.map((c) => JSON.parse(JSON.stringify(c)));
    this.activeIndex = 0;
  }

  get current() {
    return this.cues[this.activeIndex] || null;
  }

  select(index) {
    if (index < 0 || index >= this.cues.length) return null;
    this.activeIndex = index;
    return this.current;
  }

  step(delta) {
    if (this.cues.length === 0) return null;
    this.activeIndex = (this.activeIndex + delta + this.cues.length) % this.cues.length;
    return this.current;
  }

  addCue(cue) {
    const clean = {
      id: cue.id || `cue-${Date.now()}`,
      name: cue.name || `Cena ${this.cues.length + 1}`,
      bpm: Math.max(40, Math.min(220, Number(cue.bpm) || 100)),
      macroX: Number.isFinite(cue.macroX) ? cue.macroX : 0.5,
      macroY: Number.isFinite(cue.macroY) ? cue.macroY : 0.5,
      binaural: cue.binaural || { enabled: false, azimuthDeg: 0, elevationDeg: 10, distance: 1.8, autoOrbitHz: 0.1 },
      targets: cue.targets || {}
    };
    this.cues.push(clean);
    this.activeIndex = this.cues.length - 1;
    return clean;
  }
}

export function radarPointToSpatial(nx, ny) {
  // nx, ny in [-1, 1] relative to radar center (ny = -1 is front/north)
  const r = Math.min(1, Math.hypot(nx, ny));
  const rad = Math.atan2(nx, -ny);
  const azimuthDeg = ((rad * 180) / Math.PI + 360) % 360;
  const distance = Number((0.6 + r * 4.4).toFixed(2));
  return { azimuthDeg: Math.round(azimuthDeg), distance };
}
