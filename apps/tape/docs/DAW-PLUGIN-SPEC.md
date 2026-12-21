# Sayr Tape — Especificação de Porting para Plugin DAW (JUCE 8 / C++20)

## 1. Identidade do Plugin
- **Categoria**: Audio FX (Stereo In → Stereo Out, suporte a Sidechain opcional)
- **Formatos Alvo**: VST3, Audio Unit (AU macOS), AUv3 (iOS/iPadOS), Standalone
- **Motor DSP**: 4 buffers circulares pré-alocados em `prepareToPlay()` (até 30 s por rolo em `float`, ~23 MB @ 48 kHz), leitura fracionária via interpolação cúbica de Hermite 4 pontos, histerese/saturação `tanh`, cascata `R→R`, filtro master Tone LPF e modo Freeze.
- **Latência reportada**: `0 samples` (`setLatencySamples(0)`).

## 2. Mapeamento APVTS (`AudioProcessorValueTreeState`)
| ID Parâmetro | Tipo | Faixa | Padrão | Origem Web (`v0.9.0-rc1`) |
| :--- | :--- | :--- | :--- | :--- |
| `reel{1..4}_length` | Float (s) | 0.5 – 30.0 | 3.1, 5.3, 7.1, 11.3 | `rng-len` |
| `reel{1..4}_speed` | Float (x) | -2.0 – +2.0 | 1.0 | `rng-speed` |
| `reel{1..4}_feedback` | Float | 0.0 – 0.98 | 0.88 | `rng-fb` |
| `reel{1..4}_gain` | Float | 0.0 – 1.2 | 0.78 | `rng-gain` |
| `reel{1..4}_pan` | Float | -1.0 – +1.0 | -0.65..+0.65 | `rng-pan` |
| `reel{1..4}_drift` | Float | 0.0 – 2.0 | 1.0 | `rng-drift` |
| `reel{1..4}_mute` / `solo` | Bool | false / true | false | `btn-mute` / `btn-solo` |
| `global_saturation` | Float | 0.5 – 3.5 | 1.35 | `rng-sat` |
| `global_wear` | Float | 0.0 – 0.9 | 0.28 | `rng-wear` |
| `global_cascade` | Float | 0.0 – 0.65 | 0.0 | `rng-cascade` |
| `global_tone_hz` | Float (Hz) | 800 – 16000 | 14000 | `rng-tone` |
| `global_overdub` / `freeze` | Bool | false / true | false | `btn-overdub` / `btn-freeze` |

## 3. Disciplina Real-Time & Presets
- **Zero alocação na audio thread**: buffers de 30 s alocados em `prepareToPlay`; comandos discretos (`clearReel`, `syncHeads`, carga de arquivo WAV) enviados via `juce::AbstractFifo` lock-free.
- **Sincronização com DAW**: opção futura de travar durações em múltiplos primos do BPM do host (`AudioPlayHead::getPosition()`).
- **Paridade de Presets**: leitura/escrita direta do mesmo schema JSON `.sayrpack/v3` usado no app Web.
