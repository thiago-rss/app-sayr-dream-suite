/**
 * scala-tuning-engine.js — Parser e motor microtonal Scala (.scl / .kbm)
 * com presets 12/19/24/31/53-TET, Just Intonation, Maqam (Hijaz, Bayati)
 * e interoperabilidade bidirecional shared-scala.json (Sayr Studio macOS / AUv3 Shared Vault).
 */

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_SHARED_SCALA_BYTES = 524288;

export const SCALA_PRESETS = {
  '24-tet': {
    name: '24-TET (Quartos de Tom)',
    description: '24 divisões iguais da oitava (padrão Sayr)',
    cents: Array.from({ length: 24 }, (_, i) => ((i + 1) * 1200) / 24)
  },
  '12-tet': {
    name: '12-TET (Temperamento Igual)',
    description: '12 semitons iguais',
    cents: Array.from({ length: 12 }, (_, i) => (i + 1) * 100)
  },
  '19-tet': {
    name: '19-TET (Meantone Estendido)',
    description: '19 divisões iguais da oitava',
    cents: Array.from({ length: 19 }, (_, i) => ((i + 1) * 1200) / 19)
  },
  '31-tet': {
    name: '31-TET (Huygens / Meantone)',
    description: '31 divisões iguais com terças puras',
    cents: Array.from({ length: 31 }, (_, i) => ((i + 1) * 1200) / 31)
  },
  '53-tet': {
    name: '53-TET (Holder / Turco-Otomano)',
    description: '53 comas de Holder por oitava',
    cents: Array.from({ length: 53 }, (_, i) => ((i + 1) * 1200) / 53)
  },
  'hijaz-just': {
    name: 'Hijaz Justo (7 graus)',
    description: 'Escala Hijaz com razões justas',
    cents: [111.73, 386.31, 498.04, 701.96, 813.69, 996.09, 1200]
  },
  'bayati-24': {
    name: 'Bayati Neutro (7 graus)',
    description: 'Bayati com 2º grau neutro (150 cents)',
    cents: [150, 300, 500, 700, 850, 1000, 1200]
  }
};

export function parseScalaScl(text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('!'));

  if (lines.length < 2) throw new Error('Arquivo .scl incompleto');
  const description = lines[0];
  const noteCount = Number.parseInt(lines[1], 10);
  if (!Number.isFinite(noteCount) || noteCount < 1 || noteCount > 128) {
    throw new Error('Contagem de graus .scl inválida');
  }

  const cents = [];
  for (let i = 2; i < lines.length && cents.length < noteCount; i++) {
    const token = lines[i].split(/\s+/)[0];
    if (token.includes('.')) {
      const c = Number.parseFloat(token);
      if (!Number.isFinite(c)) throw new Error(`Valor em cents inválido: ${token}`);
      cents.push(c);
    } else if (token.includes('/')) {
      const [numStr, denStr] = token.split('/');
      const num = Number.parseFloat(numStr);
      const den = Number.parseFloat(denStr);
      if (!Number.isFinite(num) || !Number.isFinite(den) || num <= 0 || den <= 0) {
        throw new Error(`Razão .scl inválida: ${token}`);
      }
      cents.push(1200 * Math.log2(num / den));
    } else {
      const num = Number.parseFloat(token);
      if (!Number.isFinite(num) || num <= 0) throw new Error(`Inteiro .scl inválido: ${token}`);
      cents.push(1200 * Math.log2(num));
    }
  }

  if (cents.length === 0) throw new Error('Nenhum grau encontrado no arquivo .scl');
  return { name: description || 'Scala Custom', description, cents };
}

export function parseScalaKbm(text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('!'));

  if (lines.length < 7) throw new Error('Arquivo .kbm incompleto');
  const mapSize = Number.parseInt(lines[0], 10) || 0;
  const firstNote = Number.parseInt(lines[1], 10) || 0;
  const lastNote = Number.parseInt(lines[2], 10) || 127;
  const middleNote = Number.parseInt(lines[3], 10) || 60;
  const referenceNote = Number.parseInt(lines[4], 10) || 69;
  const referenceHz = Number.parseFloat(lines[5]) || 440;
  const octaveDegree = Number.parseInt(lines[6], 10) || 0;
  return { mapSize, firstNote, lastNote, middleNote, referenceNote, referenceHz, octaveDegree };
}

export function buildFrequencyTable(scale, kbm = null) {
  const cents = scale.cents;
  const n = cents.length;
  const periodCents = cents[n - 1] || 1200;
  const refNote = kbm?.referenceNote ?? 69;
  const refHz = kbm?.referenceHz ?? 440;
  const table = new Array(128);

  for (let midi = 0; midi < 128; midi++) {
    const diff = midi - refNote;
    const oct = Math.floor(diff / n);
    const deg = ((diff % n) + n) % n;
    const degCents = deg === 0 ? 0 : cents[deg - 1];
    const totalCents = oct * periodCents + degCents;
    table[midi] = Number((refHz * Math.pow(2, totalCents / 1200)).toFixed(4));
  }
  return table;
}

export function exportScalaScl(scale) {
  const header = [
    `! ${scale.name || 'sayr-dream-scale'}.scl`,
    scale.description || scale.name || 'Sayr Dream Suite Scale',
    String(scale.cents.length),
    '!'
  ];
  const body = scale.cents.map((c) => ` ${Number(c).toFixed(4)}`);
  return [...header, ...body, ''].join('\n');
}

function makeSharedScalaId(name) {
  const slug = String(name || 'scale').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'scale';
  return `sayr-dream-${slug}`;
}

/**
 * Exporta um ou mais objetos de escala no formato SayrSharedScalaEntry[]
 * compatível com sayr-studio-macos (group.labs.sayraudio.studio.shared/SayrSharedVault/shared-scala.json).
 */
export function exportSharedScalaJson(scalesInput) {
  const list = Array.isArray(scalesInput) ? scalesInput : [scalesInput];
  const nowIso = new Date().toISOString();
  const entries = list
    .filter((s) => s && Array.isArray(s.cents) && s.cents.length > 0)
    .map((s) => ({
      id: typeof s.id === 'string' && s.id.trim() ? s.id.trim() : makeSharedScalaId(s.name),
      name: String(s.name || 'Sayr Dream Scale').slice(0, 80),
      sclText: exportScalaScl(s),
      updatedAt: s.updatedAt || nowIso
    }));
  return JSON.stringify(entries, null, 2);
}

/**
 * Importa e valida shared-scala.json (Sayr Studio macOS / AUv3 Shared Vault).
 * Retorna entradas sanitizadas contendo { id, name, sclText, updatedAt, scale }.
 */
export function parseSharedScalaJson(rawText) {
  const text = String(rawText || '');
  const byteLength = typeof TextEncoder !== 'undefined'
    ? new TextEncoder().encode(text).length
    : text.length;
  if (byteLength > MAX_SHARED_SCALA_BYTES) {
    throw new Error('Arquivo shared-scala.json excede 512 KB');
  }
  const raw = JSON.parse(text, (key, val) => (FORBIDDEN_KEYS.has(key) ? undefined : val));
  const list = Array.isArray(raw) ? raw : (Array.isArray(raw?.entries) ? raw.entries : null);
  if (!list || list.length === 0) {
    throw new Error('Formato shared-scala.json inválido (esperado array de escalas)');
  }
  const results = [];
  for (const item of list.slice(0, 64)) {
    if (!item || typeof item !== 'object' || typeof item.sclText !== 'string') continue;
    const scale = parseScalaScl(item.sclText);
    const name = String(item.name || scale.name || 'Shared Scala').slice(0, 80);
    results.push({
      id: String(item.id || makeSharedScalaId(name)).slice(0, 80),
      name,
      sclText: item.sclText,
      updatedAt: item.updatedAt ?? new Date().toISOString(),
      scale: { ...scale, name }
    });
  }
  if (results.length === 0) {
    throw new Error('Nenhuma escala .scl válida encontrada em shared-scala.json');
  }
  return results;
}
