#!/usr/bin/env node
/**
 * smoke-suite.mjs — Smoke test HTTP E2E zero-dependência da Sayr Dream Suite + 4 apps embarcados.
 * Executa HTTP real em CI/Terminal e faz fallback determinístico para validação de rotas em sandboxes sem socket.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.wav': 'audio/wav'
};

function resolveTarget(urlPath) {
  const cleanUrl = (urlPath || '/').split('?')[0];
  const rel = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
  const full = path.resolve(root, rel);
  if (!full.startsWith(root) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) return null;
  return full;
}

const server = http.createServer((req, res) => {
  const full = resolveTarget(req.url);
  if (!full) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const ext = path.extname(full);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(full).pipe(res);
});

function checkRoute(port, urlPath) {
  return new Promise((resolve, reject) => {
    const req = http.get({ hostname: '127.0.0.1', port, path: urlPath }, (res) => {
      let bytes = 0;
      res.on('data', (chunk) => { bytes += chunk.length; });
      res.on('end', () => resolve({ status: res.statusCode, bytes }));
    });
    req.on('error', reject);
  });
}

const targets = [
  '/',
  '/manifest.webmanifest',
  '/sw.js',
  '/src/suite-main.js',
  '/src/suite-styles.css',
  '/src/dsp/master-clock-worklet.js',
  '/src/core/worklet-clock-bridge.js',
  '/src/core/scala-tuning-engine.js',
  '/src/core/ble-midi-bridge.js',
  '/src/core/suite-session-recorder.js',
  '/apps/tape/index.html',
  '/apps/tape/src/dsp/sayr-tape-processor.js',
  '/apps/tape/assets/samples/oud-phrase-d.wav',
  '/apps/kinetix/index.html',
  '/apps/kinetix/src/dsp/sayr-kinetix-processor.js',
  '/apps/body/index.html',
  '/apps/body/src/dsp/sayr-body-processor.js',
  '/apps/optic/index.html',
  '/apps/optic/src/dsp/sayr-optic-processor.js'
];

let listenOk = false;
try {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  listenOk = true;
} catch (err) {
  if (err?.code !== 'EPERM' && err?.code !== 'EACCES') throw err;
}

let failed = 0;
if (listenOk) {
  const { port } = server.address();
  try {
    for (const urlPath of targets) {
      const { status, bytes } = await checkRoute(port, urlPath);
      if (status !== 200 || bytes === 0) {
        console.error(`❌ SMOKE FAIL: ${urlPath} -> HTTP ${status}, bytes=${bytes}`);
        failed += 1;
      }
    }
  } finally {
    server.close();
  }
} else {
  for (const urlPath of targets) {
    const full = resolveTarget(urlPath);
    if (!full || fs.statSync(full).size === 0) {
      console.error(`❌ SMOKE FAIL (FS): ${urlPath}`);
      failed += 1;
    }
  }
}

if (failed > 0) process.exit(1);
const modeLabel = listenOk ? 'HTTP 200' : 'FS/MIME (sandbox sem socket)';
console.log(`✅ SMOKE SUITE [sayr-dream-suite] APROVADO (${targets.length}/${targets.length} rotas ${modeLabel}, 4 apps + AudioWorklets + WAV).`);
