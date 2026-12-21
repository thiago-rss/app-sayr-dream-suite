/**
 * native-daw-bridge.js — Ponte unificada Web / Tauri v2 (OSC UDP + cpal/midir) / AUv3 (MTS-ESP + Ableton Link).
 */

export function detectNativeHost(win = typeof window !== 'undefined' ? window : null) {
  if (!win) return { runtime: 'headless', tauri: false, auv3: false, osc: false, link: false, mtsEsp: false };
  const tauri = Boolean(win.__TAURI_INTERNALS__ || win.__TAURI__);
  const auv3 = Boolean(win.webkit?.messageHandlers?.sayrHost);
  return {
    runtime: tauri ? 'tauri-v2' : auv3 ? 'auv3-wkwebview' : 'web-pwa',
    tauri,
    auv3,
    osc: tauri,
    link: tauri || auv3,
    mtsEsp: auv3
  };
}

export function buildOscMessage(address, args = []) {
  const cleanAddr = String(address || '/sayr/noop').startsWith('/') ? String(address) : `/${address}`;
  const cleanArgs = Array.isArray(args) ? args.map((v) => (typeof v === 'number' && !Number.isFinite(v) ? 0 : v)) : [];
  return {
    protocol: 'osc/1.0',
    address: cleanAddr,
    args: cleanArgs,
    timestampMs: Date.now()
  };
}

export class NativeDawBridge {
  constructor(win = typeof window !== 'undefined' ? window : null) {
    this.win = win;
    this.host = detectNativeHost(win);
    this.oscTarget = '127.0.0.1:9000';
    this.history = [];
  }

  async sendOsc(address, args = []) {
    const packet = buildOscMessage(address, args);
    this.history.unshift(packet);
    if (this.history.length > 24) this.history.length = 24;

    if (this.host.tauri && this.win?.__TAURI_INTERNALS__?.invoke) {
      try {
        await this.win.__TAURI_INTERNALS__.invoke('send_osc_udp', {
          target: this.oscTarget,
          address: packet.address,
          args: packet.args
        });
        return { delivered: true, transport: 'tauri-osc-udp', packet };
      } catch {
        return { delivered: false, transport: 'tauri-osc-error', packet };
      }
    }
    if (this.host.auv3 && this.win?.webkit?.messageHandlers?.sayrHost) {
      this.win.webkit.messageHandlers.sayrHost.postMessage({ type: 'osc', ...packet });
      return { delivered: true, transport: 'auv3-host', packet };
    }
    return { delivered: false, transport: 'web-queue', packet };
  }

  async syncAbletonLink(bpm, playing) {
    return this.sendOsc('/sayr/link/state', [Number(bpm) || 100, playing ? 1 : 0]);
  }

  async pushMtsEspTable(scaleName, tableHz) {
    const count = Array.isArray(tableHz) ? tableHz.length : 0;
    return this.sendOsc('/sayr/mtsesp/table', [String(scaleName || '24-TET'), count]);
  }

  async readSharedVaultScala() {
    if (this.host.tauri && this.win?.__TAURI_INTERNALS__?.invoke) {
      try {
        const raw = await this.win.__TAURI_INTERNALS__.invoke('read_shared_vault_scala');
        return JSON.parse(raw || '[]');
      } catch {
        return [];
      }
    }
    return [];
  }

  async exportIrToSharedVault(name, wavBytes) {
    if (this.host.tauri && this.win?.__TAURI_INTERNALS__?.invoke && wavBytes) {
      try {
        const path = await this.win.__TAURI_INTERNALS__.invoke('write_shared_vault_ir', {
          name: String(name || 'sayr_body_ir'),
          wavBytes: Array.from(wavBytes)
        });
        return { saved: true, path };
      } catch (err) {
        return { saved: false, error: String(err) };
      }
    }
    return { saved: false, error: 'tauri-unavailable' };
  }
}
