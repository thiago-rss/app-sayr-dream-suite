# ADR-002 — Estratégia Nativa da Sayr Dream Suite (Web-First + Tauri/WASM vs. Native-First macOS/AUv3)

**Status:** Proposto para aprovação (v3.7.0)  
**Data:** Dezembro de 2026  
**Relação com ADR-001:** Complementa a ADR-001 do *Sayr Audio Labs* (`v2.5.0 Web LTS` + `v42.0.0 Native macOS & 3 AUv3s`), definindo o caminho arquitetural próprio da *Sayr Dream Suite* (`Tape`, `Kinetix`, `Body`, `Optic`).

## 1. Contexto

A Sayr Dream Suite já atingiu na versão `v3.7.0`:
- 4 motores de síntese/física/modelagem/óptica rodando em conjunto no navegador (PWA offline-first, CSP estrita, zero CDN), agora conectados por **barramento de áudio real same-origin (`MediaStream` → Master Bus AudioWorklet Brickwall Limiter + LUFS + Espectro WebGL2)** e **módulo WebAssembly DSP real (`sayr-dream-dsp.wasm`)**.
- Interoperabilidade bidirecional com o *Sayr Audio Labs* e o *Sayr Studio macOS* via `.sayrpack/v3` (`sayrpack/2.0`) e `shared-scala.json` (`SayrSharedScalaEntry`).
- Fundações nativas já presentes no repositório: shell desktop **Tauri v2** (`desktop/src-tauri` com OSC UDP loopback, `cpal`/`midir` e `sayr_dsp_ffi.rs`) e núcleo **C++20** (`native/auv3/SayrDreamDSPKernel.hpp`).

A decisão central para o ciclo `v4.0+` é escolher **onde investir o esforço principal de engenharia nativa** sem fragmentar a base de código nem perder a agilidade criativa do *Observatório Cinético*.

## 2. Opções Avaliadas

### Trilha A — Web-First + Tauri v2 + WASM/C++20 (Desktop Unificado Multiplataforma)
- **Arquitetura:** O frontend do Observatório (HTML/CSS/ES Modules + WebGL2) continua sendo a fonte única de verdade (SSOT). No desktop (macOS/Windows/Linux), é empacotado pelo Tauri v2 com DSP crítico compilado a partir do mesmo kernel C++20 (`SayrDreamDSPKernel.hpp`) para WASM (web) e FFI estático Rust/C++ (Tauri).
- **Vantagens:**
  - 1 única UI para Web, macOS, Windows e Linux (zero duplicação de interface).
  - Iteração visual e sonora muito mais rápida (o Observatório Cinético depende de WebGL2/Canvas 2D/SVG expressivos).
  - Já possui CI de Tauri (`tauri-desktop.yml`) e WASM (`build-wasm.yml`) configurados.
  - Distribuição direta sem revisão da Mac App Store.
- **Limitações:**
  - Não roda como plugin **AUv3** dentro de Logic Pro, Ableton Live ou GarageBand (comunicação com DAW depende de OSC, Ableton Link, MTS-ESP e MIDI virtual/BLE).
  - Latência de áudio no navegador limitada pelo buffer Web Audio (~6–12 ms), embora reduzida via `cpal` no Tauri.

### Trilha B — Native-First macOS (SwiftUI + Metal + 4 AUv3s + Shared App Group Vault)
- **Arquitetura:** Reescrever os 4 motores e o Rack como app nativo SwiftUI + Metal 120Hz (espelhando `sayr-studio-macos` v42.0.0) e empacotar plugins AUv3 individuais:
  1. `SayrTapeAUv3` (Audio Effect — delay/looper magnético polirrítmico)
  2. `SayrBodyAUv3` (Audio Effect / Resonator — relicário modal 3D)
  3. `SayrOpticAUv3` (Music Device / Synth — síntese espectral por imagem/luz)
  4. `SayrKinetixMIDI` (MIDI Processor AUv3 — física orbital 24-TET gerando MIDI/MPE)
- **Compartilhamento com Sayr Audio Labs:** Uso direto do mesmo App Group `group.labs.sayraudio.studio.shared` (`SayrSharedVault/shared-scala.json` e `.sayrpack/v3`), permitindo que uma escala editada no *Sayr Studio macOS* atualize instantaneamente o `SayrTapeAUv3` ou `SayrOpticAUv3` dentro do Logic Pro.
- **Vantagens:**
  - Integração nativa em DAWs macOS/iPadOS (automação de parâmetros, recall de projeto, áudio True Stereo sample-accurate, latência < 3 ms).
  - Renderização Metal a 120 Hz com uso mínimo de CPU/bateria em Apple Silicon.
- **Limitações:**
  - Custo de engenharia ~4× maior (manter 2 UIs completas: Web Observatório + SwiftUI/Metal).
  - Restrito ao ecossistema Apple (macOS/iPadOS).

## 3. Matriz Comparativa

| Dimensão | Trilha A (Web-First + Tauri/WASM) | Trilha B (Native-First SwiftUI + AUv3) | Trilha Híbrida Faseada (Recomendada) |
| :--- | :--- | :--- | :--- |
| Tempo até primeira entrega usável | 2–3 semanas | 10–14 semanas | 3 semanas (Fase 1) + incremental |
| Uso direto em Logic Pro / Ableton (AUv3) | Não (via OSC/MIDI/Link) | Sim (4 plugins AUv3) | Sim (Fases 2–3, começando por Tape + Body) |
| Cobertura de plataformas | Web + macOS + Win + Linux | macOS / iPadOS | Web + Desktop + AUv3 macOS |
| Reaproveitamento do Observatório UI | 100% | 0% (reescrita SwiftUI/Metal) | 100% no Standalone; UI enxuta nos AUv3s |
| Reaproveitamento de `SayrDreamDSPKernel.hpp` | Sim (WASM + FFI) | Sim (Obj-C++ AUv3) | Sim (SSOT C++20 único) |
| Compartilhamento com `sayr-studio-macos` | Via export/import JSON | App Group nativo em tempo real | Ambos (JSON na Web + App Group no macOS) |

## 4. Decisão Recomendada — Trilha Híbrida Faseada em 3 Ondas

Adotar a **Trilha Híbrida Faseada**, mantendo o **Observatório Web + Tauri v2** como estúdio principal unificado e extraindo **plugins AUv3 focados em DSP** a partir do mesmo kernel C++20, sem duplicar o app inteiro em SwiftUI:

### Onda 1 (`v3.8.0` — 2 a 3 semanas): Consolidação do Núcleo Único C++20 + Tauri Desktop Assinado
- Expandir `native/auv3/SayrDreamDSPKernel.hpp` para cobrir os 4 núcleos DSP (Tape Delay/Saturation, Modal Body Bank, Optic Spectral Osc, Kinetix Physics Quantizer) compilados para:
  - **WebAssembly** (`sayr-dream-dsp.wasm` via Emscripten no CI `build-wasm.yml`, substituindo/expandindo o binário MVP atual).
  - **Biblioteca estática C++20** ligada ao Tauri v2 (`desktop/src-tauri`) com áudio nativo `cpal` e MIDI `midir`.
- Entregar instalador `.dmg` macOS (Universal Apple Silicon + Intel) do *Sayr Dream Suite Desktop* lendo diretamente `~/Library/Group Containers/group.labs.sayraudio.studio.shared/SayrSharedVault/shared-scala.json` quando presente.

### Onda 2 (`v4.0.0` — 4 a 6 semanas): Primeiros 2 Plugins AUv3 (`SayrTapeAUv3` + `SayrBodyAUv3`)
- Os dois motores com maior valor imediato dentro de uma DAW são os processadores de áudio (**Tape** e **Body**), pois qualquer faixa de Oud, voz ou sintetizador pode passar por eles.
- Reutilizar a infraestrutura de *App Extension AUv3* e *Shared Vault* já validada em `sayr-studio-macos` (`v42.0.0`), com UI SwiftUI compacta (1 tela por plugin + seletor de escala do Shared Vault), evitando reescrever o Rack inteiro.

### Onda 3 (`v4.2.0` — 4 a 6 semanas): `SayrOpticAUv3` (Synth) + `SayrKinetixMIDI` (AUv3 MIDI FX)
- Empacotar o **Optic** como AUv3 Instrument (`aumu`) e o **Kinetix** como AUv3 MIDI Effect (`aumi`) com suporte a MPE/24-TET, permitindo que o *Kinetix* toque qualquer sintetizador da DAW ou o próprio *Sayr Studio Oud AUv3*.

## 5. Critérios de Go / No-Go antes da Onda 2
1. Kernel C++20 (`SayrDreamDSPKernel.hpp`) com cobertura de testes determinísticos (zero alocações no thread de áudio, zero denormals).
2. Contrato `shared-scala.json` + `.sayrpack/v3` validado em round-trip entre Dream Suite Web, Sayr Audio Labs Web e Sayr Studio macOS.
3. Validação `auval -v` passando 100% no macOS para `SayrTapeAUv3` e `SayrBodyAUv3` antes de iniciar a Onda 3.
