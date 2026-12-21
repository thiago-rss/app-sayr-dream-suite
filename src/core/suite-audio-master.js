/**
 * suite-audio-master.js — Barramento Master da Sayr Dream Suite (AudioWorklet Limiter + LUFS + Curvas Macro)
 * com Roteador de Áudio Real Same-Origin (`window.__SAYR_DREAM_AUDIO_BUS__`) conectando os 4 motores via MediaStream.
 */

export function shapeMacroCurve(value, curve = 'linear') {
  const v = Math.max(0, Math.min(1, Number(value) || 0));
  if (curve === 'exp') return v * v;
  if (curve === 'log') return Math.sqrt(v);
  if (curve === 'scurve') return v * v * (3 - 2 * v);
  return v;
}

const SLUG_TO_PATCH_SRC = {
  'sayr-optic': 'optic-out',
  'sayr-tape': 'tape-out',
  'sayr-kinetix': 'kinetix-cv',
  'sayr-body': 'body-out'
};

export class SuiteAudioMasterBus {
  constructor({ onMeter = () => {}, onBusChange = () => {} } = {}) {
    this.ctx = null;
    this.workletNode = null;
    this.analyser = null;
    this.masterGain = null;
    this.limiterEnabled = true;
    this.ready = false;
    this.onMeter = onMeter;
    this.onBusChange = onBusChange;
    this.meter = { lufs: -60, peakDb: -60, grDb: 0 };
    this.freqBins = new Uint8Array(128);
    this._activityEnergy = 0;

    // Roteador real de áudio same-origin (iframe MediaStream -> Master Bus)
    this._engines = new Map(); // slug -> { stream, setDirectGain, mediaSource, busGain }
    this._patchRoutes = [];
    this._mountGlobalBus();
  }

  _mountGlobalBus() {
    if (typeof window === 'undefined') return;
    window.__SAYR_DREAM_AUDIO_BUS__ = {
      version: '3.7.0',
      registerEngineOutput: (slug, info) => this.registerEngineOutput(slug, info),
      unregisterEngineOutput: (slug) => this.unregisterEngineOutput(slug),
      getStatus: () => this.getBusStatus()
    };
  }

  registerEngineOutput(slug, { stream, setDirectGain } = {}) {
    if (!slug) return false;
    const prev = this._engines.get(slug);
    if (prev && prev.stream === stream) return true;
    if (prev) this.unregisterEngineOutput(slug);

    const entry = {
      slug,
      stream: stream || null,
      setDirectGain: typeof setDirectGain === 'function' ? setDirectGain : null,
      mediaSource: null,
      busGain: null
    };
    this._engines.set(slug, entry);
    if (this.ready && this.ctx && entry.stream) {
      this._attachEngineToMaster(entry);
    }
    this.onBusChange(this.getBusStatus());
    return true;
  }

  unregisterEngineOutput(slug) {
    const entry = this._engines.get(slug);
    if (!entry) return;
    try { entry.mediaSource?.disconnect(); } catch { /* ignore */ }
    try { entry.busGain?.disconnect(); } catch { /* ignore */ }
    try { entry.setDirectGain?.(1.0); } catch { /* ignore */ }
    this._engines.delete(slug);
    this.onBusChange(this.getBusStatus());
  }

  _attachEngineToMaster(entry) {
    if (!this.ctx || !this.masterGain || !entry.stream || entry.mediaSource) return;
    try {
      entry.mediaSource = this.ctx.createMediaStreamSource(entry.stream);
      entry.busGain = this.ctx.createGain();
      entry.busGain.gain.value = this._computeGainForSlug(entry.slug);
      entry.mediaSource.connect(entry.busGain);
      entry.busGain.connect(this.masterGain);
      // Evita monitoração dupla: o áudio agora passa pelo Limiter/LUFS/Espectro do Master Bus
      entry.setDirectGain?.(0.0);
    } catch {
      entry.setDirectGain?.(1.0);
    }
  }

  _computeGainForSlug(slug) {
    if (!Array.isArray(this._patchRoutes) || this._patchRoutes.length === 0) return 1.0;
    const patchSrc = SLUG_TO_PATCH_SRC[slug];
    if (!patchSrc) return 1.0;
    const directToMaster = this._patchRoutes.find((r) => r.from === patchSrc && r.to === 'master-bus');
    if (directToMaster) return Math.max(0.15, Math.min(1.0, Number(directToMaster.gain) || 0.85));
    const anyFrom = this._patchRoutes.find((r) => r.from === patchSrc);
    if (anyFrom) return Math.max(0.25, Math.min(1.0, Number(anyFrom.gain) || 0.75));
    return 0.85;
  }

  applyPatchbayRoutes(routes) {
    this._patchRoutes = Array.isArray(routes) ? routes.map((r) => ({ ...r })) : [];
    const now = this.ctx?.currentTime ?? 0;
    for (const entry of this._engines.values()) {
      const targetGain = this._computeGainForSlug(entry.slug);
      if (entry.busGain && this.ctx) {
        entry.busGain.gain.setTargetAtTime(targetGain, now, 0.03);
      }
    }
    this.onBusChange(this.getBusStatus());
    return this._patchRoutes.length;
  }

  getBusStatus() {
    const engines = Array.from(this._engines.keys());
    const attachedCount = Array.from(this._engines.values()).filter((e) => Boolean(e.mediaSource)).length;
    return {
      ready: this.ready,
      engines,
      connectedCount: engines.length,
      attachedCount,
      patchRoutes: this._patchRoutes.length
    };
  }

  async init() {
    if (this.ready && this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      for (const entry of this._engines.values()) {
        if (!entry.mediaSource && entry.stream) this._attachEngineToMaster(entry);
      }
      return true;
    }
    const AudioCtx = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AudioCtx) return false;
    try {
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 1.0;
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.78;
      this.freqBins = new Uint8Array(this.analyser.frequencyBinCount);

      if (this.ctx.audioWorklet) {
        await this.ctx.audioWorklet.addModule('./src/dsp/suite-master-worklet.js');
        this.workletNode = new AudioWorkletNode(this.ctx, 'sayr-suite-master-processor', {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [2]
        });
        this.workletNode.port.onmessage = (ev) => {
          if (ev.data?.type === 'meter') {
            this.meter = { lufs: ev.data.lufs, peakDb: ev.data.peakDb, grDb: ev.data.grDb };
            this.onMeter(this.meter);
          }
        };
        this.masterGain.connect(this.workletNode);
        this.workletNode.connect(this.analyser);
        this.analyser.connect(this.ctx.destination);
      } else {
        this.masterGain.connect(this.analyser);
        this.analyser.connect(this.ctx.destination);
      }
      this.ready = true;
      for (const entry of this._engines.values()) {
        if (entry.stream) this._attachEngineToMaster(entry);
      }
      this.onBusChange(this.getBusStatus());
      return true;
    } catch {
      this.ready = false;
      return false;
    }
  }

  setLimiter(enabled) {
    this.limiterEnabled = Boolean(enabled);
    this.workletNode?.port.postMessage({ limiterEnabled: this.limiterEnabled });
    return this.limiterEnabled;
  }

  pulseActivity(energy = 0.45) {
    this._activityEnergy = Math.min(1, Math.max(this._activityEnergy, energy));
  }

  sampleSpectrum(nowSec = 0) {
    if (this.ready && this.analyser) {
      this.analyser.getByteFrequencyData(this.freqBins);
      let sum = 0;
      for (let i = 0; i < this.freqBins.length; i++) sum += this.freqBins[i];
      if (sum > 8) return this.freqBins;
    }
    this._activityEnergy *= 0.94;
    const base = 16 + this._activityEnergy * 115;
    for (let i = 0; i < this.freqBins.length; i++) {
      const t = i / this.freqBins.length;
      const harmonic = Math.sin(t * 14 + nowSec * 2.1) * 0.5 + 0.5;
      const env = Math.exp(-t * 2.4);
      this.freqBins[i] = Math.max(4, Math.min(255, Math.round(base * env * (0.45 + 0.55 * harmonic))));
    }
    return this.freqBins;
  }
}
