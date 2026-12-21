#!/usr/bin/env node
/**
 * build-wasm-dsp.mjs — Gerador determinístico zero-toolchain do módulo WebAssembly 1.0 MVP
 * `assets/wasm/sayr-dream-dsp.wasm` + `assets/wasm/manifest.json`.
 *
 * Exports (IEEE-754 f32 DSP):
 *  - abi_version() -> i32                          : retorna 1
 *  - peak_limit(x: f32, ceiling: f32) -> f32       : clamp simétrico [-ceiling, +ceiling]
 *  - soft_clip(x: f32, drive: f32) -> f32          : saturação racional (x*d)/(1 + |x*d|)
 *  - one_pole_lp(x: f32, prev: f32, coeff: f32)    : filtro passa-baixas 1-polo
 *  - mix_gain(a: f32, b: f32, mix: f32) -> f32     : crossfade linear a + mix*(b - a)
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'assets', 'wasm');
const WASM_PATH = path.join(OUT_DIR, 'sayr-dream-dsp.wasm');
const MANIFEST_PATH = path.join(OUT_DIR, 'manifest.json');

const TYPE_I32 = 0x7f;
const TYPE_F32 = 0x7d;

function uleb128(value) {
  const out = [];
  let v = value >>> 0;
  do {
    let byte = v & 0x7f;
    v >>>= 7;
    if (v !== 0) byte |= 0x80;
    out.push(byte);
  } while (v !== 0);
  return out;
}

function sleb128(value) {
  const out = [];
  let v = value | 0;
  let more = true;
  while (more) {
    let byte = v & 0x7f;
    v >>= 7;
    if ((v === 0 && (byte & 0x40) === 0) || (v === -1 && (byte & 0x40) !== 0)) {
      more = false;
    } else {
      byte |= 0x80;
    }
    out.push(byte);
  }
  return out;
}

function f32Bytes(val) {
  const buf = new ArrayBuffer(4);
  new DataView(buf).setFloat32(0, val, true);
  return Array.from(new Uint8Array(buf));
}

function encodeVec(items) {
  return [...uleb128(items.length), ...items.flat()];
}

function encodeSection(id, payload) {
  return [id, ...uleb128(payload.length), ...payload];
}

function encodeStr(str) {
  const bytes = Array.from(Buffer.from(str, 'utf8'));
  return [...uleb128(bytes.length), ...bytes];
}

function encodeFuncType(params, results) {
  return [0x60, ...uleb128(params.length), ...params, ...uleb128(results.length), ...results];
}

function encodeCodeBody(locals, instrs) {
  const body = [...encodeVec(locals), ...instrs, 0x0b];
  return [...uleb128(body.length), ...body];
}

function buildDreamDspWasm() {
  // Type Section (id = 1)
  // 0: () -> i32
  // 1: (f32, f32) -> f32
  // 2: (f32, f32, f32) -> f32
  const types = [
    encodeFuncType([], [TYPE_I32]),
    encodeFuncType([TYPE_F32, TYPE_F32], [TYPE_F32]),
    encodeFuncType([TYPE_F32, TYPE_F32, TYPE_F32], [TYPE_F32])
  ];

  // Function Section (id = 3): type index per function
  const funcTypeIndices = [
    0, // 0: abi_version
    1, // 1: peak_limit
    1, // 2: soft_clip
    2, // 3: one_pole_lp
    2  // 4: mix_gain
  ];

  // Export Section (id = 7)
  const exports = [
    [...encodeStr('abi_version'), 0x00, 0],
    [...encodeStr('peak_limit'), 0x00, 1],
    [...encodeStr('soft_clip'), 0x00, 2],
    [...encodeStr('one_pole_lp'), 0x00, 3],
    [...encodeStr('mix_gain'), 0x00, 4]
  ];

  // Code Section (id = 10)
  // 0: abi_version() -> 1
  const fnAbiVersion = encodeCodeBody([], [
    0x41, ...sleb128(1) // i32.const 1
  ]);

  // 1: peak_limit(x, ceiling) -> min(ceiling, max(-ceiling, x))
  const fnPeakLimit = encodeCodeBody([], [
    0x20, 1, // local.get 1 (ceiling)
    0x20, 1, // local.get 1 (ceiling)
    0x8c,    // f32.neg (-ceiling)
    0x20, 0, // local.get 0 (x)
    0x97,    // f32.max (-ceiling, x)
    0x96     // f32.min (ceiling, ...)
  ]);

  // 2: soft_clip(x, drive) -> (x * drive) / (1.0 + abs(x * drive))
  // local 2 (f32): driven = x * drive
  const fnSoftClip = encodeCodeBody([[1, TYPE_F32]], [
    0x20, 0,             // local.get 0 (x)
    0x20, 1,             // local.get 1 (drive)
    0x94,                // f32.mul
    0x22, 2,             // local.tee 2 (driven)
    0x43, ...f32Bytes(1.0), // f32.const 1.0
    0x20, 2,             // local.get 2 (driven)
    0x8b,                // f32.abs
    0x92,                // f32.add
    0x95                 // f32.div
  ]);

  // 3: one_pole_lp(x, prev, coeff) -> prev + coeff * (x - prev)
  const fnOnePoleLp = encodeCodeBody([], [
    0x20, 1, // local.get 1 (prev)
    0x20, 2, // local.get 2 (coeff)
    0x20, 0, // local.get 0 (x)
    0x20, 1, // local.get 1 (prev)
    0x93,    // f32.sub (x - prev)
    0x94,    // f32.mul (coeff * (x - prev))
    0x92     // f32.add (prev + ...)
  ]);

  // 4: mix_gain(a, b, mix) -> a + mix * (b - a)
  const fnMixGain = encodeCodeBody([], [
    0x20, 0, // local.get 0 (a)
    0x20, 2, // local.get 2 (mix)
    0x20, 1, // local.get 1 (b)
    0x20, 0, // local.get 0 (a)
    0x93,    // f32.sub (b - a)
    0x94,    // f32.mul
    0x92     // f32.add
  ]);

  const bytes = [
    0x00, 0x61, 0x73, 0x6d, // magic \0asm
    0x01, 0x00, 0x00, 0x00, // version 1
    ...encodeSection(1, encodeVec(types)),
    ...encodeSection(3, encodeVec(funcTypeIndices.map((i) => uleb128(i)))),
    ...encodeSection(7, encodeVec(exports)),
    ...encodeSection(10, encodeVec([fnAbiVersion, fnPeakLimit, fnSoftClip, fnOnePoleLp, fnMixGain]))
  ];

  return new Uint8Array(bytes);
}

const wasmBytes = buildDreamDspWasm();
if (!WebAssembly.validate(wasmBytes)) {
  throw new Error('Falha na validação WebAssembly.validate() do binário DSP');
}

const { instance } = await WebAssembly.instantiate(wasmBytes, {});
const ex = instance.exports;
if (ex.abi_version() !== 1) throw new Error('abi_version inválida');
if (Math.abs(ex.peak_limit(1.5, 0.96) - 0.96) > 1e-5) throw new Error('peak_limit inválido');
if (Math.abs(ex.soft_clip(1.0, 1.0) - 0.5) > 1e-5) throw new Error('soft_clip inválido');
if (Math.abs(ex.one_pole_lp(1.0, 0.0, 0.25) - 0.25) > 1e-5) throw new Error('one_pole_lp inválido');
if (Math.abs(ex.mix_gain(0.2, 0.8, 0.5) - 0.5) > 1e-5) throw new Error('mix_gain inválido');

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(WASM_PATH, wasmBytes);

const sha256 = crypto.createHash('sha256').update(wasmBytes).digest('hex');
const manifest = {
  schema: 'sayr-wasm-manifest/v1',
  wasmBuilt: true,
  binary: './assets/wasm/sayr-dream-dsp.wasm',
  bytes: wasmBytes.length,
  sha256,
  abiVersion: 1,
  exports: ['abi_version', 'peak_limit', 'soft_clip', 'one_pole_lp', 'mix_gain'],
  fallback: 'AudioWorklet JS (Zero-Build)',
  note: 'Binário WebAssembly 1.0 MVP DSP gerado deterministicamente por scripts/build-wasm-dsp.mjs.'
};
fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

console.log(`✅ WASM DSP compilado: assets/wasm/sayr-dream-dsp.wasm (${wasmBytes.length} bytes, sha256=${sha256.slice(0, 12)}…)`);
