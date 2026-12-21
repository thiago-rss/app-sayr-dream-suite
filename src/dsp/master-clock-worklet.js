/**
 * master-clock-worklet.js — Clock Mestre zero-jitter em AudioWorkletProcessor (sample-accurate).
 */

class SayrMasterClockProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.running = false;
    this.bpm = 100;
    this.ppqn = 4; // 4 subdivisões por batida (semicolcheias)
    this.sampleCounter = 0;
    this.subBeat = 0;
    this.port.onmessage = (ev) => {
      const msg = ev.data || {};
      if (msg.type === 'setBpm' && Number.isFinite(msg.bpm)) {
        this.bpm = Math.max(40, Math.min(220, msg.bpm));
      } else if (msg.type === 'start') {
        this.running = true;
        this.sampleCounter = 0;
        this.subBeat = 0;
        this.port.postMessage({ type: 'tick', beat: 0, subBeat: 0, bpm: this.bpm, playing: true });
      } else if (msg.type === 'stop') {
        this.running = false;
        this.port.postMessage({ type: 'tick', beat: Math.floor(this.subBeat / this.ppqn), subBeat: this.subBeat, bpm: this.bpm, playing: false });
      }
    };
  }

  process(_inputs, outputs) {
    const out = outputs[0];
    const blockLen = out && out[0] ? out[0].length : 128;
    if (!this.running) return true;

    const samplesPerSubBeat = (sampleRate * 60) / (this.bpm * this.ppqn);
    this.sampleCounter += blockLen;

    while (this.sampleCounter >= samplesPerSubBeat) {
      this.sampleCounter -= samplesPerSubBeat;
      this.subBeat += 1;
      const isQuarter = this.subBeat % this.ppqn === 0;
      this.port.postMessage({
        type: 'tick',
        beat: Math.floor(this.subBeat / this.ppqn),
        subBeat: this.subBeat,
        isQuarter,
        bpm: this.bpm,
        playing: true
      });
    }
    return true;
  }
}

registerProcessor('sayr-master-clock-processor', SayrMasterClockProcessor);
