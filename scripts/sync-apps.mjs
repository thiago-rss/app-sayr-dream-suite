#!/usr/bin/env node
/**
 * sync-apps.mjs — Sincroniza os 4 repositórios irmãos (app-sayr-*) para ./apps/{tape,kinetix,body,optic}/
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const parentDir = path.resolve(rootDir, '..');

const pairs = [
  ['app-sayr-tape', 'tape'],
  ['app-sayr-kinetix', 'kinetix'],
  ['app-sayr-body', 'body'],
  ['app-sayr-optic', 'optic']
];

for (const [srcRepo, dstName] of pairs) {
  const srcPath = path.join(parentDir, srcRepo);
  const dstPath = path.join(rootDir, 'apps', dstName);
  if (!fs.existsSync(srcPath)) {
    console.warn(`⚠️  Repositório irmão não encontrado: ${srcPath}`);
    continue;
  }
  fs.rmSync(dstPath, { recursive: true, force: true });
  fs.mkdirSync(dstPath, { recursive: true });
  execFileSync('rsync', [
    '-a',
    '--exclude=.git',
    '--exclude=node_modules',
    '--exclude=.DS_Store',
    '--exclude=.github',
    `${srcPath}/`,
    `${dstPath}/`
  ], { stdio: 'inherit' });
  console.log(`✅ Sincronizado ${srcRepo} → apps/${dstName}`);
}
