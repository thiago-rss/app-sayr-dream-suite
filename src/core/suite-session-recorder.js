/**
 * suite-session-recorder.js — Gravador e reprodutor de linha do tempo da Sayr Dream Suite (.sayrsession.json).
 */

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeSessionPayload(value, depth = 0) {
  if (depth > 6) return null;
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.slice(0, 128).map((v) => sanitizeSessionPayload(v, depth + 1));
  const clean = Object.create(null);
  for (const k of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(k)) continue;
    clean[k] = sanitizeSessionPayload(value[k], depth + 1);
  }
  return Object.assign({}, clean);
}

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
    if (this.events.length >= 4096) return;
    this.events.push({
      tMs: Math.max(0, Math.round(nowMs - this._startMs)),
      type: String(type || 'macro'),
      payload: sanitizeSessionPayload(payload)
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

  importSession(rawText) {
    const parsed = typeof rawText === 'string' ? JSON.parse(rawText) : rawText;
    if (!parsed || typeof parsed !== 'object' || parsed.schema !== 'sayrsession/v1' || !Array.isArray(parsed.events)) {
      throw new Error('Formato .sayrsession/v1 inválido');
    }
    this.stopReplay();
    this.recording = false;
    this.events = parsed.events
      .slice(0, 4096)
      .filter((ev) => ev && typeof ev === 'object' && typeof ev.type === 'string' && Number.isFinite(Number(ev.tMs)))
      .map((ev) => ({
        tMs: Math.max(0, Math.min(3_600_000, Math.round(Number(ev.tMs)))),
        type: ev.type,
        payload: sanitizeSessionPayload(ev.payload || {})
      }));
    return this.events.length;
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
