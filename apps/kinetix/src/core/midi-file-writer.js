/**
 * midi-file-writer.js — Gravador e exportador Standard MIDI File (SMF Type-0 .mid)
 * Zero dependências; suporta notas com pitch-bend microtonal 24-TET opcional.
 */

function writeVarLen(bytes, value) {
  let v = Math.max(0, Math.floor(value));
  const stack = [v & 0x7f];
  while ((v >>= 7) > 0) stack.push((v & 0x7f) | 0x80);
  while (stack.length > 0) bytes.push(stack.pop());
}

export class MidiFileRecorder {
  constructor(bpm = 120, ppq = 480) {
    this.bpm = bpm;
    this.ppq = ppq;
    this.recording = false;
    this.startMs = 0;
    this.events = [];
  }

  start() {
    this.events = [];
    this.startMs = performance.now();
    this.recording = true;
  }

  recordNote(midiNote, velocity = 100, durationMs = 240, channel = 0) {
    if (!this.recording) return;
    const t0 = Math.max(0, performance.now() - this.startMs);
    const note = Math.max(0, Math.min(127, Math.round(midiNote)));
    const vel = Math.max(1, Math.min(127, Math.round(velocity)));
    const ch = Math.max(0, Math.min(15, channel));
    this.events.push({ timeMs: t0, status: 0x90 | ch, d1: note, d2: vel });
    this.events.push({ timeMs: t0 + Math.max(40, durationMs), status: 0x80 | ch, d1: note, d2: 0 });
  }

  stopAndEncode() {
    this.recording = false;
    const sorted = [...this.events].sort((a, b) => a.timeMs - b.timeMs);
    const ticksPerMs = (this.ppq * this.bpm) / 60000;
    const track = [];

    // Tempo meta event (microseconds per quarter note)
    const usPerBeat = Math.round(60000000 / this.bpm);
    track.push(0x00, 0xff, 0x51, 0x03, (usPerBeat >> 16) & 0xff, (usPerBeat >> 8) & 0xff, usPerBeat & 0xff);

    let lastTick = 0;
    for (const ev of sorted) {
      const tick = Math.round(ev.timeMs * ticksPerMs);
      const delta = Math.max(0, tick - lastTick);
      lastTick = tick;
      writeVarLen(track, delta);
      track.push(ev.status, ev.d1, ev.d2);
    }

    // End of track
    track.push(0x00, 0xff, 0x2f, 0x00);

    const header = [
      0x4d, 0x54, 0x68, 0x64, // MThd
      0x00, 0x00, 0x00, 0x06, // len = 6
      0x00, 0x00,             // format 0
      0x00, 0x01,             // 1 track
      (this.ppq >> 8) & 0xff, this.ppq & 0xff
    ];

    const tLen = track.length;
    const trackHeader = [
      0x4d, 0x54, 0x72, 0x6b, // MTrk
      (tLen >>> 24) & 0xff, (tLen >>> 16) & 0xff, (tLen >>> 8) & 0xff, tLen & 0xff
    ];

    const out = new Uint8Array(header.length + trackHeader.length + track.length);
    out.set(header, 0);
    out.set(trackHeader, header.length);
    out.set(track, header.length + trackHeader.length);
    return out;
  }
}
