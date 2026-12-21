# Release Checklist — Sayr Dream Suite (`v3.8.0`)

## 1. Qualidade, Testes & SSOT
- [ ] `npm run qa:suite` aprovado (100% dos testes unitários da Suite + 4 apps embarcados + Smoke HTTP + SSOT SHA-256 + Security Audit 5/5).
- [ ] `npm run check:ssot` aprovado (SHA-256 idêntico em todas as cópias de `src/core/sayr-wave4-engine.js`).
- [ ] `npm run test:e2e:strict` aprovado no CI (Playwright Chromium headless sem `console.error` nem `pageerror`).
- [ ] `npm run hooks:status` confirma `pre-push` ativo nos 5 repositórios.

## 2. Segurança & Integridade PWA
- [ ] CSP estrita (`object-src 'none'`, zero `unsafe-inline` / `unsafe-eval`, zero CDN externa) nos 5 `index.html`.
- [ ] Zero uso de `innerHTML`, `document.write` ou `eval` nos 53+ arquivos JS auditados.
- [ ] Service Workers isolados atualizados (`sayr-dream-suite-v6` e `v23` nos 4 apps).
- [ ] Workflows GitHub Actions com privilégio mínimo (`permissions: contents: read`).

## 3. DSP, Microafinação & Camada Nativa
- [ ] Propagação automática de `tuning-sync` (128 notas Scala) no boot e na troca de escala para os 4 DSPs.
- [ ] Sintaxe C++20 validada em `native/auv3/SayrDreamDSPKernel.hpp` e `native/auv3/sayr_dream_wasm.cpp` (`clang++ -std=c++20 -Wall -Wextra -fsyntax-only`).
- [ ] Workflow `build-wasm.yml` verde no GitHub Actions.
- [ ] Workflow `tauri-desktop.yml` verde em macOS, Linux e Windows (`cargo check` e `--features native-audio`).

## 4. Publicação & Tagging
- [ ] Push em `origin/main` dos 5 repositórios (`app-sayr-dream-suite`, `app-sayr-tape`, `app-sayr-kinetix`, `app-sayr-body`, `app-sayr-optic`).
- [ ] GitHub Pages da Suite validado online (4 iframes + AudioWorklet + `⌘K` Command Palette + modo Árabe RTL).
