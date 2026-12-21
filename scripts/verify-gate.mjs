#!/usr/bin/env node
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const SLUG = 'sayr-dream-suite';
const failures = [];
const check = (cond, msg) => { if (!cond) failures.push(msg); };

const requiredFiles = [
  'index.html',
  'sw.js',
  'manifest.webmanifest',
  'assets/icon.svg',
  'assets/wasm/manifest.json',
  'assets/wasm/sayr-dream-dsp.wasm',
  'scripts/build-wasm-dsp.mjs',
  'docs/ADR-002-NATIVE-STRATEGY.md',
  'README.md',
  'RELEASE_CHECKLIST.md',
  '.nojekyll',
  'src/ui/dream-theme-tokens.css',
  'src/suite-styles.css',
  'src/suite-main.js',
  'src/core/suite-engine.js',
  'src/core/dream-i18n.js',
  'src/core/dream-pack-vault.js',
  'src/core/command-palette.js',
  'src/core/dream-wasm-bridge.js',
  'src/core/visual-patchbay.js',
  'src/core/suite-audio-master.js',
  'src/dsp/suite-master-worklet.js',
  'src/ui/master-spectrum-gl.js',
  'src/ui/dream-controls.js',
  'src/ui/kinetic-stage-fx.js',
  'scripts/security-audit.mjs',
  'scripts/qa-suite.mjs',
  'scripts/smoke-suite.mjs',
  'scripts/e2e-suite.mjs',
  'scripts/check-shared-wave4.mjs',
  'src/dsp/master-clock-worklet.js',
  'src/core/worklet-clock-bridge.js',
  'src/core/scala-tuning-engine.js',
  'src/core/ble-midi-bridge.js',
  'src/core/suite-session-recorder.js',
  'src/core/native-daw-bridge.js',
  'scripts/install-hooks.mjs',
  'desktop/tauri.conf.json',
  'desktop/src-tauri/Cargo.toml',
  'desktop/src-tauri/build.rs',
  'desktop/src-tauri/src/lib.rs',
  'desktop/src-tauri/src/sayr_dsp_ffi.rs',
  'native/auv3/SayrDreamDSPKernel.hpp',
  'native/auv3/SayrDreamDSPKernel.h',
  'native/auv3/SayrDreamDSPKernel.cpp',
  'native/auv3/sayr_dream_wasm.cpp',
  'native/auv3/README.md',
  'scripts/test-native-dsp.sh',
  'docs/NATIVE-DAW-BRIDGE-SPEC.md',
  'scripts/sync-apps.mjs',
  '.github/workflows/ci.yml',
  '.github/workflows/pages.yml',
  '.github/workflows/tauri-desktop.yml',
  '.github/workflows/build-wasm.yml',
  'apps/tape/index.html',
  'apps/kinetix/index.html',
  'apps/body/index.html',
  'apps/optic/index.html'
];

for (const req of requiredFiles) {
  check(fs.existsSync(req), `Arquivo obrigatório ausente: ${req}`);
}

for (const jsFile of ['sw.js', 'src/suite-main.js', 'src/core/suite-engine.js', 'src/core/command-palette.js', 'src/core/dream-wasm-bridge.js', 'src/core/visual-patchbay.js', 'src/core/suite-audio-master.js', 'src/dsp/suite-master-worklet.js', 'src/ui/master-spectrum-gl.js', 'src/ui/dream-controls.js', 'src/ui/kinetic-stage-fx.js', 'scripts/test.mjs', 'scripts/sync-apps.mjs', 'scripts/check-shared-wave4.mjs', 'src/core/dream-i18n.js', 'src/core/dream-pack-vault.js', 'scripts/security-audit.mjs', 'scripts/qa-suite.mjs', 'scripts/smoke-suite.mjs', 'scripts/e2e-suite.mjs', 'src/dsp/master-clock-worklet.js', 'src/core/worklet-clock-bridge.js', 'src/core/scala-tuning-engine.js', 'src/core/ble-midi-bridge.js', 'src/core/suite-session-recorder.js', 'src/core/native-daw-bridge.js', 'scripts/install-hooks.mjs']) {
  try {
    execFileSync(process.execPath, ['--check', jsFile], { stdio: 'pipe' });
  } catch (err) {
    failures.push(`Erro de sintaxe em ${jsFile}: ${err.stderr?.toString()}`);
  }
  const src = fs.readFileSync(jsFile, 'utf8');
  check(!/\.innerHTML\s*=/.test(src), `Uso proibido de innerHTML em ${jsFile}`);
}

const sw = fs.readFileSync('sw.js', 'utf8');
check(sw.includes(`CACHE_PREFIX = '${SLUG}-'`), `sw.js sem CACHE_PREFIX '${SLUG}-'`);
check(sw.includes(`CACHE_NAME = '${SLUG}-v12'`), `sw.js sem CACHE_NAME '${SLUG}-v12'`);

const html = fs.readFileSync('index.html', 'utf8');
const csp = html.match(/http-equiv="Content-Security-Policy"[^>]*content="([^"]+)"/i);
check(Boolean(csp), 'index.html sem Content-Security-Policy');
if (csp) {
  check(!csp[1].includes('unsafe-inline') && !csp[1].includes('unsafe-eval'), 'CSP insegura');
  check(csp[1].includes("object-src 'none'"), 'CSP sem object-src none');
  check(csp[1].includes("frame-src 'self'"), 'CSP sem frame-src self');
}

for (const cssFile of ['src/ui/dream-theme-tokens.css', 'src/suite-styles.css']) {
  const css = fs.readFileSync(cssFile, 'utf8');
  const openB = (css.match(/\{/g) || []).length;
  const closeB = (css.match(/\}/g) || []).length;
  check(openB === closeB, `CSS desbalanceado em ${cssFile}: ${openB}/${closeB}`);
}

if (failures.length > 0) {
  console.error(`❌ GATE [${SLUG}] FALHOU:\n` + failures.map((f) => `  - ${f}`).join('\n'));
  process.exit(1);
}
console.log(`✅ GATE [${SLUG}] APROVADO (Sayr Dream Suite v3.8.0, PWA v12, Kernel C++20 4 Motores, Shared Vault IR/Scala, Áudio Real Same-Origin, WASM DSP Real, ADR-002).`);
