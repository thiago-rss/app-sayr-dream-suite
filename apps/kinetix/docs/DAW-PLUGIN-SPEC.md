# Sayr Kinetix — Especificação de Porting para Plugin DAW (JUCE 8 / C++20)

## 1. Identidade do Plugin
- **Categoria**: MIDI / MPE Effect + Synth Interno Opcional (`IS_MIDI_EFFECT TRUE` para Logic/Reaper/Ableton + versão Instrumento)
- **Formatos Alvo**: VST3, Audio Unit (AU MIDI FX + AU Instrument), AUv3, Standalone
- **Motor Físico**: Integrador Semi-Implicit Euler / Velocity Verlet com passo fixo `dt = 1/120 s` rodando sincronizado ao bloco de áudio/host (`processBlock`) emitindo `juce::MidiBuffer` com timestamp sample-accurate (MPE Lower Zone, canais 2–15, Pitch Bend 14-bit para 24-TET, CC74 Slide e Channel Pressure).

## 2. Mapeamento APVTS (`AudioProcessorValueTreeState`)
| ID Parâmetro | Tipo | Faixa | Padrão | Origem Web (`v0.9.0-rc1`) |
| :--- | :--- | :--- | :--- | :--- |
| `scene` | Choice | Pendulum / Orbit / Particles | Pendulum | `sel-scene` |
| `scale` | Choice | Pent / Chrom / Dorian / Neutral24 / Modal24 / Aug2_24 / Dim4_24 | Pent | `sel-scale` |
| `root_note` | Int (MIDI) | 24 – 72 | 48 (C3) | `sel-root` |
| `gravity` | Float | 0.2 – 2.5 | 1.0 | `rng-grav` |
| `damping` | Float (%) | 0 – 100 | 8 | `rng-damp` |
| `slew` | Float | 0.05 – 0.95 | 0.25 | `rng-slew` |
| `midi_rate_hz` | Int (Hz) | 30 – 100 | 60 | `rng-rate` |
| `auto_pulse_bpm` | Float | 15 – 140 (ou Sync Host) | 25 | `rng-pulse-bpm` |
| `synth_release` | Float (s) | 0.08 – 2.5 | 0.45 | `rng-release` |

## 3. Vantagens Nativas na DAW
- **Sample-accurate MPE**: sem jitter de `requestAnimationFrame` ou throttling de porta Web MIDI.
- **Host Transport Sync**: Auto-Pulso travável em divisões rítmicas do BPM do host (`1/4`, `1/8`, `7/8`, etc.).
- **Paridade de Presets**: leitura/escrita direta de `.sayrpack/v3` (zonas, matriz de modulação e escala 24-TET).
