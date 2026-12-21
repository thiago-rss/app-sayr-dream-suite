/**
 * dream-wasm-bridge.js — Ponte Híbrida C++20 WASM + AudioWorklet com fallback transparente.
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
      this.mode = 'cpp20-wasm';
      return this.status();
    } catch (err) {
      this.lastError = err?.message || 'WASM indisponível';
      this.mode = 'audioworklet-fallback';
      return this.status();
    }
  }

  status() {
    return {
      mode: this.mode,
      wasmActive: this.mode === 'cpp20-wasm',
      wasmUrl: this.wasmUrl,
      manifestUrl: this.manifestUrl,
      fallback: 'AudioWorklet JS (Zero-Build)'
    };
  }
}
