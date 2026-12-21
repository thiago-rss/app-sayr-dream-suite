#!/usr/bin/env node
/**
 * install-hooks.mjs — Instalador idempotente de Git Hooks (pre-push) para os 5 repositórios da Sayr Dream Suite.
 * Uso:
 *   node scripts/install-hooks.mjs --install
 *   node scripts/install-hooks.mjs --status
 *   node scripts/install-hooks.mjs --uninstall
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUITE_ROOT = path.resolve(__dirname, '..');
const WORKSPACE_ROOT = path.resolve(SUITE_ROOT, '..');
const MARKER = '# SAYR-DREAM-SUITE-PRE-PUSH-HOOK-V1';

const args = new Set(process.argv.slice(2));
const mode = args.has('--uninstall') ? 'uninstall' : (args.has('--status') ? 'status' : 'install');

const REPO_CHECKS = {
  'app-sayr-dream-suite': 'npm run qa:suite',
  'app-sayr-tape': 'npm run verify',
  'app-sayr-kinetix': 'npm run verify',
  'app-sayr-body': 'npm run verify',
  'app-sayr-optic': 'npm run verify'
};

function buildHookScript(repoName, checkCmd) {
  return `#!/usr/bin/env bash
${MARKER}
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

if [ "\${SAYR_SKIP_HOOK:-0}" = "1" ]; then
  echo "[Sayr Dream pre-push] Pulando verificação em ${repoName} (SAYR_SKIP_HOOK=1)."
  exit 0
fi

echo "==> [Sayr Dream pre-push] Verificando integridade de ${repoName}..."
${checkCmd}
echo "✓ [Sayr Dream pre-push] ${repoName} aprovado para push."
`;
}

console.log(`=== Sayr Dream Suite Git Hooks (${mode.toUpperCase()}) ===`);

for (const [repo, cmd] of Object.entries(REPO_CHECKS)) {
  const repoDir = path.join(WORKSPACE_ROOT, repo);
  const hooksDir = path.join(repoDir, '.git', 'hooks');
  const hookPath = path.join(hooksDir, 'pre-push');

  if (!fs.existsSync(hooksDir)) {
    console.log(`  [SKIP] ${repo.padEnd(22)} (repositório ausente localmente)`);
    continue;
  }

  const exists = fs.existsSync(hookPath);
  const current = exists ? fs.readFileSync(hookPath, 'utf8') : '';
  const isManaged = current.includes(MARKER);

  if (mode === 'status') {
    const label = !exists ? 'ausente' : (isManaged ? 'ativo (Dream v1)' : 'custom (não gerenciado)');
    console.log(`  • ${repo.padEnd(22)} pre-push: ${label}`);
    continue;
  }

  if (mode === 'uninstall') {
    if (exists && isManaged) {
      fs.unlinkSync(hookPath);
      console.log(`  [REMOVED] ${repo.padEnd(22)} pre-push removido`);
    } else {
      console.log(`  [KEEP]    ${repo.padEnd(22)} nada a remover`);
    }
    continue;
  }

  if (exists && !isManaged) {
    console.log(`  [KEEP]    ${repo.padEnd(22)} pre-push custom existente preservado`);
    continue;
  }

  fs.writeFileSync(hookPath, buildHookScript(repo, cmd), { mode: 0o755 });
  fs.chmodSync(hookPath, 0o755);
  console.log(`  [OK]      ${repo.padEnd(22)} pre-push instalado`);
}
