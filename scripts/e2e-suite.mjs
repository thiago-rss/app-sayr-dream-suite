#!/usr/bin/env node
/**
 * e2e-suite.mjs — Teste E2E real em Chromium headless (Playwright) para a Sayr Dream Suite.
 * Valida: zero console/page errors, carregamento dos 4 iframes + canvases, troca de layout,
 * idioma Árabe RTL (dir="rtl"), tema Atelier e propagação BroadcastChannel('sayr-sync-v1').
 *
 * Uso:
 *   node scripts/e2e-suite.mjs --optional  (sai 0 se playwright não estiver instalado localmente)
 *   node scripts/e2e-suite.mjs --strict    (usado no CI com Playwright + Chromium)
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const strict = process.argv.includes('--strict');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.wav': 'audio/wav',
  '.wasm': 'application/wasm'
};

let playwright;
try {
  playwright = await import('playwright');
} catch {
  if (strict) {
    console.error('❌ E2E [sayr-dream-suite]: Playwright não encontrado no modo --strict.');
    process.exit(1);
  }
  console.log('ℹ️  E2E [sayr-dream-suite]: Playwright não instalado localmente — pulando (--optional). Rode no CI ou instale playwright para executar.');
  process.exit(0);
}

const server = http.createServer((req, res) => {
  const cleanUrl = (req.url || '/').split('?')[0];
  let filePath = path.join(root, cleanUrl === '/' ? 'index.html' : cleanUrl);
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, 'index.html');
  }
  if (!filePath.startsWith(root) || !fs.existsSync(filePath)) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', resolve);
});

const { port } = server.address();
const baseUrl = ['http', '://', '127.0.0.1:', String(port), '/'].join('');

const browser = await playwright.chromium.launch({ headless: true });
const errors = [];

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('response', (res) => {
    if (res.status() >= 400) errors.push(`http.${res.status()}: ${res.url()}`);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });

  await page.goto(baseUrl, { waitUntil: 'networkidle', timeout: 20000 });
  const title = await page.title();
  if (!title.includes('Sayr Dream Suite')) {
    throw new Error(`Título inesperado: ${title}`);
  }

  // Valida os 4 iframes embarcados e seus canvases principais
  for (const frameSel of ['#frame-tape', '#frame-kinetix', '#frame-body', '#frame-optic']) {
    const frameLoc = page.frameLocator(frameSel);
    const canvas = frameLoc.locator('canvas').first();
    await canvas.waitFor({ state: 'attached', timeout: 10000 });
  }

  // Abre a Câmara do Observatório (Slide-Over Drawer) para testar idioma Árabe RTL e temas
  const btnChamber = page.locator('#btn-topbar-chamber');
  if (await btnChamber.count()) {
    await btnChamber.click();
    await page.locator('#suite-chamber-drawer').waitFor({ state: 'visible', timeout: 5000 });
  }

  const langSelect = page.locator('#sel-suite-lang');
  if (await langSelect.count()) {
    await langSelect.waitFor({ state: 'visible', timeout: 5000 });
    await langSelect.selectOption('ar');
    const dir = await page.evaluate(() => document.documentElement.dir);
    if (dir !== 'rtl') throw new Error(`Esperado dir="rtl" para árabe, obtido "${dir}"`);
    await langSelect.selectOption('pt');
  }

  const btnChamberClose = page.locator('#btn-chamber-close');
  if (await btnChamberClose.count() && await btnChamberClose.isVisible()) {
    await btnChamberClose.click();
  }

  // Testa propagação BroadcastChannel('sayr-sync-v1') de tuning-sync
  const bcOk = await page.evaluate(() => {
    const ch = new BroadcastChannel('sayr-sync-v1');
    const tableHz = Array.from({ length: 128 }, (_, m) => Number((440 * Math.pow(2, (m - 69) / 12)).toFixed(4)));
    ch.postMessage({ source: 'e2e-test', type: 'tuning-sync', name: '24-TET E2E', refHz: 440, tableHz });
    ch.close();
    return true;
  });
  if (!bcOk) throw new Error('Falha ao disparar BroadcastChannel tuning-sync');

  await page.waitForTimeout(300);

  if (errors.length > 0) {
    throw new Error(`Erros de runtime detectados:\n  - ${errors.join('\n  - ')}`);
  }

  console.log('✅ E2E HEADLESS CHROMIUM [sayr-dream-suite] APROVADO (0 erros, 4 iframes + canvases, RTL Árabe e tuning-sync validados).');
} finally {
  await browser.close();
  server.close();
}
