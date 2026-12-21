import {
  DEFAULT_SETLIST,
  GestureLoopRecorder,
  MasterClock,
  SetlistManager,
  radarPointToSpatial
} from './core/suite-engine.js';

const SUITE_SLUG = 'sayr-dream-suite';
const syncChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('sayr-sync-v1') : null;

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('[SW] Registro da Suite falhou:', err);
    });
  });
}

const elStatus = document.getElementById('suite-status');
const elStage = document.getElementById('suite-stage');
const tabButtons = Array.from(document.querySelectorAll('.suite-tab'));
const layoutButtons = Array.from(document.querySelectorAll('.suite-layout-group .suite-pill'));
const panes = Array.from(document.querySelectorAll('.suite-pane'));
const focusBtns = Array.from(document.querySelectorAll('.pane-focus-btn'));
const drawerToggles = Array.from(document.querySelectorAll('[data-drawer]'));
const drawers = Array.from(document.querySelectorAll('.suite-drawer'));
const closeDrawerBtns = Array.from(document.querySelectorAll('[data-close-drawer]'));

const btnClockToggle = document.getElementById('btn-clock-toggle');
const elClockLed = document.getElementById('clock-led');
const rngClockBpm = document.getElementById('rng-clock-bpm');
const valClockBpm = document.getElementById('val-clock-bpm');
const btnClockTap = document.getElementById('btn-clock-tap');

const xyCanvas = document.getElementById('xy-pad-canvas');
const valMacroX = document.getElementById('val-macro-x');
const valMacroY = document.getElementById('val-macro-y');
const btnXyRec = document.getElementById('btn-xy-rec');
const btnXyClear = document.getElementById('btn-xy-clear');

const radarCanvas = document.getElementById('radar-3d-canvas');
const rng3dElev = document.getElementById('rng-3d-elev');
const val3dElev = document.getElementById('val-3d-elev');
const rng3dOrbit = document.getElementById('rng-3d-orbit');
const val3dOrbit = document.getElementById('val-3d-orbit');
const btn3dGlobal = document.getElementById('btn-3d-global');

const elSetlist = document.getElementById('setlist-list');
const btnStagePrev = document.getElementById('btn-stage-prev');
const btnStageNext = document.getElementById('btn-stage-next');
const btnStageSave = document.getElementById('btn-stage-save');

const state = {
  primaryApp: 'tape',
  secondaryApp: 'kinetix',
  layout: 'single',
  macroX: 0.5,
  macroY: 0.5,
  binaural: {
    enabled: false,
    azimuthDeg: 0,
    elevationDeg: 12,
    distance: 1.8,
    autoOrbitHz: 0.14
  }
};

function setStatus(text) {
  if (elStatus) elStatus.textContent = text;
}

// ── Layout & App Tabs (persistent iframes: audio never stops!) ──
function applyLayout() {
  elStage.classList.remove('layout-single', 'layout-split', 'layout-quad');
  elStage.classList.add(`layout-${state.layout}`);
  for (const b of layoutButtons) {
    b.classList.toggle('is-active', b.dataset.layout === state.layout);
  }
  for (const p of panes) {
    p.classList.toggle('is-primary', p.dataset.pane === state.primaryApp);
    p.classList.toggle('is-secondary', p.dataset.pane === state.secondaryApp);
  }
  for (const t of tabButtons) {
    t.classList.toggle('is-active', t.dataset.app === state.primaryApp);
  }
}

for (const btn of tabButtons) {
  btn.addEventListener('click', () => {
    const app = btn.dataset.app;
    if (state.layout === 'split' && app !== state.primaryApp) {
      state.secondaryApp = state.primaryApp;
    }
    state.primaryApp = app;
    applyLayout();
    setStatus(`Foco: Sayr ${app.charAt(0).toUpperCase() + app.slice(1)}`);
  });
}

for (const btn of layoutButtons) {
  btn.addEventListener('click', () => {
    state.layout = btn.dataset.layout;
    applyLayout();
    setStatus(`Layout: ${btn.textContent}`);
  });
}

for (const btn of focusBtns) {
  btn.addEventListener('click', () => {
    state.primaryApp = btn.dataset.focusPane;
    state.layout = 'single';
    applyLayout();
  });
}

// ── Drawers ──
function toggleDrawer(id) {
  for (const d of drawers) {
    const open = d.id === id && d.hidden;
    d.hidden = !open;
  }
  for (const b of drawerToggles) {
    const target = document.getElementById(b.dataset.drawer);
    b.classList.toggle('is-active', Boolean(target && !target.hidden));
  }
}

for (const btn of drawerToggles) {
  btn.addEventListener('click', () => toggleDrawer(btn.dataset.drawer));
}

for (const btn of closeDrawerBtns) {
  btn.addEventListener('click', () => {
    for (const d of drawers) d.hidden = true;
    for (const b of drawerToggles) b.classList.remove('is-active');
  });
}

// ── Master Clock ──
const clock = new MasterClock(100, (tick) => {
  syncChannel?.postMessage({ source: SUITE_SLUG, type: 'clock', ...tick });
  if (tick.playing && elClockLed) {
    elClockLed.classList.add('is-beat');
    setTimeout(() => elClockLed.classList.remove('is-beat'), 110);
  }
});

btnClockToggle?.addEventListener('click', () => {
  const playing = clock.toggle();
  btnClockToggle.textContent = playing ? '■ Parar' : '▶ Clock';
  btnClockToggle.classList.toggle('is-active', playing);
  setStatus(playing ? `Clock Mestre ${clock.bpm} BPM` : 'Clock Mestre pausado');
});

rngClockBpm?.addEventListener('input', () => {
  const bpm = clock.setBpm(Number(rngClockBpm.value));
  valClockBpm.textContent = `${bpm} BPM`;
});

btnClockTap?.addEventListener('click', () => {
  const bpm = clock.tap();
  rngClockBpm.value = String(bpm);
  valClockBpm.textContent = `${bpm} BPM`;
  setStatus(`Tap Tempo: ${bpm} BPM`);
});

// ── XY Macro-Grid + Gesture Loop Recorder ──
const gestureRecorder = new GestureLoopRecorder();
const xyCtx = xyCanvas?.getContext('2d');
let xyDragging = false;

function broadcastMacro(x, y) {
  state.macroX = Math.max(0, Math.min(1, x));
  state.macroY = Math.max(0, Math.min(1, y));
  if (valMacroX) valMacroX.textContent = `X: ${Math.round(state.macroX * 100)}%`;
  if (valMacroY) valMacroY.textContent = `Y: ${Math.round(state.macroY * 100)}%`;
  syncChannel?.postMessage({
    source: SUITE_SLUG,
    type: 'macro',
    x: state.macroX,
    y: state.macroY
  });
}

function drawXyPad() {
  if (!xyCtx || !xyCanvas) return;
  const w = xyCanvas.width;
  const h = xyCanvas.height;
  xyCtx.clearRect(0, 0, w, h);

  xyCtx.strokeStyle = 'rgba(245, 194, 107, 0.14)';
  xyCtx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    xyCtx.beginPath();
    xyCtx.moveTo((w * i) / 4, 0);
    xyCtx.lineTo((w * i) / 4, h);
    xyCtx.stroke();
    xyCtx.beginPath();
    xyCtx.moveTo(0, (h * i) / 4);
    xyCtx.lineTo(w, (h * i) / 4);
    xyCtx.stroke();
  }

  if (gestureRecorder.points.length > 1) {
    xyCtx.strokeStyle = gestureRecorder.recording ? '#ff5d73' : 'rgba(59, 228, 208, 0.65)';
    xyCtx.lineWidth = 2;
    xyCtx.beginPath();
    gestureRecorder.points.forEach((pt, idx) => {
      const px = pt.x * w;
      const py = (1 - pt.y) * h;
      if (idx === 0) xyCtx.moveTo(px, py);
      else xyCtx.lineTo(px, py);
    });
    xyCtx.stroke();
  }

  const cx = state.macroX * w;
  const cy = (1 - state.macroY) * h;
  const grad = xyCtx.createRadialGradient(cx, cy, 2, cx, cy, 24);
  grad.addColorStop(0, 'rgba(245, 194, 107, 0.95)');
  grad.addColorStop(1, 'rgba(245, 194, 107, 0)');
  xyCtx.fillStyle = grad;
  xyCtx.beginPath();
  xyCtx.arc(cx, cy, 24, 0, Math.PI * 2);
  xyCtx.fill();

  xyCtx.fillStyle = '#fff6e0';
  xyCtx.beginPath();
  xyCtx.arc(cx, cy, 5, 0, Math.PI * 2);
  xyCtx.fill();
}

function handleXyPointer(ev) {
  const rect = xyCanvas.getBoundingClientRect();
  const x = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
  const y = Math.max(0, Math.min(1, 1 - (ev.clientY - rect.top) / rect.height));
  broadcastMacro(x, y);
  if (gestureRecorder.recording) gestureRecorder.recordPoint(x, y);
}

xyCanvas?.addEventListener('pointerdown', (ev) => {
  xyDragging = true;
  xyCanvas.setPointerCapture(ev.pointerId);
  handleXyPointer(ev);
});
xyCanvas?.addEventListener('pointermove', (ev) => {
  if (xyDragging) handleXyPointer(ev);
});
xyCanvas?.addEventListener('pointerup', () => { xyDragging = false; });

btnXyRec?.addEventListener('click', () => {
  if (!gestureRecorder.recording) {
    gestureRecorder.startRecording();
    btnXyRec.textContent = '■ Loopar Gesto';
    btnXyRec.classList.add('is-recording');
    setStatus('Gravando gesto XY… arraste no pad');
  } else {
    const ok = gestureRecorder.stopRecording();
    btnXyRec.textContent = '● Gravar Gesto';
    btnXyRec.classList.remove('is-recording');
    setStatus(ok ? 'Gesto XY em loop automático' : 'Gesto curto demais');
  }
});

btnXyClear?.addEventListener('click', () => {
  gestureRecorder.clear();
  btnXyRec.textContent = '● Gravar Gesto';
  btnXyRec.classList.remove('is-recording');
  setStatus('Loop de gesto XY limpo');
});

// ── Binaural 3D HRTF Radar ──
const radarCtx = radarCanvas?.getContext('2d');
let radarDragging = false;

function broadcastBinaural() {
  syncChannel?.postMessage({
    source: SUITE_SLUG,
    type: 'binaural',
    ...state.binaural
  });
}

function drawRadar() {
  if (!radarCtx || !radarCanvas) return;
  const w = radarCanvas.width;
  const h = radarCanvas.height;
  const cx = w / 2;
  const cy = h / 2;
  const maxR = Math.min(cx, cy) - 14;
  radarCtx.clearRect(0, 0, w, h);

  radarCtx.strokeStyle = 'rgba(59, 228, 208, 0.18)';
  radarCtx.lineWidth = 1;
  for (let i = 1; i <= 3; i++) {
    radarCtx.beginPath();
    radarCtx.arc(cx, cy, (maxR * i) / 3, 0, Math.PI * 2);
    radarCtx.stroke();
  }

  // Listener head icon at center
  radarCtx.fillStyle = 'rgba(245, 194, 107, 0.35)';
  radarCtx.beginPath();
  radarCtx.arc(cx, cy, 9, 0, Math.PI * 2);
  radarCtx.fill();

  const rad = (state.binaural.azimuthDeg * Math.PI) / 180;
  const normR = Math.max(0.12, Math.min(1, (state.binaural.distance - 0.6) / 4.4));
  const sx = cx + Math.sin(rad) * normR * maxR;
  const sy = cy - Math.cos(rad) * normR * maxR;

  radarCtx.strokeStyle = 'rgba(245, 194, 107, 0.45)';
  radarCtx.beginPath();
  radarCtx.moveTo(cx, cy);
  radarCtx.lineTo(sx, sy);
  radarCtx.stroke();

  radarCtx.fillStyle = state.binaural.enabled ? '#3be4d0' : '#f5c26b';
  radarCtx.beginPath();
  radarCtx.arc(sx, sy, 7, 0, Math.PI * 2);
  radarCtx.fill();
}

function handleRadarPointer(ev) {
  const rect = radarCanvas.getBoundingClientRect();
  const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
  const ny = ((ev.clientY - rect.top) / rect.height) * 2 - 1;
  const { azimuthDeg, distance } = radarPointToSpatial(nx, ny);
  state.binaural.azimuthDeg = azimuthDeg;
  state.binaural.distance = distance;
  broadcastBinaural();
}

radarCanvas?.addEventListener('pointerdown', (ev) => {
  radarDragging = true;
  radarCanvas.setPointerCapture(ev.pointerId);
  handleRadarPointer(ev);
});
radarCanvas?.addEventListener('pointermove', (ev) => {
  if (radarDragging) handleRadarPointer(ev);
});
radarCanvas?.addEventListener('pointerup', () => { radarDragging = false; });

rng3dElev?.addEventListener('input', () => {
  state.binaural.elevationDeg = Number(rng3dElev.value);
  val3dElev.textContent = `${state.binaural.elevationDeg}°`;
  broadcastBinaural();
});

rng3dOrbit?.addEventListener('input', () => {
  state.binaural.autoOrbitHz = Number(rng3dOrbit.value);
  val3dOrbit.textContent = `${state.binaural.autoOrbitHz.toFixed(2)} Hz`;
  broadcastBinaural();
});

btn3dGlobal?.addEventListener('click', () => {
  state.binaural.enabled = !state.binaural.enabled;
  btn3dGlobal.classList.toggle('is-active', state.binaural.enabled);
  btn3dGlobal.textContent = state.binaural.enabled ? '🎧 3D Global ATIVO' : '🎧 Ativar 3D Global';
  broadcastBinaural();
  setStatus(state.binaural.enabled ? 'Binaural 3D HRTF global ativo' : 'Binaural 3D global desativado');
});

// ── Modo Palco (Setlist Manager — zero innerHTML) ──
const setlist = new SetlistManager(DEFAULT_SETLIST);

function fireCue(cue) {
  if (!cue) return;
  clock.setBpm(cue.bpm);
  rngClockBpm.value = String(cue.bpm);
  valClockBpm.textContent = `${cue.bpm} BPM`;
  broadcastMacro(cue.macroX, cue.macroY);
  if (cue.binaural) {
    Object.assign(state.binaural, cue.binaural);
    rng3dElev.value = String(state.binaural.elevationDeg);
    val3dElev.textContent = `${state.binaural.elevationDeg}°`;
    rng3dOrbit.value = String(state.binaural.autoOrbitHz);
    val3dOrbit.textContent = `${state.binaural.autoOrbitHz.toFixed(2)} Hz`;
    btn3dGlobal.classList.toggle('is-active', state.binaural.enabled);
    btn3dGlobal.textContent = state.binaural.enabled ? '🎧 3D Global ATIVO' : '🎧 Ativar 3D Global';
    broadcastBinaural();
  }
  syncChannel?.postMessage({
    source: SUITE_SLUG,
    type: 'setlist-recall',
    cueId: cue.id,
    targets: cue.targets
  });
  renderSetlist();
  setStatus(`Palco: ${cue.name} (${cue.bpm} BPM)`);
}

function renderSetlist() {
  if (!elSetlist) return;
  elSetlist.replaceChildren();
  setlist.cues.forEach((cue, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'setlist-item' + (idx === setlist.activeIndex ? ' is-active' : '');
    const title = document.createElement('span');
    title.textContent = cue.name;
    const meta = document.createElement('span');
    meta.className = 'setlist-meta';
    meta.textContent = `${cue.bpm} BPM`;
    btn.append(title, meta);
    btn.addEventListener('click', () => fireCue(setlist.select(idx)));
    elSetlist.appendChild(btn);
  });
}

btnStagePrev?.addEventListener('click', () => fireCue(setlist.step(-1)));
btnStageNext?.addEventListener('click', () => fireCue(setlist.step(1)));
btnStageSave?.addEventListener('click', () => {
  const cue = setlist.addCue({
    name: `${setlist.cues.length + 1}. Cena Custom (${clock.bpm} BPM)`,
    bpm: clock.bpm,
    macroX: state.macroX,
    macroY: state.macroY,
    binaural: { ...state.binaural },
    targets: {}
  });
  renderSetlist();
  setStatus(`Cena salva: ${cue.name}`);
});

window.addEventListener('keydown', (ev) => {
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
  if (ev.key === '1') tabButtons[0]?.click();
  else if (ev.key === '2') tabButtons[1]?.click();
  else if (ev.key === '3') tabButtons[2]?.click();
  else if (ev.key === '4') tabButtons[3]?.click();
  else if (ev.key === 'ArrowRight' && ev.shiftKey) fireCue(setlist.step(1));
  else if (ev.key === 'ArrowLeft' && ev.shiftKey) fireCue(setlist.step(-1));
});

function animLoop(now) {
  if (gestureRecorder.looping) {
    const pt = gestureRecorder.sampleAt(now);
    if (pt) broadcastMacro(pt.x, pt.y);
  }
  drawXyPad();
  drawRadar();
  requestAnimationFrame(animLoop);
}

applyLayout();
renderSetlist();
requestAnimationFrame(animLoop);
console.info(`[${SUITE_SLUG}] v2.1.0 pronta (4 motores integrados + Onda 4).`);
