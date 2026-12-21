# Sayr Tape (MVP Standalone)

Laboratório offline-first de fitas assíncronas e micro-loops (4 rolos independentes em `AudioWorklet`), 100% autocontido e sem dependências externas.

## Recursos do MVP
- 4 buffers circulares independentes (até 30 s por rolo) com presets de razões primas (`3.1s · 5.3s · 7.1s · 11.3s`).
- Varispeed contínuo (`-2x` a `+2x`) via interpolação cúbica de Hermite (4 pontos), com trava opcional em razões musicais.
- LFO lento de wow/flutter, filtro passa-baixas de desgaste no loop de realimentação e saturação `tanh`.
- Entrada de microfone (`echoCancellation: false`, `autoGainControl: false`, `noiseSuppression: false`), Sound-on-Sound / Overdub e drag-and-drop de `.wav`/`.mp3`.
- Exportação de bounce estéreo `.wav` 24-bit PCM e persistência de presets via `#s=...`.

## Execução e Validação Local
```bash
npm run verify
python3 -m http.server 8101
```
Abra `http://localhost:8101` no navegador.
