#!/usr/bin/env node
/**
 * check-shared-wave4.mjs — Verificador SSOT (Single Source of Truth) via SHA-256
 * Garante que `src/core/sayr-wave4-engine.js` permaneça byte-a-byte idêntico
 * nos 4 módulos embarcados e nos 4 repositórios standalone irmãos (quando presentes).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const embeddedTargets = [
  'apps/tape/src/core/sayr-wave4-engine.js',
  'apps/kinetix/src/core/sayr-wave4-engine.js',
  'apps/body/src/core/sayr-wave4-engine.js',
  'apps/optic/src/core/sayr-wave4-engine.js'
];

const siblingTargets = [
  '../app-sayr-tape/src/core/sayr-wave4-engine.js',
  '../app-sayr-kinetix/src/core/sayr-wave4-engine.js',
  '../app-sayr-body/src/core/sayr-wave4-engine.js',
  '../app-sayr-optic/src/core/sayr-wave4-engine.js'
];

function sha256(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

const hashes = new Map();
for (const rel of embeddedTargets) {
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) {
    console.error(`❌ SSOT [sayr-dream-suite]: arquivo obrigatório ausente: ${rel}`);
    process.exit(1);
  }
  hashes.set(rel, sha256(abs));
}

for (const rel of siblingTargets) {
  const abs = path.resolve(root, rel);
  if (fs.existsSync(abs)) {
    hashes.set(rel, sha256(abs));
  }
}

const unique = new Set(hashes.values());
if (unique.size !== 1) {
  console.error('❌ SSOT [sayr-dream-suite] FALHOU: divergência de hash em sayr-wave4-engine.js:');
  for (const [label, h] of hashes.entries()) {
    console.error(`  - ${h.slice(0, 12)}  ${label}`);
  }
  process.exit(1);
}

const [canonicalHash] = unique;
console.log(`✅ SSOT [sayr-dream-suite] APROVADO (${hashes.size} cópias de sayr-wave4-engine.js idênticas · SHA-256 ${canonicalHash.slice(0, 12)}).`);
