# Sayr Dream Suite

Estação modular unificada de síntese e escultura sonora do **Sayr Audio Labs** (`v3.8.0`, Pilar 3 · *Sayr Labs*), integrando em uma única interface PWA offline-first os quatro instrumentos experimentais e compartilhando o núcleo C++20 lock-free com os plugins AUv3 do Pilar 2:

1. **Sayr Tape** — Órbitas magnéticas, crosstalk entre cabeças, cânone de cabeça dupla, oxidação alquímica e *splice* de rolo.
2. **Sayr Kinetix** — Física sonora microtonal 24-TET com colisões elásticas cruzadas (Pêndulos ↔ Órbitas ↔ Partículas), campos de força (*Atrator*, *Repulsor*, *Vórtice*) e gravação `.MID`.
3. **Sayr Body** — Relicário modal 3D com Dual-Convolver, excitador contínuo por fricção (*Arco*), *Freeze* espectral e exportação direta para `SayrSharedVault/shared-irs/`.
4. **Sayr Optic** — Prancheta prismática de 128 parciais aditivos com *Vida Orgânica*, transformações generativas de traço (*Eco*, *Retrógrado*, *Harm 24*) e extrator **Imagem → Partitura Espectral**.

## Recursos da Suite (v3.8.0)

- **Paleta de Comandos (`⌘K` / `Ctrl+K`) + 3 Perfis de Onboarding**: acesso instantâneo (inclusive com foco dentro dos iframes) a layouts, escalas Scala, temas Atelier e 3 perfis prontos (*Oudista & Maqam*, *Escultor Espectral*, *Performance ao Vivo*).
- **16 Temas Canônicos Atelier + 6 Idiomas (PT/EN/ES/FR/AR-RTL/TR)**: sincronização completa de paleta entre o shell da suíte e os 4 motores embarcados.
- **Layouts de Estúdio persistentes**: alterne entre **1×1 Foco** (`1`–`4`), **2×1 Duplo** e **2×2 Matriz Completa** sem interromper o áudio.
- **Entrada ao Vivo (`🎙 Live In`) & Binaural 3D HRTF (`🎧 3D HRTF`)**: capte Oud, voz ou interface diretamente em cada motor com espacialização `PannerNode` HRTF 360°, elevação e auto-órbita global.
- **Scala `.scl`/`.kbm`, BLE MIDI, Cofre `.sayrpack/v3` e Timeline `.sayrsession.json`**: importação/exportação com proteção anti-prototype-pollution e quantização DSP nos 4 motores.
- **Ponte Híbrida C++20 WASM + AudioWorklet, Tauri v2 Desktop (OSC/MTS-ESP Loopback + FFI opt-in) e SSOT SHA-256**: núcleo compartilhado `SayrDreamDSPKernel.hpp` com fallback zero-build sem 404.
- **Exportação DAW (`📦 SFZ/Stems`)**: exporta WAV 24-bit + definição `.sfz` + `.sayrinst.json` (e stems separados por camada no *Optic*).

## Execução Local & Manutenção

```bash
# Servir a Suite localmente (porta 4170)
npm run serve

# Rodar QA completo (5/5 módulos + SSOT SHA-256 + Smoke HTTP + Security Audit)
npm run qa:suite

# Sincronizar alterações dos 4 repositórios irmãos (app-sayr-*) para ./apps/
npm run sync-apps
```
