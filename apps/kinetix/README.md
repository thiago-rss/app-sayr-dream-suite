# Sayr Kinetix (MVP Standalone)

Superfície cinética e matriz de modulação MIDI/MPE offline-first, 100% autocontida e sem dependências externas.

## Recursos do MVP
- Integrador físico determinístico (`dt = 1/120`, Semi-Implicit Euler) com 3 cenas: Pêndulo Duplo, Órbita Gravitacional (3 corpos) e Câmara de Partículas com Colisão.
- Canvas 60 FPS interativo (arraste de massas e zonas de disparo) responsivo em 390px e desktop.
- Barramento Web MIDI / MPE (Lower Zone, canais 2–15, Pitch Bend 14-bit, CC 74 Slide, Channel Pressure, throttling 30–100 Hz) com fallback automático para sintetizador interno em `AudioWorklet`.
- Matriz visual de modulação com suavização (slew), quantização de escala e salvar/carregar patches `.sayrpack`/`.json`.

## Execução e Validação Local
```bash
npm run verify
python3 -m http.server 8102
```
Abra `http://localhost:8102` no navegador.
