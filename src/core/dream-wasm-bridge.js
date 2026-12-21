/**
 * dream-wasm-bridge.js — Ponte Híbrida C++20 WASM + AudioWorklet com fallback transparente.
 * Em paridade com sayrWasmWorkletBridge.js (Sayr Audio Labs Fase 10C).
 */

export class DreamWasmBridge {
  constructor({ wasmUrl = './assets/wasm/sayr-dream-dsp.wasm' } = {}) {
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
      const res = await fetchImpl(this.wasmUrl);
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
      fallback: 'AudioWorklet JS (Zero-Build)'
    };
  }
}
