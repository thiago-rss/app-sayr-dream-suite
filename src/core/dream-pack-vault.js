/**
 * dream-pack-vault.js — Cofre persistente .sayrpack/v3 da Sayr Dream Suite
 * 100% interoperável com sayr-audio-labs (sayrpack.schema.json) e sayr-studio-macos,
 * com guarda de 512 KB e sanitização estrita anti-prototype-pollution.
 */

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const STORAGE_KEY = 'sayr-dream-suite:vault:v1';
export const MAX_SAYRPACK_BYTES = 524288;

export const SUPPORTED_SAYRPACK_SCHEMAS = new Set([
  'sayrpack/v1',
  'sayrpack/v2',
  'sayrpack/v3',
  'sayrpack/1.0',
  'sayrpack/2.0',
  'oudpack/v1',
  '1.0'
]);

const LABS_STUDIOS = new Set(['oud', 'melograph', 'fretlab', 'basslab', 'microlab', 'iqa']);

const MAQAM_TO_SCALA_PRESET = {
  hijaz: 'hijaz-just',
  bayati: 'bayati-24',
  rast: '24-tet',
  saba: '24-tet',
  nahawand: '12-tet',
  kurd: '12-tet',
  sikah: '24-tet',
  ajam: '12-tet'
};

export function sanitizeUntrustedJson(value, depth = 0) {
  if (depth > 12) return null;
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.slice(0, 512).map((item) => sanitizeUntrustedJson(item, depth + 1));
  }
  const clean = Object.create(null);
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    clean[key] = sanitizeUntrustedJson(value[key], depth + 1);
  }
  return Object.assign({}, clean);
}

export function buildSuiteSayrPack({
  name,
  bpm,
  macroX,
  macroY,
  binaural,
  setlist,
  theme,
  lang,
  scalaPreset,
  scalaScl
}) {
  const safeBpm = Math.max(40, Math.min(220, Number(bpm) || 100));
  const safePreset = String(scalaPreset || '24-tet');
  return {
    schema: 'sayrpack/v3',
    schemaVersion: 'sayrpack/2.0',
    originPlatform: 'web',
    app: 'sayr-dream-suite',
    version: '3.7.0',
    name: String(name || 'Dream Suite Session').slice(0, 80),
    createdAt: new Date().toISOString(),
    bpm: safeBpm,
    tuning: {
      preset: safePreset,
      sclText: typeof scalaScl === 'string' && scalaScl.trim().length > 0 ? scalaScl : null
    },
    studio: {
      bpm: safeBpm,
      macroX: Number.isFinite(macroX) ? macroX : 0.5,
      macroY: Number.isFinite(macroY) ? macroY : 0.5,
      binaural: sanitizeUntrustedJson(binaural || {}),
      theme: String(theme || 'abyssal_dichroic'),
      lang: String(lang || 'pt'),
      scalaPreset: safePreset,
      scalaScl: typeof scalaScl === 'string' && scalaScl.trim().length > 0 ? scalaScl : null
    },
    setlist: sanitizeUntrustedJson(Array.isArray(setlist) ? setlist : [])
  };
}

function normalizeLabsPack(parsed) {
  const srcStudio = typeof parsed.studio === 'string' ? parsed.studio : null;
  const payload = parsed.payload || parsed.state || parsed.data || {};
  const rawBpm = Number(
    parsed.bpm ?? parsed.tempo ?? payload.bpm ?? payload.tempo ?? parsed.iqa?.bpm
  );
  const bpm = Number.isFinite(rawBpm) ? Math.max(40, Math.min(220, Math.round(rawBpm))) : 100;

  const rawMaqam = String(
    parsed.maqam?.id || parsed.maqam?.name || parsed.maqam || payload.maqam || ''
  ).toLowerCase();
  let scalaPreset = '24-tet';
  for (const [key, presetId] of Object.entries(MAQAM_TO_SCALA_PRESET)) {
    if (rawMaqam.includes(key)) {
      scalaPreset = presetId;
      break;
    }
  }

  const sclText = parsed.tuning?.sclText
    || parsed.scala?.sclText
    || parsed.sclText
    || payload.sclText
    || null;

  const title = parsed.name
    || parsed.title
    || (srcStudio ? `Labs (${srcStudio})${rawMaqam ? ` · ${rawMaqam}` : ''}` : 'Sayr Audio Labs Pack');

  return {
    schema: parsed.schema || parsed.schemaVersion || 'sayrpack/v3',
    schemaVersion: parsed.schemaVersion || 'sayrpack/2.0',
    originPlatform: parsed.originPlatform || 'sayr-audio-labs',
    app: parsed.app || 'sayr-audio-labs',
    name: String(title).slice(0, 80),
    createdAt: parsed.createdAt || new Date().toISOString(),
    labsOrigin: {
      studio: srcStudio || 'labs',
      maqam: rawMaqam || null,
      iqa: parsed.iqa || payload.iqa || null
    },
    studio: {
      bpm,
      macroX: 0.5,
      macroY: 0.5,
      binaural: {},
      theme: 'abyssal_dichroic',
      lang: parsed.lang || 'pt',
      scalaPreset,
      scalaScl: typeof sclText === 'string' ? sclText : null
    },
    setlist: Array.isArray(parsed.setlist) ? parsed.setlist : []
  };
}

export function parseSuiteSayrPack(rawText) {
  const text = String(rawText || '');
  const byteLength = typeof TextEncoder !== 'undefined'
    ? new TextEncoder().encode(text).length
    : text.length;
  if (byteLength > MAX_SAYRPACK_BYTES) {
    throw new Error(`Arquivo .sayrpack excede o limite de ${MAX_SAYRPACK_BYTES} bytes`);
  }
  const parsed = sanitizeUntrustedJson(JSON.parse(text));
  if (!parsed || typeof parsed !== 'object') throw new Error('JSON inválido');
  const schemaTag = parsed.schema || parsed.schemaVersion;
  if (!SUPPORTED_SAYRPACK_SCHEMAS.has(schemaTag)) {
    throw new Error('Schema .sayrpack não suportado');
  }

  const isDreamObjectStudio = parsed.studio && typeof parsed.studio === 'object' && !Array.isArray(parsed.studio);
  if (isDreamObjectStudio || Array.isArray(parsed.setlist)) {
    return parsed;
  }

  const isLabsStudio = typeof parsed.studio === 'string' && LABS_STUDIOS.has(parsed.studio);
  const hasLabsPayload = Boolean(
    isLabsStudio
    || parsed.maqam
    || parsed.iqa
    || parsed.tuning
    || parsed.scala
    || parsed.sclText
    || parsed.payload
    || parsed.state
  );
  if (hasLabsPayload) {
    return normalizeLabsPack(parsed);
  }

  throw new Error('Conteúdo de Suite ou Sayr Audio Labs ausente');
}

export class DreamPackVault {
  constructor(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
    this.storage = storage;
    this.items = [];
    this._load();
  }

  _load() {
    if (!this.storage) return;
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = sanitizeUntrustedJson(JSON.parse(raw));
      if (Array.isArray(parsed)) this.items = parsed;
    } catch { /* ignore */ }
  }

  _save() {
    if (!this.storage) return;
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.items.slice(0, 32)));
    } catch { /* ignore */ }
  }

  addPack(pack) {
    const clean = sanitizeUntrustedJson(pack);
    const entry = {
      id: `pack-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: clean.name || 'Dream Pack',
      createdAt: clean.createdAt || new Date().toISOString(),
      pack: clean
    };
    this.items.unshift(entry);
    if (this.items.length > 32) this.items.length = 32;
    this._save();
    return entry;
  }

  removePack(id) {
    this.items = this.items.filter((item) => item.id !== id);
    this._save();
  }

  getPack(id) {
    return this.items.find((item) => item.id === id) || null;
  }
}
