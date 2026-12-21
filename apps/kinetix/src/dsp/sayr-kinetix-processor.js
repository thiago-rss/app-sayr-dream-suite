/**
 * sayr-kinetix-processor.js (v1.0.0)
 * Sintetizador polifônico real (6 vozes) com 3 motores selecionáveis em AudioWorklet:
 *   - 'karplus': Corda física Karplus-Strong microtonal
 *   - 'fm': Síntese FM orgânica de 2 operadores com índice modulável por Slide/CC74
 *   - 'pad': Pad subtrativo de 2 osciladores + filtro ressonante SVF
 * Inclui Delay Estéreo Ping-Pong integrado.
 */

const MAX_VOICES = 6;
const MAX_KS_LEN = 2048;

class SayrKinetixProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.engine = 'karplus'; // 'karplus' | 'fm' | 'pad'
    this.cutoffHz = 3600;
    this.resonance = 0.28;
    this.attackCoeff = 0.012;
    this.releaseCoeff = 0.0012;
    this.delayMix = 0.28;
    this.masterGain = 0.34;
    this.tuningTable = null;

    this.voices = [];
    for (let i = 0; i < MAX_VOICES; i++) {
      this.voices.push({
        active: false, id: '', baseFreq: 220, bendRatio: 1.0,
        phase: 0, phase2: 0, modPhase: 0,
        env: 0, targetEnv: 0, slide: 0.35, pressure: 0.55, pan: (i / (MAX_VOICES - 1)) * 0.9 - 0.45,
        svfLow: 0, svfBand: 0,
        ksBuf: new Float32Array(MAX_KS_LEN), ksPtr: 0, ksLen: 220, ksEnergy: 0
      });
    }

    const dLenL = Math.max(256, Math.floor(sampleRate * 0.29));
    const dLenR = Math.max(256, Math.floor(sampleRate * 0.43));
    this.delayL = new Float32Array(dLenL);
    this.delayR = new Float32Array(dLenR);
    this.dPtrL = 0;
    this.dPtrR = 0;

    this.port.onmessage = (ev) => this.handleMessage(ev.data);
  }

  findOrAllocVoice(id) {
    let v = this.voices.find((x) => x.id === id);
    if (v) return v;
    v = this.voices.find((x) => !x.active && x.env < 0.002 && x.ksEnergy < 0.002) || this.voices[0];
    v.id = id;
    return v;
  }

  exciteKarplus(v, freq, vel) {
    const len = Math.max(24, Math.min(MAX_KS_LEN - 2, Math.floor(sampleRate / Math.max(40, freq))));
    v.ksLen = len;
    v.ksPtr = 0;
    let prev = 0;
    for (let i = 0; i < len; i++) {
      const w = (Math.random() * 2 - 1) * vel;
      prev = prev * 0.4 + w * 0.6;
      v.ksBuf[i] = prev;
    }
    v.ksEnergy = 1.0;
  }

  handleMessage(msg) {
    if (!msg) return;
    if (msg.type === 'ping') { this.port.postMessage({ type: 'pong', sampleRate }); return; }
    if (msg.type === 'setSynth') {
      if (msg.engine && ['karplus', 'fm', 'pad'].includes(msg.engine)) this.engine = msg.engine;
      if (typeof msg.cutoffHz === 'number') this.cutoffHz = Math.max(180, Math.min(12000, msg.cutoffHz));
      if (typeof msg.resonance === 'number') this.resonance = Math.max(0.05, Math.min(0.88, msg.resonance));
      if (typeof msg.attackSec === 'number') {
        const s = Math.max(0.005, Math.min(1.0, msg.attackSec));
        this.attackCoeff = Math.min(0.2, 1 - Math.exp(-3.0 / (s * sampleRate)));
      }
      if (typeof msg.releaseSec === 'number') {
        const s = Math.max(0.06, Math.min(3.5, msg.releaseSec));
        this.releaseCoeff = Math.min(0.02, 1 - Math.exp(-4.6 / (s * sampleRate)));
      }
      if (typeof msg.delayMix === 'number') this.delayMix = Math.max(0, Math.min(0.75, msg.delayMix));
      return;
    }
    if (msg.type === 'setTuningTable' && Array.isArray(msg.tableHz) && msg.tableHz.length === 128) {
      this.tuningTable = msg.tableHz.map((f) => (Number.isFinite(f) && f > 15 ? f : 440));
      return;
    }
    if (msg.type === 'noteOn') {
      const v = this.findOrAllocVoice(msg.voiceId || 'main');
      v.active = true;
      const midiNote = Math.max(0, Math.min(127, Math.round(msg.note ?? 60)));
      v.baseFreq = this.tuningTable ? this.tuningTable[midiNote] : 440 * Math.pow(2, ((msg.note ?? 60) - 69) / 12);
      const vel = Math.max(0.18, Math.min(1, msg.velocity ?? 0.72));
      v.targetEnv = vel;
      if (typeof msg.pan === 'number') v.pan = Math.max(-0.95, Math.min(0.95, msg.pan));
      if (this.engine === 'karplus') this.exciteKarplus(v, v.baseFreq * v.bendRatio, vel);
    } else if (msg.type === 'noteOff') {
      const v = this.voices.find((x) => x.id === (msg.voiceId || 'main'));
      if (v) { v.active = false; v.targetEnv = 0; }
    } else if (msg.type === 'pitchBend') {
      const v = this.findOrAllocVoice(msg.voiceId || 'main');
      v.bendRatio = Math.pow(2, ((msg.value ?? 0) * 12) / 12);
    } else if (msg.type === 'cc' && msg.cc === 74) {
      const v = this.findOrAllocVoice(msg.voiceId || 'main');
      v.slide = Math.max(0, Math.min(1, msg.value ?? 0.35));
    } else if (msg.type === 'setRelease') {
      const sec = Math.max(0.06, Math.min(3.5, Number(msg.seconds) || 0.45));
      this.releaseCoeff = Math.min(0.02, 1 - Math.exp(-4.6 / (sec * sampleRate)));
    } else if (msg.type === 'pressure') {
      const v = this.findOrAllocVoice(msg.voiceId || 'main');
      v.pressure = Math.max(0.1, Math.min(1, msg.value ?? 0.55));
    }
  }

  process(_inputs, outputs) {
    const output = outputs[0];
    if (!output || output.length === 0) return true;
    const outL = output[0];
    const outR = output[1] || outL;
    const twoPiOverSr = (2 * Math.PI) / sampleRate;
    const dampQ = Math.max(0.12, 1.0 - this.resonance * 0.88);
    const ksDecay = 0.494 + Math.min(0.0055, (1 - this.releaseCoeff * 35) * 0.005);

    for (let i = 0; i < outL.length; i++) {
      let sumL = 0;
      let sumR = 0;

      for (let idx = 0; idx < MAX_VOICES; idx++) {
        const v = this.voices[idx];
        v.env += (v.targetEnv - v.env) * (v.targetEnv > v.env ? this.attackCoeff : this.releaseCoeff);
        const freq = Math.max(40, Math.min(sampleRate * 0.38, v.baseFreq * v.bendRatio));
        let sig = 0;

        if (this.engine === 'karplus') {
          if (v.ksEnergy < 1e-4 && v.env < 1e-4) continue;
          const nextPtr = (v.ksPtr + 1) % v.ksLen;
          const s = ksDecay * (v.ksBuf[v.ksPtr] + v.ksBuf[nextPtr]);
          v.ksBuf[v.ksPtr] = s;
          v.ksPtr = nextPtr;
          v.ksEnergy *= 0.9997;
          // Continuous bow/drone sustain if voice is held
          if (v.active && v.id === 'drone') {
            v.phase = (v.phase + freq * twoPiOverSr) % 6.28318530718;
            sig = s * 0.7 + Math.sin(v.phase) * v.env * 0.25;
          } else {
            sig = s;
          }
        } else if (this.engine === 'fm') {
          if (v.env < 1e-4) continue;
          v.phase = (v.phase + freq * twoPiOverSr) % 6.28318530718;
          v.modPhase = (v.modPhase + freq * 2.0 * twoPiOverSr) % 6.28318530718;
          sig = Math.sin(v.phase + Math.sin(v.modPhase) * (0.25 + v.slide * 3.0)) * v.env * (0.45 + v.pressure * 0.55);
        } else {
          if (v.env < 1e-4) continue;
          v.phase = (v.phase + freq * twoPiOverSr) % 1;
          v.phase2 = (v.phase2 + freq * 1.006 * twoPiOverSr) % 1;
          const saw1 = v.phase * 2 - 1;
          const saw2 = v.phase2 * 2 - 1;
          sig = (saw1 + saw2) * 0.38 * v.env * (0.45 + v.pressure * 0.55);
        }

        // Per-voice State-Variable Low-Pass Filter modulated by Cutoff + Slide
        const dynCut = Math.max(150, Math.min(sampleRate * 0.36, this.cutoffHz * (0.45 + v.slide * 1.15)));
        const f = Math.min(0.85, 2 * Math.sin((Math.PI * dynCut) / sampleRate));
        v.svfLow += f * v.svfBand;
        const high = sig - v.svfLow - dampQ * v.svfBand;
        v.svfBand += f * high;
        const filtered = v.svfLow;

        const pan = v.pan ?? ((idx / (MAX_VOICES - 1)) * 0.9 - 0.45);
        sumL += filtered * (0.5 - pan * 0.5);
        sumR += filtered * (0.5 + pan * 0.5);
      }

      // Stereo Ping-Pong Delay
      const dL = this.delayL[this.dPtrL];
      const dR = this.delayR[this.dPtrR];
      this.delayL[this.dPtrL] = sumL + dR * 0.42;
      this.delayR[this.dPtrR] = sumR + dL * 0.42;
      this.dPtrL = (this.dPtrL + 1) % this.delayL.length;
      this.dPtrR = (this.dPtrR + 1) % this.delayR.length;

      outL[i] = Math.tanh((sumL + dL * this.delayMix) * this.masterGain);
      outR[i] = Math.tanh((sumR + dR * this.delayMix) * this.masterGain);
    }
    return true;
  }
}

registerProcessor('sayr-kinetix-processor', SayrKinetixProcessor);
