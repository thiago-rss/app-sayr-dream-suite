/**
 * dream-wasm-bridge.js — Ponte Híbrida WebAssembly DSP + AudioWorklet com fallback transparente.
 * Em paridade com sayrWasmWorkletBridge.js (Sayr Audio Labs Fase 10C).
 * Verifica primeiro assets/wasm/manifest.json (HTTP 200) para evitar 404 em deploys zero-build.
 */

export class DreamWasmBridge {
  constructor({
    manifestUrl = './assets/wasm/manifest.json',
    wasmUrl = './assets/wasm/sayr-dream-dsp.wasm'
  } = {}) {
    this.manifestUrl = manifestUrl;
    this.wasmUrl = wasmUrl;
    this.mode = 'audioworklet-fallback';
    this.instance = null;
    this.exportsList = [];
    this.lastError = null;
  }

  async init(fetchImpl = typeof fetch === 'function' ? fetch : null) {
    if (typeof WebAssembly === 'undefined' || typeof fetchImpl !== 'function') {
      this.mode = 'audioworklet-fallback';
      return this.status();
    }
    try {
      const mRes = await fetchImpl(this.manifestUrl);
      if (!mRes || !mRes.ok) {
        this.mode = 'audioworklet-fallback';
        return this.status();
      }
      const manifest = await mRes.json();
      if (!manifest || manifest.wasmBuilt !== true) {
        this.mode = 'audioworklet-fallback';
        return this.status();
      }
      const targetUrl = typeof manifest.binary === 'string' && manifest.binary.startsWith('./')
        ? manifest.binary
        : this.wasmUrl;
      const res = await fetchImpl(targetUrl);
      if (!res || !res.ok) {
        this.mode = 'audioworklet-fallback';
        return this.status();
      }
      const bytes = await res.arrayBuffer();
      const { instance } = await WebAssembly.instantiate(bytes, {});
      this.instance = instance;
      this.exportsList = Object.keys(instance.exports || {});
      this.mode = 'cpp20-wasm';
      return this.status();
    } catch (err) {
      this.lastError = err?.message || 'WASM indisponível';
      this.mode = 'audioworklet-fallback';
      return this.status();
    }
  }

  abiVersion() {
    if (this.instance?.exports?.abi_version) {
      return this.instance.exports.abi_version();
    }
    return 0;
  }

  peakLimit(x, ceiling = 0.966) {
    if (this.instance?.exports?.peak_limit) {
      return this.instance.exports.peak_limit(x, ceiling);
    }
    return Math.min(ceiling, Math.max(-ceiling, x));
  }

  softClip(x, drive = 1.0) {
    if (this.instance?.exports?.soft_clip) {
      return this.instance.exports.soft_clip(x, drive);
    }
    const d = x * drive;
    return d / (1 + Math.abs(d));
  }

  onePoleLp(x, prev, coeff = 0.25) {
    if (this.instance?.exports?.one_pole_lp) {
      return this.instance.exports.one_pole_lp(x, prev, coeff);
    }
    return prev + coeff * (x - prev);
  }

  mixGain(a, b, mix = 0.5) {
    if (this.instance?.exports?.mix_gain) {
      return this.instance.exports.mix_gain(a, b, mix);
    }
    return a + mix * (b - a);
  }

  status() {
    return {
      mode: this.mode,
      wasmActive: this.mode === 'cpp20-wasm',
      wasmUrl: this.wasmUrl,
      manifestUrl: this.manifestUrl,
      exports: this.exportsList,
      fallback: 'AudioWorklet JS (Zero-Build)'
    };
  }
}
