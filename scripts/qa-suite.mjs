#!/usr/bin/env node
/**
 * qa-suite.mjs — QA completo da Sayr Dream Suite + 4 apps embarcados + Smoke HTTP + Security Audit 5/5.
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

const steps = [
  { label: 'Sayr Dream Suite (verify)', cwd: root, cmd: ['run', 'verify'] },
  { label: 'Sayr Tape (embedded verify)', cwd: path.join(root, 'apps/tape'), cmd: ['run', 'verify'] },
  { label: 'Sayr Kinetix (embedded verify)', cwd: path.join(root, 'apps/kinetix'), cmd: ['run', 'verify'] },
  { label: 'Sayr Body (embedded verify)', cwd: path.join(root, 'apps/body'), cmd: ['run', 'verify'] },
  { label: 'Sayr Optic (embedded verify)', cwd: path.join(root, 'apps/optic'), cmd: ['run', 'verify'] },
  { label: 'SSOT SHA-256 (sayr-wave4-engine)', cwd: root, cmd: ['run', 'check:ssot'] },
  { label: 'Smoke HTTP E2E', cwd: root, cmd: ['run', 'smoke:suite'] },
  { label: 'Security Audit 5/5', cwd: root, cmd: ['run', 'security:audit'] }
];

for (const step of steps) {
  console.log(`\n━━━ ${step.label} ━━━`);
  execFileSync('npm', step.cmd, { cwd: step.cwd, stdio: 'inherit' });
}
console.log('\n✅ QA SUITE COMPLETO [sayr-dream-suite] — 5/5 módulos + SSOT + Smoke HTTP + Security Audit aprovados.');
