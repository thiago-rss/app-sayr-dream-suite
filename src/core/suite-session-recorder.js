/**
 * suite-session-recorder.js — Gravador e reprodutor de linha do tempo da Sayr Dream Suite (.sayrsession.json).
 */

export class SuiteSessionRecorder {
  constructor() {
    this.recording = false;
    this.replaying = false;
    this.events = [];
    this._startMs = 0;
    this._replayTimers = [];
  }

  startRecording(nowMs = performance.now()) {
    this.stopReplay();
    this.recording = true;
    this.events = [];
    this._startMs = nowMs;
  }

  recordEvent(type, payload, nowMs = performance.now()) {
    if (!this.recording) return;
    this.events.push({
      tMs: Math.max(0, Math.round(nowMs - this._startMs)),
      type,
      payload: JSON.parse(JSON.stringify(payload))
    });
  }

  stopRecording() {
    this.recording = false;
    return this.events.length;
  }

  exportSession(name = 'Dream Performance') {
    return {
      schema: 'sayrsession/v1',
      app: 'sayr-dream-suite',
      name,
      createdAt: new Date().toISOString(),
      durationMs: this.events.length > 0 ? this.events[this.events.length - 1].tMs : 0,
      events: this.events
    };
  }

  replay(onEvent, onDone = () => {}) {
    this.stopReplay();
    if (this.events.length === 0) return false;
    this.replaying = true;
    let maxMs = 0;
    for (const ev of this.events) {
      if (ev.tMs > maxMs) maxMs = ev.tMs;
      const timer = setTimeout(() => {
        if (this.replaying) onEvent(ev);
      }, ev.tMs);
      this._replayTimers.push(timer);
    }
    const endTimer = setTimeout(() => {
      this.replaying = false;
      onDone();
    }, maxMs + 50);
    this._replayTimers.push(endTimer);
    return true;
  }

  stopReplay() {
    this.replaying = false;
    for (const t of this._replayTimers) clearTimeout(t);
    this._replayTimers.length = 0;
  }
}
