/**
 * suite-audio-master.js — Barramento Master da Sayr Dream Suite (AudioWorklet Limiter + LUFS + Curvas Macro).
 */

export function shapeMacroCurve(value, curve = 'linear') {
  const v = Math.max(0, Math.min(1, Number(value) || 0));
  if (curve === 'exp') return v * v;
  if (curve === 'log') return Math.sqrt(v);
  if (curve === 'scurve') return v * v * (3 - 2 * v);
  return v;
}

export class SuiteAudioMasterBus {
  constructor({ onMeter = () => {} } = {}) {
    this.ctx = null;
    this.workletNode = null;
    this.analyser = null;
    this.masterGain = null;
    this.limiterEnabled = true;
    this.ready = false;
    this.onMeter = onMeter;
    this.meter = { lufs: -60, peakDb: -60, grDb: 0 };
    this.freqBins = new Uint8Array(128);
    this._activityEnergy = 0;
  }

  async init() {
    if (this.ready && this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume();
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
