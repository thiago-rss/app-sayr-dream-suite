/**
 * worklet-clock-bridge.js — Ponte para o AudioWorklet Clock zero-jitter com fallback automático.
 */

import { MasterClock } from './suite-engine.js';

export class WorkletClockBridge {
  constructor(initialBpm = 100, onTick = () => {}) {
    this.bpm = Math.max(40, Math.min(220, initialBpm));
    this.playing = false;
    this.mode = 'fallback';
    this.onTick = onTick;
    this._audioCtx = null;
    this._node = null;
    this._fallback = new MasterClock(this.bpm, (tick) => {
      if (this.mode === 'fallback') {
        this.onTick({ ...tick, isQuarter: true, subBeat: tick.beat * 4, clockEngine: 'fallback' });
      }
    });
  }

  async _ensureWorklet() {
    if (this._node) return true;
    if (typeof AudioContext === 'undefined' || typeof AudioWorkletNode === 'undefined') return false;
    try {
      this._audioCtx = new AudioContext({ latencyHint: 'interactive' });
      await this._audioCtx.audioWorklet.addModule('./src/dsp/master-clock-worklet.js');
      this._node = new AudioWorkletNode(this._audioCtx, 'sayr-master-clock-processor', {
        numberOfOutputs: 1,
        outputChannelCount: [1]
      });
      const silent = this._audioCtx.createGain();
      silent.gain.value = 0;
      this._node.connect(silent);
      silent.connect(this._audioCtx.destination);
      this._node.port.onmessage = (ev) => {
        const msg = ev.data;
        if (msg?.type === 'tick') {
          this.onTick({ ...msg, clockEngine: 'AudioWorklet' });
        }
      };
      this._node.port.postMessage({ type: 'setBpm', bpm: this.bpm });
      this.mode = 'worklet';
      return true;
    } catch {
      this.mode = 'fallback';
      return false;
    }
  }

  setBpm(bpm) {
    this.bpm = Math.max(40, Math.min(220, Math.round(bpm)));
    this._fallback.setBpm(this.bpm);
    this._node?.port.postMessage({ type: 'setBpm', bpm: this.bpm });
    return this.bpm;
  }

  tap(nowMs = performance.now()) {
    const nextBpm = this._fallback.tap(nowMs);
    this.setBpm(nextBpm);
    return this.bpm;
  }

  async start() {
    if (this.playing) return;
    this.playing = true;
    const hasWorklet = await this._ensureWorklet();
    if (hasWorklet && this._audioCtx) {
      if (this._audioCtx.state !== 'running') await this._audioCtx.resume();
      this._node.port.postMessage({ type: 'setBpm', bpm: this.bpm });
      this._node.port.postMessage({ type: 'start' });
    } else {
      this._fallback.start();
    }
  }

  stop() {
    this.playing = false;
    if (this.mode === 'worklet' && this._node) {
      this._node.port.postMessage({ type: 'stop' });
    } else {
      this._fallback.stop();
    }
  }

  async toggle() {
    if (this.playing) {
      this.stop();
      return false;
    }
    await this.start();
    return true;
  }
}
