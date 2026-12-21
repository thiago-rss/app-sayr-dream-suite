# Sayr Dream Suite — AUv3 C++20 DSP Kernel (`aumu/sdrm/Sayr`)

Este diretório contém o kernel C++20 *header-only* e *lock-free* (`SayrDreamDSPKernel.hpp`) desenhado em paridade arquitetural com o `SayrDSPKernel` do `sayr-studio-macos`.

## Contrato de Integração (Xcode / Swift 6 + AUv3)
- **Tipo / Subtipo / Fabricante**: `aumu` / `sdrm` / `Sayr` (Instrumento + Processador Modal)
- **Microafinação MTS-ESP**: `MicrotonalTuningTable::loadScalaTable` aceita as mesmas 128 frequências Hz geradas por `src/core/scala-tuning-engine.js` e propagadas via `tuning-sync` / `/sayr/mts-esp/table`.
- **Segurança Real-Time**: Zero alocações no heap, zero mutexes e zero syscalls dentro de `processBlock`.
- **UI Híbrida**: O `WKWebView` da extensão AUv3 carrega `index.html` da Suite e envia parâmetros via `window.webkit.messageHandlers.sayrDreamNative` (já detectado automaticamente por `src/core/native-daw-bridge.js`).
