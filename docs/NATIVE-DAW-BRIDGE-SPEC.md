# Sayr Dream Suite — Especificação Nativa Desktop (Tauri v2) & DAW (AUv3 / MTS-ESP / Ableton Link)

Este documento define o contrato de interoperabilidade nativa da **Sayr Dream Suite (`v2.4.0`)** com o ecossistema **Sayr Audio Labs** (`sayr-desktop-tauri` e `sayr-studio-macos`).

## 1. Shell Desktop Multiplataforma (Tauri v2)
- **Localização:** `desktop/tauri.conf.json` e `desktop/src-tauri/`
- **Bundle ID:** `com.sayraudiolabs.dreamsuite`
- **Features Rust:** `--features native-audio` ativa `cpal` (áudio nativo de baixa latência) e `midir` (MIDI nativo USB/virtual).
- **Comandos IPC expostos ao WebView (`src/core/native-daw-bridge.js`):**
  - `bridge_status()` → retorna `{ runtime, osc_udp, native_audio, version }`.
  - `send_osc_udp(target, address, args)` → envia pacotes OSC UDP (padrão `127.0.0.1:9000`) para DAWs, Max/MSP, TouchOSC e Reaper.

## 2. Mapa de Endereços OSC UDP (`/sayr/*`)
| Endereço OSC | Argumentos | Origem na Dream Suite |
| :--- | :--- | :--- |
| `/sayr/link/state` | `[bpm: float, playing: 0\|1]` | Clock Mestre `AudioWorklet` |
| `/sayr/macro/xy` | `[x: 0..1, y: 0..1]` | XY Macro-Grid & Gravador de Gestos |
| `/sayr/binaural/pos` | `[azDeg, elevDeg, dist]` | Radar Espacial Binaural 3D HRTF |
| `/sayr/mtsesp/table` | `[scaleName, degrees]` | Motor Microtonal Scala `.scl/.kbm` |
| `/sayr/setlist/cue` | `[cueId, bpm]` | Modo Palco (Setlist) |

## 3. Alinhamento AUv3 / C++20 (`SayrDSPKernel`)
- **Instrumento AUv3 (`aumu/sdrm/Sayr`):** encapsula **Kinetix** (física 24-TET + campos de força) e **Optic** (128 parciais aditivos + Vida Orgânica) recebendo tabela microtonal **MTS-ESP** e clock **Ableton Link**.
- **Efeito AUv3 (`aufx/sdrf/Sayr`):** encapsula **Tape** (órbitas magnéticas + crosstalk + cânone) encadeado em **Body** (ressonador modal 12 modos + Dual-Convolver + Arco/Freeze), com entrada estéreo direta da track da DAW.
- **Pacotes de Intercâmbio:** `.sayrpack/v3`, `.sayrsession.json`, `.sfz` + `.sayrinst.json` (WAV 24-bit) e `.scl`/`.kbm`.
