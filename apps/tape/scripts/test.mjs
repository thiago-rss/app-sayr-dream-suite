import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeWavArrayBufferFromChannels } from '../src/core/wav-encoder.js';
import { HermiteRingBuffer, softClipTanh } from '../src/core/ring-buffer-hermite.js';
import {
  TAPE_DEMO_PRESETS,
  exportTapeSayrPack,
  parseTapeSayrPack,
  synthesizeDemoReelBuffer
} from '../src/dsp/tape-demo-presets.js';

test('wav-encoder: PCM 16/24-bit e Float 32-bit com sanitização e remoção de DC', () => {
  const n = 256;
  const ch = new Float32Array(n);
  for (let i = 0; i < n; i++) ch[i] = 0.25 + 0.5 * Math.sin((2 * Math.PI * 440 * i) / 48000);
  ch[5] = Number.NaN;

  const ab24 = encodeWavArrayBufferFromChannels([ch, ch], 48000, {
    bitDepth: 24, normalize: true, removeDcOffset: true
  });
  assert.equal(ab24.byteLength, 44 + n * 2 * 3);

  const ab32 = encodeWavArrayBufferFromChannels([ch], 48000, { bitDepth: 32 });
  assert.equal(new DataView(ab32).getUint16(20, true), 3);
});

test('ring-buffer-hermite: interpolação cúbica, reverso e saturação tanh', () => {
  const rb = new HermiteRingBuffer(64);
  for (let i = 0; i < 64; i++) rb.write(Math.sin((2 * Math.PI * i) / 64));
  const v = rb.readAt(10.5);
  assert.ok(Number.isFinite(v) && Math.abs(v) <= 1.05);
  assert.ok(softClipTanh(5, 2) <= 1 && softClipTanh(-5, 2) >= -1);
});

test('tape-demo-presets: gera buffers audíveis finitos e round-trip sayrpack/v3', () => {
  const preset = TAPE_DEMO_PRESETS['polyrhythm-primes'];
  assert.ok(preset && preset.reels.length === 4);
  const buf = synthesizeDemoReelBuffer(1.0, 220, 0, 48000);
  let peak = 0;
  for (let i = 0; i < buf.length; i++) {
    assert.ok(Number.isFinite(buf[i]));
    peak = Math.max(peak, Math.abs(buf[i]));
  }
  assert.ok(peak > 0.1);

  const pack = exportTapeSayrPack({ saturation: 1.5, wear: 0.3, ratioLock: true, reels: preset.reels });
  assert.equal(pack.schema, 'sayrpack/v3');
  const parsed = parseTapeSayrPack(pack);
  assert.equal(parsed.reels.length, 4);
  assert.equal(parsed.ratioLock, true);
});
