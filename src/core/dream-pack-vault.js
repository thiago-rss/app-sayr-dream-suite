/**
 * dream-pack-vault.js — Cofre persistente .sayrpack/v3 da Sayr Dream Suite
 * com sanitização estrita anti-prototype-pollution (paridade com Sayr Audio Labs).
 */

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const STORAGE_KEY = 'sayr-dream-suite:vault:v1';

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

export function buildSuiteSayrPack({ name, bpm, macroX, macroY, binaural, setlist, theme, lang, scalaPreset }) {
  return {
    schema: 'sayrpack/v3',
    app: 'sayr-dream-suite',
    version: '2.6.1',
    name: String(name || 'Dream Suite Session').slice(0, 80),
    createdAt: new Date().toISOString(),
    studio: {
      bpm: Math.max(40, Math.min(220, Number(bpm) || 100)),
      macroX: Number.isFinite(macroX) ? macroX : 0.5,
      macroY: Number.isFinite(macroY) ? macroY : 0.5,
      binaural: sanitizeUntrustedJson(binaural || {}),
      theme: String(theme || 'damascus_oud'),
      lang: String(lang || 'pt'),
      scalaPreset: String(scalaPreset || '24-tet')
    },
    setlist: sanitizeUntrustedJson(Array.isArray(setlist) ? setlist : [])
  };
}

export function parseSuiteSayrPack(rawText) {
  const parsed = sanitizeUntrustedJson(JSON.parse(rawText));
  if (!parsed || typeof parsed !== 'object') throw new Error('JSON inválido');
  const validSchemas = new Set(['sayrpack/v3', 'sayrpack/v2', 'sayrpack/v1', '1.0']);
  if (!validSchemas.has(parsed.schema)) throw new Error('Schema .sayrpack não suportado');
  if (!parsed.studio && !Array.isArray(parsed.setlist)) throw new Error('Conteúdo de Suite ausente');
  return parsed;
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
