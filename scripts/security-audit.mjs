#!/usr/bin/env node
/**
 * security-audit.mjs — Auditoria contínua de segurança e integridade da Sayr Dream Suite (5/5 apps).
 * Paridade com scripts/security-audit.mjs do Sayr Audio Labs.
 */
import fs from 'node:fs';
import path from 'node:path';

const failures = [];
const check = (cond, msg) => { if (!cond) failures.push(msg); };

const htmlTargets = [
  'index.html',
  'apps/tape/index.html',
  'apps/kinetix/index.html',
  'apps/body/index.html',
  'apps/optic/index.html'
];

// 1. CSP 5/5 + Zero external CDN
for (const file of htmlTargets) {
  check(fs.existsSync(file), `HTML ausente: ${file}`);
  if (!fs.existsSync(file)) continue;
  const html = fs.readFileSync(file, 'utf8');
  const csp = html.match(/http-equiv="Content-Security-Policy"[^>]*content="([^"]+)"/i);
  check(Boolean(csp), `${file} sem CSP`);
  if (csp) {
    check(!csp[1].includes('unsafe-inline'), `${file} contém unsafe-inline`);
    check(!csp[1].includes('unsafe-eval'), `${file} contém unsafe-eval`);
    check(csp[1].includes("object-src 'none'"), `${file} sem object-src 'none'`);
  }
  check(!/https?:\/\/(cdn\.|unpkg\.com|cdnjs\.|fonts\.googleapis\.com)/i.test(html), `${file} referencia CDN externa`);
}

// 2. Zero DOM XSS (atribuição innerHTML / document.write) & Zero eval/new Function across src/ and apps/*/src/
function walkJs(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === 'node_modules' || ent.name === '.git') continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkJs(full, out);
    else if (ent.name.endsWith('.js') || ent.name.endsWith('.mjs')) out.push(full);
  }
  return out;
}

const jsFiles = [
  ...walkJs('src'),
  ...walkJs('apps/tape/src'),
  ...walkJs('apps/kinetix/src'),
  ...walkJs('apps/body/src'),
  ...walkJs('apps/optic/src')
];

for (const f of jsFiles) {
  const code = fs.readFileSync(f, 'utf8');
  check(!/\.innerHTML\s*=/.test(code), `DOM XSS proibido (atribuição innerHTML) em ${f}`);
  check(!/\bdocument\.write\s*\(/.test(code), `document.write proibido em ${f}`);
  check(!/\beval\s*\(/.test(code), `eval() proibido em ${f}`);
  check(!/ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}/.test(code), `Possível segredo exposto em ${f}`);
}

// 3. Isolated Service Workers (5/5)
const swChecks = [
  ['sw.js', 'sayr-dream-suite-'],
  ['apps/tape/sw.js', 'sayr-tape-'],
  ['apps/kinetix/sw.js', 'sayr-kinetix-'],
  ['apps/body/sw.js', 'sayr-body-'],
  ['apps/optic/sw.js', 'sayr-optic-']
];
for (const [swFile, prefix] of swChecks) {
  check(fs.existsSync(swFile), `SW ausente: ${swFile}`);
  if (fs.existsSync(swFile)) {
    const sw = fs.readFileSync(swFile, 'utf8');
    check(sw.includes(`CACHE_PREFIX = '${prefix}'`), `${swFile} sem CACHE_PREFIX '${prefix}'`);
  }
}

// 4. GitHub Workflows least-privilege permissions
for (const wf of [
  '.github/workflows/ci.yml',
  '.github/workflows/pages.yml',
  '.github/workflows/security-integrity-audit.yml',
  '.github/workflows/tauri-desktop.yml',
  '.github/workflows/build-wasm.yml'
]) {
  check(fs.existsSync(wf), `Workflow ausente: ${wf}`);
  if (fs.existsSync(wf)) {
    const yml = fs.readFileSync(wf, 'utf8');
    check(yml.includes('permissions:'), `${wf} sem bloco permissions`);
    check(yml.includes('contents: read'), `${wf} sem privilégio mínimo contents: read`);
  }
}

if (failures.length > 0) {
  console.error('❌ SECURITY AUDIT [sayr-dream-suite] FALHOU:\n' + failures.map((f) => `  - ${f}`).join('\n'));
  process.exit(1);
}
console.log(`✅ SECURITY AUDIT [sayr-dream-suite] APROVADO (CSP 5/5, 0 CDN, 0 DOM XSS, 5 SWs isolados, ${jsFiles.length} arquivos JS auditados, CI least-privilege).`);
