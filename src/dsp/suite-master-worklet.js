/**
 * suite-master-worklet.js — AudioWorkletProcessor do Barramento Master da Sayr Dream Suite.
 * Implementa Limiter Brickwall (-0.3 dBFS) e medição de Momentary LUFS aproximado + True Peak.
 */

class SayrSuiteMasterProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.limiterEnabled = true;
    this.ceilingLin = Math.pow(10, -0.3 / 20);
    this.gainEnv = 1.0;
    this.accSq = 0;
    this.accCount = 0;
    this.peakLin = 0;
    this.meterEvery = Math.max(256, Math.round(sampleRate * 0.05));

    this.port.onmessage = (ev) => {
      const m = ev.data;
      if (!m) return;
      if (typeof m.limiterEnabled === 'boolean') this.limiterEnabled = m.limiterEnabled;
      if (typeof m.ceilingDb === 'number' && Number.isFinite(m.ceilingDb)) {
        const db = Math.max(-6, Math.min(-0.1, m.ceilingDb));
        this.ceilingLin = Math.pow(10, db / 20);
      }
    };
  }

  process(inputs, outputs) {
    const input = inputs[0];
    const output = outputs[0];
    if (!output || output.length === 0) return true;

    const frames = output[0].length;
    const releaseCoeff = Math.exp(-1 / (sampleRate * 0.045));

    for (let i = 0; i < frames; i++) {
      let l = input && input[0] ? input[0][i] : 0;
      let r = input && input[1] ? input[1][i] : l;
      if (!Number.isFinite(l)) l = 0;
      if (!Number.isFinite(r)) r = 0;

      const absPeak = Math.max(Math.abs(l), Math.abs(r));
      if (this.limiterEnabled) {
        const targetGain = absPeak > this.ceilingLin ? this.ceilingLin / absPeak : 1.0;
        if (targetGain < this.gainEnv) {
          this.gainEnv = targetGain;
        } else {
          this.gainEnv = targetGain + (this.gainEnv - targetGain) * releaseCoeff;
        }
        l *= this.gainEnv;
        r *= this.gainEnv;
      }

      const outPeak = Math.max(Math.abs(l), Math.abs(r));
      if (outPeak > this.peakLin) this.peakLin = outPeak;
      this.accSq += 0.5 * (l * l + r * r);
      this.accCount++;

      output[0][i] = l;
      if (output[1]) output[1][i] = r;
    }

    if (this.accCount >= this.meterEvery) {
      const rms = Math.sqrt(this.accSq / Math.max(1, this.accCount));
      const lufs = rms > 1e-6 ? Math.max(-60, -0.691 + 20 * Math.log10(rms)) : -60;
      const peakDb = this.peakLin > 1e-6 ? 20 * Math.log10(this.peakLin) : -60;
      this.port.postMessage({
        type: 'meter',
        lufs: Number(lufs.toFixed(1)),
        peakDb: Number(peakDb.toFixed(1)),
        grDb: Number((20 * Math.log10(Math.max(1e-4, this.gainEnv))).toFixed(1))
      });
      this.accSq = 0;
      this.accCount = 0;
      this.peakLin = 0;
    }

    return true;
  }
}

registerProcessor('sayr-suite-master-processor', SayrSuiteMasterProcessor);
