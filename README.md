# Sayr Dream Suite (v4.1.0 · ADR-003)

Estação modular unificada de síntese e escultura sonora do **Sayr Audio Labs** (`v4.1.0`, Pilar 3 · *Sayr Labs*), integrando em uma única interface PWA/Tauri v2 offline-first os quatro motores experimentais e compartilhando o núcleo C++20 lock-free `SayrDreamDSPKernel.hpp` com os 4 plugins AUv3 correspondentes (expondo 100% dos recursos v4.1 nas DAWs macOS) em `sayr-studio-macos` (`v49.0.0`, 8 AUv3s no total):

1. **Sayr Tape (`aufx/stpe` · Processador de Áudio & Live Tape Looper)** — 4 rolos magnéticos Hermite, Host/Iqa' Sync, **Loops Polimétricos de Iqa' (`10/8 Sama'i`, `9/8 Aksak`, `7/8 Dawr Hindi`, `10/16 Jurjina`, `4/4 Maqsum`)**, varispeed quantizado em **24-TET**, Feedback HPF, hiss, oxidação alquímica e *freeze*.
2. **Sayr Body (`aufx/sbdy` · Processador Modal Acústico & IR)** — Relicário modal 16 modos com *Modal Pitch Lock*, FDN Householder 8ch, excitação por impulso/MIDI e exportação direta de IR 2048-tap para `SayrSharedVault/shared-irs/`.
3. **Sayr Optic (`aumu/sopt` · Instrumento Digital Aditivo Microtonal & Filtro Espectral)** — 32/128 parciais aditivos em 6 paletas espectrais, ADSR, filtro ZDF SVF, Per-Voice MPE, tabela Scala 128 notas e **Sidechain Spectral Filter de 16 bandas** afinadas no Maqam/Scala ativo.
4. **Sayr Kinetix (`aumi/sknx` · Modulador & Gerador MIDI-MPE / CC / OSC)** — Física multi-partícula (Pêndulos, Órbitas, Colisões) com Gate Note-Off, **Audio-Driven Physics** (envelope-follower para injeção cinética por áudio real), quantização 24-TET/Scala e modulação contínua CC74/CC1/CC11.

## Recursos da Suite (v4.1.0)

- **Paleta de Comandos (`⌘K` / `Ctrl+K`) + 3 Perfis de Onboarding**: acesso instantâneo (inclusive com foco dentro dos iframes) a layouts, escalas Scala, temas Atelier e 3 perfis prontos (*Oudista & Maqam*, *Escultor Espectral*, *Performance ao Vivo*).
- **16 Temas Canônicos Atelier + 6 Idiomas (PT/EN/ES/FR/AR-RTL/TR)**: sincronização completa de paleta entre o shell da suíte e os 4 motores embarcados.
- **Layouts de Estúdio persistentes**: alterne entre **1×1 Foco** (`1`–`4`), **2×1 Duplo** e **2×2 Matriz Completa** sem interromper o áudio.
- **Entrada ao Vivo (`Live In`) & Binaural 3D HRTF (`3D HRTF`)**: capte Oud, voz ou interface diretamente em cada motor com espacialização `PannerNode` HRTF 360°, elevação e auto-órbita global.
- **Scala `.scl`/`.kbm`, BLE MIDI, Cofre `.sayrpack/v3` e Timeline `.sayrsession.json`**: importação/exportação com proteção anti-prototype-pollution e quantização DSP nos 4 motores.
- **Ponte Híbrida C++20 WASM + AudioWorklet, Tauri v2 Desktop (OSC/MTS-ESP Loopback + FFI opt-in) e SSOT SHA-256**: núcleo compartilhado `SayrDreamDSPKernel.hpp` com fallback zero-build sem 404.
- **Exportação DAW (`SFZ/Stems`)**: exporta WAV 24-bit + definição `.sfz` + `.sayrinst.json` (e stems separados por camada no *Optic*).

## Execução Local & Manutenção

```bash
# Servir a Suite localmente (porta 4170)
npm run serve

# Rodar QA completo (5/5 módulos + SSOT SHA-256 + Smoke HTTP + Security Audit)
npm run qa:suite

# Sincronizar alterações dos 4 repositórios irmãos (app-sayr-*) para ./apps/
npm run sync-apps
```
