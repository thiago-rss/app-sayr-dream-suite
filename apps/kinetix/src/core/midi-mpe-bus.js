/**
 * Wrapper Web MIDI / MPE (Lower Zone, canais 2..15) com throttling configurável
 * (30 Hz a 100 Hz), MIDI Panic (CC 123 em todos os canais), listener de entrada
 * e fallback automático para sintetizador interno.
 */

export class MidiMpeBus {
  constructor(options = {}) {
    this.midiAccess = null;
    this.selectedOutputId = null;
    this.throttleHz = clamp(options.throttleHz ?? 60, 30, 100);
    this.memberChannels = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
    this.voiceToChannel = new Map();
    this.nextChannelIdx = 0;
    this.lastSentByKey = new Map();
    this.fallbackHandler = options.onFallbackMessage || null;
    this.onStateChange = options.onStateChange || null;
    this.onMidiInput = options.onMidiInput || null;
    this.available = false;
  }

  async init(navigatorRef = globalThis.navigator) {
    if (!navigatorRef || typeof navigatorRef.requestMIDIAccess !== 'function') {
      this.available = false;
      this.onStateChange?.({ available: false, outputs: [] });
      return { available: false, outputs: [] };
    }
    try {
      this.midiAccess = await navigatorRef.requestMIDIAccess({ sysex: false });
      this.available = true;
      const outputs = this.listOutputs();
      if (outputs.length > 0 && !this.selectedOutputId) {
        this.selectedOutputId = outputs[0].id;
        this.configureLowerZone(14);
      }
      this.bindInputs();
      this.midiAccess.onstatechange = () => {
        const list = this.listOutputs();
        if (this.selectedOutputId && !list.some((o) => o.id === this.selectedOutputId)) {
          this.selectedOutputId = list[0]?.id ?? null;
        }
        this.bindInputs();
        this.onStateChange?.({ available: true, outputs: list });
      };
      this.onStateChange?.({ available: true, outputs });
      return { available: true, outputs };
    } catch {
      this.available = false;
      this.onStateChange?.({ available: false, outputs: [] });
      return { available: false, outputs: [] };
    }
  }

  bindInputs() {
    if (!this.midiAccess || !this.midiAccess.inputs) return;
    for (const input of this.midiAccess.inputs.values()) {
      input.onmidimessage = (ev) => {
        const data = ev.data;
        if (!data || data.length < 2) return;
        const status = data[0] & 0xf0;
        const val = data[2] ?? 64;
        if (status === 0x90 && val > 0) {
          this.onMidiInput?.({ type: 'noteOn', note: data[1], strength: val / 127 });
        } else if (status === 0xb0) {
          this.onMidiInput?.({ type: 'cc', cc: data[1], strength: val / 127 });
        }
      };
    }
  }

  listOutputs() {
    if (!this.midiAccess) return [];
    const list = [];
    for (const out of this.midiAccess.outputs.values()) {
      list.push({ id: out.id, name: out.name || out.id, manufacturer: out.manufacturer || '' });
    }
    return list;
  }

  selectOutput(outputId) {
    this.selectedOutputId = outputId || null;
    if (this.selectedOutputId) this.configureLowerZone(14);
  }

  setThrottleHz(hz) {
    this.throttleHz = clamp(Number(hz) || 60, 30, 100);
  }

  getActiveOutput() {
    if (!this.midiAccess || !this.selectedOutputId) return null;
    return this.midiAccess.outputs.get(this.selectedOutputId) || null;
  }

  allocateChannel(voiceId) {
    if (this.voiceToChannel.has(voiceId)) return this.voiceToChannel.get(voiceId);
    const ch = this.memberChannels[this.nextChannelIdx % this.memberChannels.length];
    this.nextChannelIdx = (this.nextChannelIdx + 1) % this.memberChannels.length;
    this.voiceToChannel.set(voiceId, ch);
    return ch;
  }

  releaseChannel(voiceId) {
    const ch = this.voiceToChannel.get(voiceId);
    this.voiceToChannel.delete(voiceId);
    return ch ?? null;
  }

  configureLowerZone(memberCount = 14) {
    const count = clamp(Math.floor(memberCount), 0, 15);
    const msgs = [
      [0xb0, 101, 0],
      [0xb0, 100, 6],
      [0xb0, 6, count],
      [0xb0, 38, 0]
    ];
    for (const m of msgs) this.sendRaw(m);
    return msgs;
  }

  sendAllNotesOff() {
    const sent = [];
    for (let ch = 1; ch <= 16; ch++) {
      const bytes = [0xb0 | ((ch - 1) & 0x0f), 123, 0];
      this.sendRaw(bytes);
      sent.push(bytes);
    }
    this.voiceToChannel.clear();
    if (this.fallbackHandler) {
      this.fallbackHandler({ type: 'allNotesOff', channel: 1 }, [0xb0, 123, 0], Boolean(this.getActiveOutput()));
    }
    return sent;
  }

  sendNoteOn(voiceId, note, velocity = 0.8) {
    const ch = this.allocateChannel(voiceId);
    const n = clamp(Math.round(note), 0, 127);
    const v = clamp(Math.round(velocity * 127), 1, 127);
    const bytes = [0x90 | ((ch - 1) & 0x0f), n, v];
    this.sendRaw(bytes, { type: 'noteOn', voiceId, channel: ch, note: n, velocity });
    return { channel: ch, bytes };
  }

  sendNoteOff(voiceId, note) {
    const ch = this.releaseChannel(voiceId) ?? 2;
    const n = clamp(Math.round(note), 0, 127);
    const bytes = [0x80 | ((ch - 1) & 0x0f), n, 0];
    this.sendRaw(bytes, { type: 'noteOff', voiceId, channel: ch, note: n });
    return { channel: ch, bytes };
  }

  sendCC(voiceId, ccNumber, normValue, nowMs = performance.now()) {
    const ch = this.allocateChannel(voiceId);
    const cc = clamp(Math.round(ccNumber), 0, 119);
    const key = `cc:${ch}:${cc}`;
    if (!this.shouldSendThrottled(key, nowMs)) return null;
    const val = clamp(Math.round(normValue * 127), 0, 127);
    const bytes = [0xb0 | ((ch - 1) & 0x0f), cc, val];
    this.sendRaw(bytes, { type: 'cc', voiceId, channel: ch, cc, value: normValue });
    return { channel: ch, bytes };
  }

  sendSlide(voiceId, normValue, nowMs = performance.now()) {
    return this.sendCC(voiceId, 74, normValue, nowMs);
  }

  sendChannelPressure(voiceId, normValue, nowMs = performance.now()) {
    const ch = this.allocateChannel(voiceId);
    const key = `cp:${ch}`;
    if (!this.shouldSendThrottled(key, nowMs)) return null;
    const val = clamp(Math.round(normValue * 127), 0, 127);
    const bytes = [0xd0 | ((ch - 1) & 0x0f), val];
    this.sendRaw(bytes, { type: 'pressure', voiceId, channel: ch, value: normValue });
    return { channel: ch, bytes };
  }

  sendPitchBend(voiceId, bipolarValue, nowMs = performance.now()) {
    const ch = this.allocateChannel(voiceId);
    const key = `pb:${ch}`;
    if (!this.shouldSendThrottled(key, nowMs)) return null;
    const clamped = clamp(bipolarValue, -1, 1);
    const bend14 = clamp(Math.round((clamped * 0.5 + 0.5) * 16383), 0, 16383);
    const bytes = [0xe0 | ((ch - 1) & 0x0f), bend14 & 0x7f, (bend14 >> 7) & 0x7f];
    this.sendRaw(bytes, { type: 'pitchBend', voiceId, channel: ch, value: clamped, bend14 });
    return { channel: ch, bytes, bend14 };
  }

  shouldSendThrottled(key, nowMs) {
    const minInterval = 1000 / this.throttleHz;
    const prev = this.lastSentByKey.get(key) ?? -Infinity;
    if (nowMs - prev < minInterval) return false;
    this.lastSentByKey.set(key, nowMs);
    return true;
  }

  sendRaw(bytes, meta = null) {
    const out = this.getActiveOutput();
    if (out && typeof out.send === 'function') out.send(bytes);
    if (meta && this.fallbackHandler) this.fallbackHandler(meta, bytes, Boolean(out));
  }
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
