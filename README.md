# Sayr Dream Suite

Estação modular unificada de síntese e escultura sonora do **Sayr Audio Labs** (`v2.1.0`), integrando em uma única interface PWA offline-first os quatro instrumentos experimentais:

1. **Sayr Tape** — Órbitas magnéticas, crosstalk entre cabeças, cânone de cabeça dupla, oxidação alquímica e *splice* de rolo.
2. **Sayr Kinetix** — Física sonora microtonal 24-TET com colisões elásticas cruzadas (Pêndulos ↔ Órbitas ↔ Partículas), campos de força (*Atrator*, *Repulsor*, *Vórtice*) e gravação `.MID`.
3. **Sayr Body** — Relicário modal 3D com Dual-Convolver, excitador contínuo por fricção (*Arco*), *Freeze* espectral e LFO de quimera modal.
4. **Sayr Optic** — Prancheta prismática de 128 parciais aditivos com *Vida Orgânica*, transformações generativas de traço (*Eco*, *Retrógrado*, *Harm 24*) e extrator **Imagem → Partitura Espectral**.

## Recursos da Suite & 4ª Frente

- **Layouts de Estúdio persistentes**: alterne entre **1×1 Foco** (`1`–`4`), **2×1 Duplo** e **2×2 Matriz Completa** sem interromper o áudio.
- **Entrada ao Vivo (`🎙 Live In`)**: capte Oud, voz ou interface diretamente em cada motor (gravar no rolo do *Tape*, excitar a física do *Kinetix*, atravessar a relíquia do *Body* ou congelar o espectro em traços editáveis no *Optic*).
- **Binaural 3D HRTF (`🎧 3D HRTF`)**: estágio real `PannerNode` HRTF com radar espacial 360°, elevação e auto-órbita global.
- **Exportação DAW (`📦 SFZ/Stems`)**: exporta WAV 24-bit + definição `.sfz` + `.sayrinst.json` (e stems separados por camada no *Optic*).
- **Clock Mestre, XY Macro-Grid e Modo Palco**: BPM sincronizado com *Tap Tempo*, pad XY com gravador/looper de gestos e Setlist de cenas multi-app (`Shift + ←/→`).

## Execução Local & Manutenção

```bash
# Servir a Suite localmente (porta 4170)
npm run serve

# Rodar testes unitários e gate de integridade/segurança
npm run verify

# Sincronizar alterações dos 4 repositórios irmãos (app-sayr-*) para ./apps/
npm run sync-apps
```
