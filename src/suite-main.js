import {
  DEFAULT_SETLIST,
  GestureLoopRecorder,
  SetlistManager,
  radarPointToSpatial
} from './core/suite-engine.js';
import { WorkletClockBridge } from './core/worklet-clock-bridge.js';
import {
  SCALA_PRESETS,
  buildFrequencyTable,
  exportScalaScl,
  parseScalaKbm,
  parseScalaScl
} from './core/scala-tuning-engine.js';
import { BleMidiBridge } from './core/ble-midi-bridge.js';
import { SuiteSessionRecorder } from './core/suite-session-recorder.js';
import { NativeDawBridge } from './core/native-daw-bridge.js';
import { DREAM_THEMES, getLangPack } from './core/dream-i18n.js';
import {
  DreamPackVault,
  buildSuiteSayrPack,
  parseSuiteSayrPack
} from './core/dream-pack-vault.js';
import { ONBOARDING_PROFILES, mountCommandPalette } from './core/command-palette.js';
import { DreamWasmBridge } from './core/dream-wasm-bridge.js';

const SUITE_SLUG = 'sayr-dream-suite';
const syncChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('sayr-sync-v1') : null;

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('[SW] Registro da Sayr Dream Suite falhou:', err);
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

const selTheme = document.getElementById('sel-suite-theme');
const selLang = document.getElementById('sel-suite-lang');
const btnDrawerXy = document.getElementById('btn-drawer-xy');
const btnDrawer3d = document.getElementById('btn-drawer-3d');
const btnDrawerStage = document.getElementById('btn-drawer-stage');
const btnDrawerVault = document.getElementById('btn-drawer-vault');
const btnDrawerDiag = document.getElementById('btn-drawer-diag');
const btnDrawerPatch = document.getElementById('btn-drawer-patch');
const hintXy = document.getElementById('hint-xy');
const hint3d = document.getElementById('hint-3d');
const hintStage = document.getElementById('hint-stage');
const hintVault = document.getElementById('hint-vault');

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

const elVaultList = document.getElementById('vault-list');
const btnVaultSave = document.getElementById('btn-vault-save');
const btnVaultExport = document.getElementById('btn-vault-export');
const inpVaultImport = document.getElementById('inp-vault-import');

const elDiagCaps = document.getElementById('diag-capabilities');
const btnDiagMidi = document.getElementById('btn-diag-midi');
const elDiagMidiList = document.getElementById('diag-midi-list');
const elDiagSyncLog = document.getElementById('diag-sync-log');

const state = {
  primaryApp: 'tape',
  secondaryApp: 'kinetix',
  layout: 'single',
  theme: 'damascus_oud',
  lang: 'pt',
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

// ── 16 Temas Atelier + 6 Idiomas (PT/EN/ES/FR/AR-RTL/TR) ──
function initThemeAndLang() {
  if (selTheme) {
    selTheme.replaceChildren();
    for (const t of DREAM_THEMES) {
      const opt = document.createElement('option');
      opt.value = t.id;
      opt.textContent = t.label;
      selTheme.appendChild(opt);
    }
    try {
      const savedTheme = localStorage.getItem('sayr-dream-suite:theme');
      if (savedTheme && DREAM_THEMES.some((t) => t.id === savedTheme)) state.theme = savedTheme;
    } catch { /* ignore */ }
    selTheme.value = state.theme;
    applyTheme(state.theme, false);
    selTheme.addEventListener('change', () => applyTheme(selTheme.value, true));
  }

  if (selLang) {
    try {
      const savedLang = localStorage.getItem('sayr-dream-suite:lang');
      if (savedLang) state.lang = savedLang;
    } catch { /* ignore */ }
    selLang.value = state.lang;
    applyLang(state.lang);
    selLang.addEventListener('change', () => applyLang(selLang.value));
  }
}

function applyTheme(themeId, broadcast = true) {
  state.theme = themeId;
  document.documentElement.dataset.theme = themeId;
  try { localStorage.setItem('sayr-dream-suite:theme', themeId); } catch { /* ignore */ }
  if (broadcast) {
    syncChannel?.postMessage({ source: SUITE_SLUG, type: 'theme-sync', theme: themeId });
    setStatus(`Tema: ${themeId}`);
  }
}

function applyLang(langCode) {
  state.lang = langCode;
  const pack = getLangPack(langCode);
  document.documentElement.lang = langCode === 'pt' ? 'pt-BR' : langCode;
  document.documentElement.dir = pack.dir;
  try { localStorage.setItem('sayr-dream-suite:lang', langCode); } catch { /* ignore */ }
  if (elStatus) elStatus.textContent = pack.statusReady;
  if (btnClockToggle) btnClockToggle.textContent = clock.playing ? pack.clockStop : pack.clockPlay;
  if (btnClockTap) btnClockTap.textContent = pack.tap;
  if (btnDrawerXy) btnDrawerXy.textContent = pack.xyMacro;
  if (btnDrawer3d) btnDrawer3d.textContent = pack.radar3d;
  if (btnDrawerStage) btnDrawerStage.textContent = pack.stage;
  if (btnDrawerVault) btnDrawerVault.textContent = pack.vault;
  if (btnDrawerDiag) btnDrawerDiag.textContent = pack.diag;
  if (btnDrawerPatch) btnDrawerPatch.textContent = pack.patchbay;
  if (hintXy) hintXy.textContent = pack.xyHint;
  if (hint3d) hint3d.textContent = pack.radarHint;
  if (hintStage) hintStage.textContent = pack.stageHint;
  if (hintVault) hintVault.textContent = pack.vaultHint;
}

// ── Layout & App Tabs ──
function applyLayout() {
  elStage.classList.remove('layout-single', 'layout-split', 'layout-quad');
  elStage.classList.add(`layout-${state.layout}`);
  for (const b of layoutButtons) b.classList.toggle('is-active', b.dataset.layout === state.layout);
  for (const p of panes) {
    p.classList.toggle('is-primary', p.dataset.pane === state.primaryApp);
    p.classList.toggle('is-secondary', p.dataset.pane === state.secondaryApp);
  }
  for (const t of tabButtons) t.classList.toggle('is-active', t.dataset.app === state.primaryApp);
}

for (const btn of tabButtons) {
  btn.addEventListener('click', () => {
    const app = btn.dataset.app;
    if (state.layout === 'split' && app !== state.primaryApp) state.secondaryApp = state.primaryApp;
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

for (const btn of drawerToggles) btn.addEventListener('click', () => toggleDrawer(btn.dataset.drawer));
for (const btn of closeDrawerBtns) {
  btn.addEventListener('click', () => {
    for (const d of drawers) d.hidden = true;
    for (const b of drawerToggles) b.classList.remove('is-active');
  });
}

// ── Master Clock (AudioWorklet zero-jitter com fallback automático) ──
const sessionRecorder = new SuiteSessionRecorder();
const nativeBridge = new NativeDawBridge();
const wasmBridge = new DreamWasmBridge();
const clock = new WorkletClockBridge(100, (tick) => {
  syncChannel?.postMessage({ source: SUITE_SLUG, type: 'clock', ...tick });
  if (tick.playing && tick.isQuarter && elClockLed) {
    elClockLed.classList.add('is-beat');
    setTimeout(() => elClockLed.classList.remove('is-beat'), 110);
  }
});

btnClockToggle?.addEventListener('click', async () => {
  const playing = await clock.toggle();
  const pack = getLangPack(state.lang);
  btnClockToggle.textContent = playing ? pack.clockStop : pack.clockPlay;
  btnClockToggle.classList.toggle('is-active', playing);
  setStatus(playing ? `Clock ${clock.mode === 'worklet' ? 'AudioWorklet' : 'Mestre'} ${clock.bpm} BPM` : 'Clock Mestre pausado');
});

rngClockBpm?.addEventListener('input', () => {
  const bpm = clock.setBpm(Number(rngClockBpm.value));
  valClockBpm.textContent = `${bpm} BPM`;
  sessionRecorder.recordEvent('clock', { bpm });
});

btnClockTap?.addEventListener('click', () => {
  const bpm = clock.tap();
  rngClockBpm.value = String(bpm);
  valClockBpm.textContent = `${bpm} BPM`;
  sessionRecorder.recordEvent('clock', { bpm });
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
  syncChannel?.postMessage({ source: SUITE_SLUG, type: 'macro', x: state.macroX, y: state.macroY });
  sessionRecorder.recordEvent('macro', { x: state.macroX, y: state.macroY });
  if (nativeBridge.host.osc || nativeBridge.host.auv3) nativeBridge.sendOsc('/sayr/macro/xy', [state.macroX, state.macroY]);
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
xyCanvas?.addEventListener('pointermove', (ev) => { if (xyDragging) handleXyPointer(ev); });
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
  syncChannel?.postMessage({ source: SUITE_SLUG, type: 'binaural', ...state.binaural });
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
radarCanvas?.addEventListener('pointermove', (ev) => { if (radarDragging) handleRadarPointer(ev); });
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

// ── Modo Palco (Setlist Manager) ──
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
  syncChannel?.postMessage({ source: SUITE_SLUG, type: 'setlist-recall', cueId: cue.id, targets: cue.targets });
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

// ── Cofre .sayrpack/v3 ──
const vault = new DreamPackVault();

function captureCurrentPack() {
  return buildSuiteSayrPack({
    name: `Dream Session (${clock.bpm} BPM)`,
    bpm: clock.bpm,
    macroX: state.macroX,
    macroY: state.macroY,
    binaural: state.binaural,
    setlist: setlist.cues,
    theme: state.theme,
    lang: state.lang,
    scalaPreset: selScalaPreset?.value || '24-tet'
  });
}

function applySuitePack(pack) {
  if (pack.studio) {
    if (typeof pack.studio.bpm === 'number') {
      clock.setBpm(pack.studio.bpm);
      rngClockBpm.value = String(clock.bpm);
      valClockBpm.textContent = `${clock.bpm} BPM`;
    }
    if (typeof pack.studio.macroX === 'number' && typeof pack.studio.macroY === 'number') {
      broadcastMacro(pack.studio.macroX, pack.studio.macroY);
    }
    if (pack.studio.binaural) {
      Object.assign(state.binaural, pack.studio.binaural);
      broadcastBinaural();
    }
    if (pack.studio.theme && selTheme && DREAM_THEMES.some((t) => t.id === pack.studio.theme)) {
      selTheme.value = pack.studio.theme;
      applyTheme(pack.studio.theme, true);
    }
    if (pack.studio.lang && selLang) {
      selLang.value = pack.studio.lang;
      applyLang(pack.studio.lang);
    }
    if (pack.studio.scalaPreset && SCALA_PRESETS[pack.studio.scalaPreset]) {
      if (selScalaPreset) selScalaPreset.value = pack.studio.scalaPreset;
      applyScalaTuning(SCALA_PRESETS[pack.studio.scalaPreset]);
    }
  }
  if (Array.isArray(pack.setlist) && pack.setlist.length > 0) {
    setlist.cues = pack.setlist;
    setlist.activeIndex = 0;
    renderSetlist();
  }
  setStatus(`Pack carregado: ${pack.name || 'Dream Pack'}`);
}

function renderVault() {
  if (!elVaultList) return;
  elVaultList.replaceChildren();
  if (vault.items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'patch-card';
    empty.textContent = 'Nenhum pack salvo no cofre ainda.';
    elVaultList.appendChild(empty);
    return;
  }
  for (const item of vault.items) {
    const row = document.createElement('div');
    row.className = 'setlist-item';
    const loadBtn = document.createElement('button');
    loadBtn.type = 'button';
    loadBtn.className = 'pane-focus-btn';
    loadBtn.textContent = item.name;
    loadBtn.addEventListener('click', () => applySuitePack(item.pack));
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'pane-focus-btn';
    delBtn.textContent = '×';
    delBtn.addEventListener('click', () => { vault.removePack(item.id); renderVault(); });
    row.append(loadBtn, delBtn);
    elVaultList.appendChild(row);
  }
}

btnVaultSave?.addEventListener('click', () => {
  vault.addPack(captureCurrentPack());
  renderVault();
  setStatus('Sessão salva no Cofre .sayrpack');
});

btnVaultExport?.addEventListener('click', () => {
  const pack = captureCurrentPack();
  const blob = new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = 'sayr-dream-suite.sayrpack';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  setStatus('.sayrpack/v3 exportado');
});

inpVaultImport?.addEventListener('change', async () => {
  const file = inpVaultImport.files?.[0];
  if (!file) return;
  try {
    const pack = parseSuiteSayrPack(await file.text());
    vault.addPack(pack);
    applySuitePack(pack);
    renderVault();
  } catch (err) {
    setStatus(`Erro .sayrpack: ${err.message}`);
  } finally {
    inpVaultImport.value = '';
  }
});

// ── Hub Áudio / MIDI / Sync Diagnostics ──
function renderDiagnostics() {
  if (!elDiagCaps) return;
  elDiagCaps.replaceChildren();
  const caps = [
    ['AudioWorklet', typeof AudioWorkletNode !== 'undefined' ? 'Disponível' : 'Indisponível'],
    ['BroadcastChannel Sync', typeof BroadcastChannel !== 'undefined' ? 'sayr-sync-v1 ativo' : 'Indisponível'],
    ['Live In (getUserMedia)', navigator.mediaDevices?.getUserMedia ? 'Disponível' : 'Indisponível'],
    ['Web MIDI', typeof navigator.requestMIDIAccess === 'function' ? 'Disponível' : 'Indisponível'],
    ['Service Worker PWA', 'serviceWorker' in navigator ? 'sayr-dream-suite-v7' : 'Indisponível'],
    ['Motor DSP Híbrido', wasmBridge.status().wasmActive ? 'C++20 WASM ativo' : 'AudioWorklet JS (Fallback)'],
    ['Host Nativo / DAW', `${nativeBridge.host.runtime} (OSC: ${nativeBridge.host.osc ? 'ON' : 'Web Queue'})`],
    ['BLE MIDI (Web Bluetooth)', navigator.bluetooth ? 'Disponível' : 'Indisponível']
  ];
  for (const [k, v] of caps) {
    const card = document.createElement('div');
    card.className = 'patch-card';
    const strong = document.createElement('strong');
    strong.textContent = k;
    const span = document.createElement('span');
    span.textContent = v;
    card.append(strong, span);
    elDiagCaps.appendChild(card);
  }
}

btnDiagMidi?.addEventListener('click', async () => {
  if (!elDiagMidiList) return;
  elDiagMidiList.replaceChildren();
  if (!navigator.requestMIDIAccess) {
    const c = document.createElement('div');
    c.className = 'patch-card';
    c.textContent = 'Web MIDI não suportado neste navegador.';
    elDiagMidiList.appendChild(c);
    return;
  }
  try {
    const access = await navigator.requestMIDIAccess();
    const inputs = Array.from(access.inputs.values());
    const c = document.createElement('div');
    c.className = 'patch-card';
    c.textContent = inputs.length > 0
      ? `Dispositivos MIDI (${inputs.length}): ${inputs.map((i) => i.name).join(', ')}`
      : 'Nenhum controlador MIDI conectado no momento.';
    elDiagMidiList.appendChild(c);
  } catch {
    const c = document.createElement('div');
    c.className = 'patch-card';
    c.textContent = 'Permissão Web MIDI recusada.';
    elDiagMidiList.appendChild(c);
  }
});

if (syncChannel) {
  syncChannel.addEventListener('message', (ev) => {
    const m = ev.data;
    if (!m) return;
    if (m.type === 'open-palette') {
      cmdPalette?.open();
    }
    if (elDiagSyncLog) {
      const stamp = new Date().toLocaleTimeString();
      elDiagSyncLog.textContent = `[${stamp}] ${m.source || '?'} → ${m.type}`;
    }
  });
}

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

initThemeAndLang();
applyLayout();
renderSetlist();
renderVault();
renderDiagnostics();
requestAnimationFrame(animLoop);
// ── Fase 2: Scala (.scl/.kbm), BLE MIDI e Timeline Session Recorder ──
const selScalaPreset = document.getElementById('sel-scala-preset');
const inpScalaScl = document.getElementById('inp-scala-scl');
const inpScalaKbm = document.getElementById('inp-scala-kbm');
const btnScalaExport = document.getElementById('btn-scala-export');
const valScalaInfo = document.getElementById('val-scala-info');
const btnBleMidi = document.getElementById('btn-ble-midi');
const btnSessionRec = document.getElementById('btn-session-rec');
const btnSessionReplay = document.getElementById('btn-session-replay');
const btnSessionExport = document.getElementById('btn-session-export');

let activeScale = SCALA_PRESETS['24-tet'];
let activeKbm = null;

function applyScalaTuning(scale, kbm = activeKbm, { silent = false } = {}) {
  activeScale = scale;
  activeKbm = kbm;
  const tableHz = buildFrequencyTable(scale, kbm);
  const refHz = kbm?.referenceHz || 440;
  if (valScalaInfo) valScalaInfo.textContent = `${scale.name} (${scale.cents.length} graus) · A4=${refHz}Hz`;
  syncChannel?.postMessage({ source: SUITE_SLUG, type: 'tuning-sync', name: scale.name, refHz, tableHz });
  if (!silent) {
    sessionRecorder.recordEvent('tuning', { name: scale.name, refHz });
    setStatus(`Afinação: ${scale.name}`);
  }
  nativeBridge.pushMtsEspTable(scale.name, tableHz);
}

applyScalaTuning(activeScale, activeKbm, { silent: true });
for (const iframe of document.querySelectorAll('.suite-pane iframe')) {
  iframe.addEventListener('load', () => {
    applyScalaTuning(activeScale, activeKbm, { silent: true });
  });
}

if (selScalaPreset) {
  selScalaPreset.replaceChildren();
  for (const [id, sc] of Object.entries(SCALA_PRESETS)) {
    const opt = document.createElement('option');
    opt.value = id;
    opt.textContent = sc.name;
    selScalaPreset.appendChild(opt);
  }
  selScalaPreset.value = '24-tet';
  selScalaPreset.addEventListener('change', () => {
    const sc = SCALA_PRESETS[selScalaPreset.value];
    if (sc) applyScalaTuning(sc);
  });
}

inpScalaScl?.addEventListener('change', async () => {
  const f = inpScalaScl.files?.[0];
  if (!f) return;
  try {
    applyScalaTuning(parseScalaScl(await f.text()));
  } catch (err) {
    setStatus(`Erro .scl: ${err.message}`);
  } finally {
    inpScalaScl.value = '';
  }
});

inpScalaKbm?.addEventListener('change', async () => {
  const f = inpScalaKbm.files?.[0];
  if (!f) return;
  try {
    applyScalaTuning(activeScale, parseScalaKbm(await f.text()));
  } catch (err) {
    setStatus(`Erro .kbm: ${err.message}`);
  } finally {
    inpScalaKbm.value = '';
  }
});

btnScalaExport?.addEventListener('click', () => {
  const text = exportScalaScl(activeScale);
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = 'sayr-dream-scale.scl';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  setStatus('Arquivo .scl exportado');
});

const bleMidi = new BleMidiBridge(
  (events) => syncChannel?.postMessage({ source: SUITE_SLUG, type: 'ble-midi', events }),
  (msg) => setStatus(msg)
);

btnBleMidi?.addEventListener('click', async () => {
  if (!bleMidi.connected) {
    const ok = await bleMidi.connect();
    btnBleMidi.classList.toggle('is-active', ok);
    if (ok) btnBleMidi.textContent = '📶 BLE MIDI Conectado';
  } else {
    bleMidi.disconnect();
    btnBleMidi.classList.remove('is-active');
    btnBleMidi.textContent = '📶 Conectar BLE MIDI';
  }
});

btnSessionRec?.addEventListener('click', () => {
  if (!sessionRecorder.recording) {
    sessionRecorder.startRecording();
    btnSessionRec.textContent = '■ Parar Timeline';
    btnSessionRec.classList.add('is-recording');
    setStatus('Gravando timeline da sessão…');
  } else {
    const count = sessionRecorder.stopRecording();
    btnSessionRec.textContent = '⏺ Gravar Timeline';
    btnSessionRec.classList.remove('is-recording');
    setStatus(`Timeline gravada (${count} eventos)`);
  }
});

btnSessionReplay?.addEventListener('click', () => {
  if (sessionRecorder.replaying) {
    sessionRecorder.stopReplay();
    btnSessionReplay.textContent = '▶ Reproduzir';
    setStatus('Reprodução interrompida');
    return;
  }
  const ok = sessionRecorder.replay((ev) => {
    if (ev.type === 'macro') {
      broadcastMacro(ev.payload.x, ev.payload.y);
    } else if (ev.type === 'clock' && typeof ev.payload?.bpm === 'number') {
      const bpm = clock.setBpm(ev.payload.bpm);
      if (rngClockBpm) rngClockBpm.value = String(bpm);
      if (valClockBpm) valClockBpm.textContent = `${bpm} BPM`;
    } else if (ev.type === 'tuning' && ev.payload?.name) {
      const matched = Object.values(SCALA_PRESETS).find((sc) => sc.name === ev.payload.name);
      if (matched) applyScalaTuning(matched, activeKbm, { silent: true });
    }
  }, () => {
    btnSessionReplay.textContent = '▶ Reproduzir';
    setStatus('Reprodução da timeline concluída');
  });
  if (ok) {
    btnSessionReplay.textContent = '■ Parar Replay';
    setStatus('Reproduzindo timeline da sessão…');
  } else {
    setStatus('Grave uma timeline antes de reproduzir');
  }
});

btnSessionExport?.addEventListener('click', () => {
  const data = sessionRecorder.exportSession(`Dream Timeline (${clock.bpm} BPM)`);
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = 'sayr-dream-session.sayrsession.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  setStatus('.sayrsession.json exportado');
});

const inpSessionImport = document.getElementById('inp-session-import');
inpSessionImport?.addEventListener('change', async () => {
  const file = inpSessionImport.files?.[0];
  if (!file) return;
  try {
    const count = sessionRecorder.importSession(await file.text());
    setStatus(`Timeline importada (${count} eventos) — clique em ▶ Reproduzir`);
  } catch (err) {
    setStatus(`Erro .sayrsession: ${err.message}`);
  } finally {
    inpSessionImport.value = '';
  }
});

// ── Fase 5 (v2.6.0): Paleta de Comandos (⌘K / Ctrl+K), Perfis de Onboarding e Ponte WASM ──
function applyOnboardingProfile(profile) {
  const cfg = profile.config;
  state.layout = cfg.layout;
  state.primaryApp = cfg.primaryApp;
  state.secondaryApp = cfg.secondaryApp;
  applyLayout();
  const bpm = clock.setBpm(cfg.bpm);
  if (rngClockBpm) rngClockBpm.value = String(bpm);
  if (valClockBpm) valClockBpm.textContent = `${bpm} BPM`;
  broadcastMacro(cfg.macroX, cfg.macroY);
  if (cfg.binaural) {
    Object.assign(state.binaural, cfg.binaural);
    if (rng3dElev) rng3dElev.value = String(state.binaural.elevationDeg);
    if (val3dElev) val3dElev.textContent = `${state.binaural.elevationDeg}°`;
    if (rng3dOrbit) rng3dOrbit.value = String(state.binaural.autoOrbitHz);
    if (val3dOrbit) val3dOrbit.textContent = `${state.binaural.autoOrbitHz.toFixed(2)} Hz`;
    if (btn3dGlobal) {
      btn3dGlobal.classList.toggle('is-active', state.binaural.enabled);
      btn3dGlobal.textContent = state.binaural.enabled ? '🎧 3D Global ATIVO' : '🎧 Ativar 3D Global';
    }
    broadcastBinaural();
  }
  if (cfg.scalaPreset && SCALA_PRESETS[cfg.scalaPreset]) {
    if (selScalaPreset) selScalaPreset.value = cfg.scalaPreset;
    applyScalaTuning(SCALA_PRESETS[cfg.scalaPreset]);
  }
  setStatus(`Perfil ativo: ${profile.title}`);
}

const paletteCommands = [
  ...ONBOARDING_PROFILES.map((p) => ({
    title: p.title,
    subtitle: p.subtitle,
    category: 'Perfil',
    keywords: p.keywords,
    run: () => applyOnboardingProfile(p)
  })),
  { title: 'Layout 1×1 (Foco)', subtitle: 'Exibe um único motor em tela cheia', category: 'Layout', keywords: 'single foco 1x1', run: () => { state.layout = 'single'; applyLayout(); } },
  { title: 'Layout 2×1 (Dividido)', subtitle: 'Dois motores lado a lado', category: 'Layout', keywords: 'split dividido 2x1', run: () => { state.layout = 'split'; applyLayout(); } },
  { title: 'Layout 2×2 (Matriz)', subtitle: 'Todos os 4 motores simultâneos', category: 'Layout', keywords: 'quad matriz 2x2', run: () => { state.layout = 'quad'; applyLayout(); } },
  { title: 'Alternar Clock Mestre', subtitle: 'Inicia ou pausa o pulso sincronizado', category: 'Clock', keywords: 'play stop bpm clock', run: () => btnClockToggle?.click() },
  { title: 'Abrir Macro XY', subtitle: 'Gaveta do pad XY e gravador de gestos', category: 'Gaveta', keywords: 'xy macro gesto', run: () => toggleDrawer('drawer-xy') },
  { title: 'Abrir Radar 3D HRTF', subtitle: 'Espacialização binaural global', category: 'Gaveta', keywords: '3d radar binaural hrtf', run: () => toggleDrawer('drawer-3d') },
  { title: 'Abrir Modo Palco', subtitle: 'Setlist de cenas ao vivo', category: 'Gaveta', keywords: 'palco setlist live', run: () => toggleDrawer('drawer-stage') },
  { title: 'Abrir Cofre .sayrpack', subtitle: 'Salvar, exportar e importar packs v3', category: 'Gaveta', keywords: 'cofre vault sayrpack', run: () => toggleDrawer('drawer-vault') },
  { title: 'Abrir Diagnóstico & Scala', subtitle: 'Afinação .scl/.kbm, BLE MIDI e WASM', category: 'Gaveta', keywords: 'diagnostico scala ble midi wasm', run: () => toggleDrawer('drawer-diag') },
  ...Object.entries(SCALA_PRESETS).map(([id, sc]) => ({
    title: `Afinação: ${sc.name}`,
    subtitle: `${sc.cents.length} graus · broadcast + MTS-ESP`,
    category: 'Scala',
    keywords: `scala afinacao ${id} ${sc.name}`,
    run: () => {
      if (selScalaPreset) selScalaPreset.value = id;
      applyScalaTuning(sc);
    }
  })),
  ...DREAM_THEMES.map((t) => ({
    title: `Tema: ${t.label}`,
    subtitle: 'Sincroniza paleta Atelier na suíte',
    category: 'Tema',
    keywords: `tema theme ${t.id} ${t.label}`,
    run: () => {
      if (selTheme) selTheme.value = t.id;
      applyTheme(t.id, true);
    }
  }))
];

const cmdPalette = mountCommandPalette({ commands: paletteCommands });
const btnCmdPalette = document.getElementById('btn-cmd-palette');
btnCmdPalette?.addEventListener('click', () => cmdPalette.open());

wasmBridge.init().then(() => renderDiagnostics());

console.info(`[${SUITE_SLUG}] v2.6.1 pronta (16 Temas Canônicos, ⌘K via Iframe, Import .sayrsession, Ponte WASM Zero-404, Tauri Loopback OSC).`);
