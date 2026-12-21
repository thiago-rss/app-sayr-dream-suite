/**
 * ble-midi-bridge.js — Ponte Bluetooth Low Energy MIDI (Web Bluetooth GATT)
 * com decodificador padrão BLE-MIDI 1.0 (Note On/Off, CC, Pitch Bend).
 */

export const BLE_MIDI_SERVICE_UUID = '03b80e5a-ede8-4b33-a751-6ce34ec4c700';
export const BLE_MIDI_CHAR_UUID = '7772e5db-3868-4112-a1a9-f2669d106bf3';

export function decodeBleMidiPacket(bytes) {
  const events = [];
  if (!bytes || bytes.length < 3) return events;
  // Byte 0: header (bit 7 = 1); Byte 1+: timestamp bytes (bit 7 = 1) + MIDI status/data
  let i = 1;
  let runningStatus = 0;

  while (i < bytes.length) {
    // Pula timestamp byte (MSB = 1) seguido por status byte (MSB = 1)
    if ((bytes[i] & 0x80) !== 0 && i + 1 < bytes.length && (bytes[i + 1] & 0x80) !== 0) {
      i += 1;
      runningStatus = bytes[i];
      i += 1;
    } else if ((bytes[i] & 0x80) !== 0) {
      // Timestamp seguido por running status data
      i += 1;
    }

    const type = runningStatus & 0xf0;
    const channel = runningStatus & 0x0f;
    if (type === 0x90 || type === 0x80 || type === 0xb0 || type === 0xe0) {
      if (i + 1 >= bytes.length) break;
      const d1 = bytes[i] & 0x7f;
      const d2 = bytes[i + 1] & 0x7f;
      i += 2;
      if (type === 0x90 && d2 > 0) events.push({ kind: 'noteon', channel, note: d1, velocity: d2 / 127 });
      else if (type === 0x80 || (type === 0x90 && d2 === 0)) events.push({ kind: 'noteoff', channel, note: d1 });
      else if (type === 0xb0) events.push({ kind: 'cc', channel, cc: d1, value: d2 / 127 });
      else if (type === 0xe0) events.push({ kind: 'pitchbend', channel, value: (((d2 << 7) | d1) - 8192) / 8192 });
    } else {
      i += 1;
    }
  }
  return events;
}

export class BleMidiBridge {
  constructor(onEvents = () => {}, onStatus = () => {}) {
    this.onEvents = onEvents;
    this.onStatus = onStatus;
    this.device = null;
    this.characteristic = null;
    this.connected = false;
  }

  get supported() {
    return typeof navigator !== 'undefined' && Boolean(navigator.bluetooth?.requestDevice);
  }

  async connect() {
    if (!this.supported) {
      this.onStatus('Web Bluetooth indisponível neste navegador');
      return false;
    }
    try {
      this.device = await navigator.bluetooth.requestDevice({
        filters: [{ services: [BLE_MIDI_SERVICE_UUID] }]
      });
      const server = await this.device.gatt.connect();
      const service = await server.getPrimaryService(BLE_MIDI_SERVICE_UUID);
      this.characteristic = await service.getCharacteristic(BLE_MIDI_CHAR_UUID);
      await this.characteristic.startNotifications();
      this.characteristic.addEventListener('characteristicvaluechanged', (ev) => {
        const dv = ev.target.value;
        const arr = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
        const decoded = decodeBleMidiPacket(arr);
        if (decoded.length > 0) this.onEvents(decoded);
      });
      this.connected = true;
      this.onStatus(`BLE MIDI conectado: ${this.device.name || 'Dispositivo MIDI'}`);
      return true;
    } catch (err) {
      this.onStatus(err?.message || 'Conexão BLE MIDI cancelada');
      return false;
    }
  }

  disconnect() {
    try { this.device?.gatt?.disconnect(); } catch { /* ignore */ }
    this.connected = false;
    this.onStatus('BLE MIDI desconectado');
  }
}
