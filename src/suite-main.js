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
  exportSharedScalaJson,
  parseScalaKbm,
  parseScalaScl,
  parseSharedScalaJson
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
import { SuitePatchbayModel, mountVisualPatchbay } from './core/visual-patchbay.js';
import { SuiteAudioMasterBus, shapeMacroCurve } from './core/suite-audio-master.js';
import { MasterSpectrumRenderer } from './ui/master-spectrum-gl.js';
import {
  attachEclipseIcon,
  enhanceSigilButtons,
  mountFilamentSlider,
  mountOrbitalDial,
  mountPrismSelector
} from './ui/dream-controls.js';
import {
  INSTRUMENT_PALETTES,
  KineticStageFX,
  drawAstrolabeRadar,
  drawCausticXyPad
} from './ui/kinetic-stage-fx.js';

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
const elActiveTitle = document.getElementById('suite-active-title');
const elStage = document.getElementById('suite-stage');
const btnRailToggle = document.getElementById('btn-rail-toggle');
const elChamberBackdrop = document.getElementById('suite-chamber-backdrop');
const btnChamberToggle = document.getElementById('btn-chamber-toggle');
const btnTopbarChamber = document.getElementById('btn-topbar-chamber');
const btnChamberClose = document.getElementById('btn-chamber-close');
const elChamberThemeGrid = document.getElementById('chamber-theme-grid');
const elChamberProfiles = document.getElementById('chamber-profiles');
const tabButtons = Array.from(document.querySelectorAll('.suite-tab'));
const layoutButtons = Array.from(document.querySelectorAll('.suite-layout-group .suite-pill'));
const panes = Array.from(document.querySelectorAll('.suite-pane'));
const focusBtns = Array.from(document.querySelectorAll('.pane-focus-btn'));

const elRack = document.getElementById('suite-rack');
const btnRackToggle = document.getElementById('btn-rack-toggle');
const btnRackClose = document.getElementById('btn-rack-close');
const rackTabs = Array.from(document.querySelectorAll('[data-rack-tab]'));
const rackPanels = Array.from(document.querySelectorAll('[data-rack-panel]'));

const btnClockToggle = document.getElementById('btn-clock-toggle');
const elClockLed = document.getElementById('clock-led');
const rngClockBpm = document.getElementById('rng-clock-bpm');
const valClockBpm = document.getElementById('val-clock-bpm');
const btnClockTap = document.getElementById('btn-clock-tap');

const elMasterLufs = document.getElementById('val-master-lufs');
const btnMasterLimiter = document.getElementById('btn-master-limiter');
const elMasterSpecCanvas = document.getElementById('master-spectrum-canvas');
const elGlBackend = document.getElementById('val-gl-backend');

const tabLeds = {
  'sayr-tape': document.getElementById('led-tape'),
  'sayr-kinetix': document.getElementById('led-kinetix'),
  'sayr-body': document.getElementById('led-body'),
  'sayr-optic': document.getElementById('led-optic')
};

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
const selMacroCurve = document.getElementById('sel-macro-curve');
const btnXyRec = document.getElementById('btn-xy-rec');
const btnXyClear = document.getElementById('btn-xy-clear');

const radarCanvas = document.getElementById('radar-3d-canvas');
const elOrbitalAzHost = document.getElementById('orbital-azimuth-host');
const rng3dElev = document.getElementById('rng-3d-elev');
const val3dElev = document.getElementById('val-3d-elev');
const rng3dOrbit = document.getElementById('rng-3d-orbit');
const val3dOrbit = document.getElementById('val-3d-orbit');
const btn3dGlobal = document.getElementById('btn-3d-global');

const elPatchbayHost = document.getElementById('patchbay-visual-host');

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
  theme: 'abyssal_dichroic',
  lang: 'pt',
  macroX: 0.5,
  macroY: 0.5,
  macroCurve: 'linear',
  rackOpen: false,
  rackTab: 'xy',
  xyTrail: [],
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

function pulseTabLed(sourceSlug) {
  const led = tabLeds[sourceSlug];
  if (!led) return;
  led.classList.add('is-live');
  clearTimeout(led._timer);
  led._timer = setTimeout(() => led.classList.remove('is-live'), 220);
}

// ── Controles Cinéticos Autorais (Fase D2) ──
const bpmFilament = mountFilamentSlider(rngClockBpm, { ticks: 9, width: 92, compact: true });
const elevFilament = mountFilamentSlider(rng3dElev, { ticks: 9, width: 155 });
const orbitFilament = mountFilamentSlider(rng3dOrbit, { ticks: 9, width: 155 });
const curvePrism = mountPrismSelector(selMacroCurve, {
  shortLabels: { linear: 'Linear', exp: 'Exp', log: 'Log', scurve: 'S-Curve' }
});

attachEclipseIcon(btnClockToggle);
attachEclipseIcon(btnMasterLimiter);
attachEclipseIcon(btn3dGlobal);
attachEclipseIcon(btnXyRec);

const orbitalAzimuthDial = mountOrbitalDial(elOrbitalAzHost, {
  label: 'Azimute',
  min: 0,
  max: 360,
  value: state.binaural.azimuthDeg,
  unit: '°',
  onChange: (deg) => {
    state.binaural.azimuthDeg = deg;
    broadcastBinaural();
  }
});

// ── Rail Lateral Colapsável & Câmara do Observatório ──
function setRailExpanded(expanded) {
  const mode = expanded ? 'expanded' : 'compact';
  document.body.dataset.rail = mode;
  if (btnRailToggle) btnRailToggle.setAttribute('aria-expanded', String(Boolean(expanded)));
  try { localStorage.setItem('sayr-dream-suite:rail', mode); } catch { /* ignore */ }
}

function setChamberOpen(open) {
  const flag = Boolean(open);
  if (elChamberBackdrop) elChamberBackdrop.hidden = !flag;
  btnChamberToggle?.classList.toggle('is-active', flag);
  btnTopbarChamber?.classList.toggle('is-active', flag);
}

try {
  if (localStorage.getItem('sayr-dream-suite:rail') === 'expanded') setRailExpanded(true);
} catch { /* ignore */ }

btnRailToggle?.addEventListener('click', () => setRailExpanded(document.body.dataset.rail !== 'expanded'));
btnChamberToggle?.addEventListener('click', () => setChamberOpen(elChamberBackdrop?.hidden));
btnTopbarChamber?.addEventListener('click', () => setChamberOpen(elChamberBackdrop?.hidden));
btnChamberClose?.addEventListener('click', () => setChamberOpen(false));
elChamberBackdrop?.addEventListener('click', (ev) => { if (ev.target === elChamberBackdrop) setChamberOpen(false); });

// ── Cockpit Rack Inferior Retrátil ──
function setRackOpen(open, tabName = null) {
  state.rackOpen = Boolean(open);
  if (tabName) state.rackTab = tabName;
  if (elRack) elRack.hidden = !state.rackOpen;
  if (btnRackToggle) {
    btnRackToggle.classList.toggle('is-active', state.rackOpen);
    const glyph = btnRackToggle.querySelector('.rail-util-glyph');
    if (glyph) glyph.textContent = state.rackOpen ? '⌄' : '⌃';
  }
  for (const t of rackTabs) t.classList.toggle('is-active', t.dataset.rackTab === state.rackTab);
  for (const p of rackPanels) p.hidden = p.dataset.rackPanel !== state.rackTab;
  if (state.rackOpen && state.rackTab === 'xy') curvePrism?.sync();
}

btnRackToggle?.addEventListener('click', () => setRackOpen(!state.rackOpen));
btnRackClose?.addEventListener('click', () => setRackOpen(false));
for (const tab of rackTabs) {
  tab.addEventListener('click', () => setRackOpen(true, tab.dataset.rackTab));
}

const THEME_SWATCHES = {
  abyssal_dichroic: ['#05060c', '#101426', '#36f5e1', '#b47cff'],
  obsidian_mercury: ['#06070a', '#14171f', '#d4e4f7', '#48f0e0'],
  astral_velvet: ['#090514', '#180f2b', '#d978ff', '#ff5ea8'],
  volcanic_prism: ['#0b0709', '#1d1115', '#ff9248', '#2be4c8'],
  solar_caustic: ['#edf2f7', '#dce4f0', '#464ec8', '#d6336c'],
  opal_mist: ['#f1f5f4', '#dde8e6', '#0b7a78', '#7c4dff']
};

function renderChamberThemes() {
  if (!elChamberThemeGrid) return;
  elChamberThemeGrid.replaceChildren();
  for (const t of DREAM_THEMES) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'chamber-theme-card' + (t.id === state.theme ? ' is-active' : '');
    card.dataset.themeId = t.id;
    const swRow = document.createElement('div');
    swRow.className = 'chamber-swatches';
    for (const hex of (THEME_SWATCHES[t.id] || [])) {
      const dot = document.createElement('span');
      dot.className = 'chamber-sw';
      dot.style.background = hex;
      swRow.appendChild(dot);
    }
    const title = document.createElement('strong');
    title.textContent = t.label.replace(/^[^ ]+ /, '');
    const modeTag = document.createElement('span');
    modeTag.textContent = t.mode === 'light' ? 'Diurno' : 'Noturno';
    card.append(swRow, title, modeTag);
    card.addEventListener('click', () => {
      if (selTheme) selTheme.value = t.id;
      applyTheme(t.id, true);
    });
    elChamberThemeGrid.appendChild(card);
  }
}

function renderChamberProfiles() {
  if (!elChamberProfiles) return;
  elChamberProfiles.replaceChildren();
  for (const p of ONBOARDING_PROFILES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chamber-profile-btn';
    const strong = document.createElement('strong');
    strong.textContent = p.title;
    const sub = document.createElement('span');
    sub.textContent = p.subtitle;
    btn.append(strong, sub);
    btn.addEventListener('click', () => {
      applyOnboardingProfile(p);
      setChamberOpen(false);
    });
    elChamberProfiles.appendChild(btn);
  }
}

// ── 6 Temas Exclusivos do Observatório & 6 Idiomas ──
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
  renderChamberThemes();
  renderChamberProfiles();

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

function setBtnLabelPreservingEclipse(btn, text) {
  if (!btn) return;
  const icon = btn.querySelector('.eclipse-svg');
  if (icon) {
    btn.replaceChildren(icon, document.createTextNode(text));
  } else {
    btn.textContent = text;
  }
}

function applyTheme(themeId, broadcast = true) {
  const themeMeta = DREAM_THEMES.find((t) => t.id === themeId) || DREAM_THEMES[0];
  state.theme = themeMeta.id;
  document.documentElement.dataset.theme = themeMeta.id;
  document.documentElement.dataset.mode = themeMeta.mode || 'dark';
  if (elChamberThemeGrid) {
    for (const card of elChamberThemeGrid.querySelectorAll('.chamber-theme-card')) {
      card.classList.toggle('is-active', card.dataset.themeId === themeMeta.id);
    }
  }
  try {
    localStorage.setItem('sayr-dream-suite:theme', themeMeta.id);
    localStorage.setItem('sayr_theme_palette_v2', themeMeta.id);
  } catch { /* ignore */ }
  const pal = INSTRUMENT_PALETTES[state.primaryApp] || INSTRUMENT_PALETTES.tape;
  if (broadcast) {
    const payload = {
      source: SUITE_SLUG,
      type: 'theme-sync',
      theme: themeMeta.id,
      mode: themeMeta.mode || 'dark',
      observatoryMode: true,
      accentHex: pal.hex,
      sayrThread: '#dfb86c'
    };
    syncChannel?.postMessage(payload);
    for (const iframe of document.querySelectorAll('.suite-pane iframe')) {
      try { iframe.contentWindow?.postMessage(payload, window.location.origin); } catch { /* ignore */ }
    }
    setStatus(`Tema: ${themeMeta.label}`);
  }
}

function applyLang(langCode) {
  state.lang = langCode;
  const pack = getLangPack(langCode);
  document.documentElement.lang = langCode === 'pt' ? 'pt-BR' : langCode;
  document.documentElement.dir = pack.dir;
  try { localStorage.setItem('sayr-dream-suite:lang', langCode); } catch { /* ignore */ }
  if (elStatus) elStatus.textContent = pack.statusReady;
  setBtnLabelPreservingEclipse(btnClockToggle, clock.playing ? pack.clockStop : pack.clockPlay);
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

// ── Layout & App Tabs (com assinatura espectral por instrumento) ──
const APP_TITLES = {
  tape: 'Sayr Tape · Órbitas Magnéticas',
  kinetix: 'Sayr Kinetix · Planetário 24-TET',
  body: 'Sayr Body · Relicário Modal 3D',
  optic: 'Sayr Optic · Prancheta Prismática'
};

function applyLayout() {
  elStage.classList.remove('layout-single', 'layout-split', 'layout-quad');
  elStage.classList.add(`layout-${state.layout}`);
  document.body.dataset.activeApp = state.primaryApp;
  if (elActiveTitle) elActiveTitle.textContent = APP_TITLES[state.primaryApp] || 'Sayr Dream Suite';
  const pal = INSTRUMENT_PALETTES[state.primaryApp] || INSTRUMENT_PALETTES.tape;
  spectrumRenderer.setAccent(pal.rgb, pal.hex);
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

// ── Audio Master Bus + Kinetic Stage FX (60fps) + WebGL2 Spectrum + Master Clock ──
const sessionRecorder = new SuiteSessionRecorder();
const nativeBridge = new NativeDawBridge();
const wasmBridge = new DreamWasmBridge();
const stageFx = new KineticStageFX();

const masterBus = new SuiteAudioMasterBus({
  onMeter: (m) => {
    if (elMasterLufs) elMasterLufs.textContent = `${m.lufs.toFixed(1)} LUFS`;
    stageFx.ingestMeter(m);
    if (btnMasterLimiter) btnMasterLimiter.classList.toggle('is-limiting', Boolean(m.limiterActive));
  },
  onBusChange: () => renderDiagnostics()
});
const spectrumRenderer = new MasterSpectrumRenderer(elMasterSpecCanvas);
if (elGlBackend) {
  elGlBackend.textContent = spectrumRenderer.backend === 'webgl2' ? 'WebGL2' : '2D';
}

btnMasterLimiter?.addEventListener('click', async () => {
  await masterBus.init();
  const on = masterBus.setLimiter(!masterBus.limiterEnabled);
  btnMasterLimiter.classList.toggle('is-active', on);
  setStatus(on ? 'Limiter Master Brickwall (-0.3 dBFS) ATIVO' : 'Limiter Master em bypass');
});

const clock = new WorkletClockBridge(100, (tick) => {
  syncChannel?.postMessage({ source: SUITE_SLUG, type: 'clock', ...tick });
  if (tick.playing && tick.isQuarter) {
    masterBus.pulseActivity(0.55);
    stageFx.pulseBeat(1);
    if (elClockLed) {
      elClockLed.classList.add('is-beat');
      setTimeout(() => elClockLed.classList.remove('is-beat'), 110);
    }
  }
});

btnClockToggle?.addEventListener('click', async () => {
  await masterBus.init();
  const playing = await clock.toggle();
  const pack = getLangPack(state.lang);
  setBtnLabelPreservingEclipse(btnClockToggle, playing ? pack.clockStop : pack.clockPlay);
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
  bpmFilament?.sync();
  valClockBpm.textContent = `${bpm} BPM`;
  sessionRecorder.recordEvent('clock', { bpm });
  setStatus(`Tap Tempo: ${bpm} BPM`);
});

// ── XY Macro-Grid "Lente de Cáustica" + Curva + Gesture Loop Recorder ──
const gestureRecorder = new GestureLoopRecorder();
const xyCtx = xyCanvas?.getContext('2d');
let xyDragging = false;

selMacroCurve?.addEventListener('change', () => {
  state.macroCurve = selMacroCurve.value;
  broadcastMacro(state.macroX, state.macroY);
  setStatus(`Curva Macro XY: ${state.macroCurve}`);
});

function broadcastMacro(x, y) {
  state.macroX = Math.max(0, Math.min(1, x));
  state.macroY = Math.max(0, Math.min(1, y));
  state.xyTrail.push({ x: state.macroX, y: state.macroY });
  if (state.xyTrail.length > 14) state.xyTrail.shift();
  const sx = shapeMacroCurve(state.macroX, state.macroCurve);
  const sy = shapeMacroCurve(state.macroY, state.macroCurve);
  if (valMacroX) valMacroX.textContent = `X: ${Math.round(sx * 100)}%`;
  if (valMacroY) valMacroY.textContent = `Y: ${Math.round(sy * 100)}%`;
  syncChannel?.postMessage({ source: SUITE_SLUG, type: 'macro', x: sx, y: sy, curve: state.macroCurve });
  sessionRecorder.recordEvent('macro', { x: state.macroX, y: state.macroY });
  masterBus.pulseActivity(0.35 + (sx + sy) * 0.25);
  if (nativeBridge.host.osc || nativeBridge.host.auv3) nativeBridge.sendOsc('/sayr/macro/xy', [sx, sy]);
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
    setBtnLabelPreservingEclipse(btnXyRec, '■ Loopar Gesto');
    btnXyRec.classList.add('is-recording');
    setStatus('Gravando gesto XY… arraste no pad');
  } else {
    const ok = gestureRecorder.stopRecording();
    setBtnLabelPreservingEclipse(btnXyRec, '● Gravar Gesto');
    btnXyRec.classList.remove('is-recording');
    setStatus(ok ? 'Gesto XY em loop automático' : 'Gesto curto demais');
  }
});

btnXyClear?.addEventListener('click', () => {
  gestureRecorder.clear();
  state.xyTrail = [];
  setBtnLabelPreservingEclipse(btnXyRec, '● Gravar Gesto');
  btnXyRec.classList.remove('is-recording');
  setStatus('Loop de gesto XY limpo');
});

// ── Binaural 3D HRTF "Astrolábio Espectral" ──
const radarCtx = radarCanvas?.getContext('2d');
let radarDragging = false;

function broadcastBinaural() {
  syncChannel?.postMessage({ source: SUITE_SLUG, type: 'binaural', ...state.binaural });
}

function handleRadarPointer(ev) {
  const rect = radarCanvas.getBoundingClientRect();
  const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
  const ny = ((ev.clientY - rect.top) / rect.height) * 2 - 1;
  const { azimuthDeg, distance } = radarPointToSpatial(nx, ny);
  state.binaural.azimuthDeg = azimuthDeg;
  state.binaural.distance = distance;
  orbitalAzimuthDial?.setValue((azimuthDeg + 360) % 360);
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

function setBinauralEnabled(flag) {
  state.binaural.enabled = Boolean(flag);
  if (btn3dGlobal) {
    btn3dGlobal.classList.toggle('is-active', state.binaural.enabled);
    setBtnLabelPreservingEclipse(btn3dGlobal, state.binaural.enabled ? '🎧 3D Global ATIVO' : '🎧 Ativar 3D Global');
  }
  broadcastBinaural();
  setStatus(state.binaural.enabled ? 'Binaural 3D HRTF global ativo' : 'Binaural 3D global desativado');
}

btn3dGlobal?.addEventListener('click', () => setBinauralEnabled(!state.binaural.enabled));

// ── Patchbay Visual "Constelação de Plasma" (SVG) ──
const patchbayModel = new SuitePatchbayModel();
const patchbayApi = mountVisualPatchbay(elPatchbayHost, patchbayModel, {
  onChange: (routes) => {
    enhanceSigilButtons(elPatchbayHost);
    masterBus.applyPatchbayRoutes(routes);
    syncChannel?.postMessage({ source: SUITE_SLUG, type: 'patchbay-route', routes });
    setStatus(`Patchbay: ${routes.length} conexões ativas`);
  }
});
masterBus.applyPatchbayRoutes(patchbayModel.snapshot());

// ── Modo Palco (Setlist Manager) ──
const setlist = new SetlistManager(DEFAULT_SETLIST);

function fireCue(cue) {
  if (!cue) return;
  clock.setBpm(cue.bpm);
  if (rngClockBpm) rngClockBpm.value = String(cue.bpm);
  bpmFilament?.sync();
  if (valClockBpm) valClockBpm.textContent = `${cue.bpm} BPM`;
  broadcastMacro(cue.macroX, cue.macroY);
  if (cue.binaural) {
    Object.assign(state.binaural, cue.binaural);
    if (rng3dElev) rng3dElev.value = String(state.binaural.elevationDeg);
    elevFilament?.sync();
    if (val3dElev) val3dElev.textContent = `${state.binaural.elevationDeg}°`;
    if (rng3dOrbit) rng3dOrbit.value = String(state.binaural.autoOrbitHz);
    orbitFilament?.sync();
    if (val3dOrbit) val3dOrbit.textContent = `${state.binaural.autoOrbitHz.toFixed(2)} Hz`;
    orbitalAzimuthDial?.setValue((state.binaural.azimuthDeg + 360) % 360);
    setBinauralEnabled(state.binaural.enabled);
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
  enhanceSigilButtons(elSetlist);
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
    scalaPreset: selScalaPreset?.value || '24-tet',
    scalaScl: exportScalaScl(activeScale)
  });
}

function applySuitePack(pack) {
  if (pack.studio) {
    if (typeof pack.studio.bpm === 'number') {
      clock.setBpm(pack.studio.bpm);
      if (rngClockBpm) rngClockBpm.value = String(clock.bpm);
      bpmFilament?.sync();
      if (valClockBpm) valClockBpm.textContent = `${clock.bpm} BPM`;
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
    if (typeof pack.studio.scalaScl === 'string' && pack.studio.scalaScl.trim()) {
      try {
        applyScalaTuning(parseScalaScl(pack.studio.scalaScl));
      } catch { /* fallback para preset */ }
    } else if (pack.studio.scalaPreset && SCALA_PRESETS[pack.studio.scalaPreset]) {
      if (selScalaPreset) selScalaPreset.value = pack.studio.scalaPreset;
      applyScalaTuning(SCALA_PRESETS[pack.studio.scalaPreset]);
    }
  }
  if (Array.isArray(pack.setlist) && pack.setlist.length > 0) {
    setlist.cues = pack.setlist;
    setlist.activeIndex = 0;
    renderSetlist();
  }
  const originTag = pack.labsOrigin?.studio ? ` [Labs: ${pack.labsOrigin.studio}]` : '';
  setStatus(`Pack carregado: ${pack.name || 'Dream Pack'}${originTag}`);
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
  const busSt = masterBus.getBusStatus();
  const wasmSt = wasmBridge.status();
  const caps = [
    ['AudioWorklet', typeof AudioWorkletNode !== 'undefined' ? 'Disponível' : 'Indisponível'],
    ['Barramento Real (PCM)', `${busSt.attachedCount}/${busSt.connectedCount} motores no Master Bus (${busSt.patchRoutes} rotas)`],
    ['Plano Gráfico', spectrumRenderer.backend === 'webgl2' ? 'WebGL2 Shader 60fps' : 'Canvas 2D Fallback'],
    ['Service Worker PWA', 'serviceWorker' in navigator ? 'sayr-dream-suite-v12' : 'Indisponível'],
    ['Motor DSP WASM', wasmSt.wasmActive ? `WASM 1.0 ativo (${wasmSt.exports.length} exports)` : 'AudioWorklet JS (Fallback)'],
    ['Interoperabilidade Labs', '.sayrpack/v3 (512 KB) + shared-scala.json (macOS/AUv3)'],
    ['Host Nativo / DAW', `${nativeBridge.host.runtime} (OSC: ${nativeBridge.host.osc ? 'ON' : 'Web Queue'})`]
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
    if (m.source && m.source !== SUITE_SLUG) {
      pulseTabLed(m.source);
      masterBus.pulseActivity(0.45);
    }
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
  if (ev.key === 'Escape' && elChamberBackdrop && !elChamberBackdrop.hidden) {
    setChamberOpen(false);
    return;
  }
  if ((ev.metaKey || ev.ctrlKey) && ev.key === '\\') {
    ev.preventDefault();
    setRailExpanded(document.body.dataset.rail !== 'expanded');
    return;
  }
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
  if (ev.key === '1') tabButtons[0]?.click();
  else if (ev.key === '2') tabButtons[1]?.click();
  else if (ev.key === '3') tabButtons[2]?.click();
  else if (ev.key === '4') tabButtons[3]?.click();
  else if (ev.key === '`') setRackOpen(!state.rackOpen);
  else if (ev.key === 'c' || ev.key === 'C') setChamberOpen(elChamberBackdrop?.hidden);
  else if (ev.key === 'ArrowRight' && ev.shiftKey) fireCue(setlist.step(1));
  else if (ev.key === 'ArrowLeft' && ev.shiftKey) fireCue(setlist.step(-1));
});

// ── Scala (.scl/.kbm), BLE MIDI e Timeline Session Recorder ──
const selScalaPreset = document.getElementById('sel-scala-preset');
const inpScalaScl = document.getElementById('inp-scala-scl');
const inpScalaKbm = document.getElementById('inp-scala-kbm');
const btnScalaExport = document.getElementById('btn-scala-export');
const btnSharedScalaExport = document.getElementById('btn-shared-scala-export');
const inpSharedScalaImport = document.getElementById('inp-shared-scala-import');
const valScalaInfo = document.getElementById('val-scala-info');
const btnBleMidi = document.getElementById('btn-ble-midi');
const btnSessionRec = document.getElementById('btn-session-rec');
const btnSessionReplay = document.getElementById('btn-session-replay');
const btnSessionExport = document.getElementById('btn-session-export');
const inpSessionImport = document.getElementById('inp-session-import');

attachEclipseIcon(btnSessionRec);

let activeScale = SCALA_PRESETS['24-tet'];
let activeKbm = null;

function applyScalaTuning(scale, kbm = activeKbm, { silent = false } = {}) {
  activeScale = scale;
  activeKbm = kbm;
  const tableHz = buildFrequencyTable(scale, kbm);
  const refHz = kbm?.referenceHz || 440;
  spectrumRenderer.setScaleDegrees(scale.cents.length);
  if (valScalaInfo) valScalaInfo.textContent = `${scale.name} (${scale.cents.length} graus) · A4=${refHz}Hz`;
  syncChannel?.postMessage({ source: SUITE_SLUG, type: 'tuning-sync', name: scale.name, refHz, tableHz });
  if (!silent) {
    sessionRecorder.recordEvent('tuning', { name: scale.name, refHz });
    setStatus(`Afinação: ${scale.name}`);
  }
  nativeBridge.pushMtsEspTable(scale.name, tableHz);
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

applyScalaTuning(activeScale, activeKbm, { silent: true });
for (const iframe of document.querySelectorAll('.suite-pane iframe')) {
  iframe.addEventListener('load', () => {
    applyScalaTuning(activeScale, activeKbm, { silent: true });
    const themeMeta = DREAM_THEMES.find((t) => t.id === state.theme) || DREAM_THEMES[0];
    const pal = INSTRUMENT_PALETTES[state.primaryApp] || INSTRUMENT_PALETTES.tape;
    const payload = {
      source: SUITE_SLUG,
      type: 'theme-sync',
      theme: themeMeta.id,
      mode: themeMeta.mode || 'dark',
      observatoryMode: true,
      accentHex: pal.hex,
      sayrThread: '#dfb86c'
    };
    syncChannel?.postMessage(payload);
    try { iframe.contentWindow?.postMessage(payload, window.location.origin); } catch { /* ignore */ }
  });
}

inpScalaScl?.addEventListener('change', async () => {
  const f = inpScalaScl.files?.[0];
  if (!f) return;
  try { applyScalaTuning(parseScalaScl(await f.text())); }
  catch (err) { setStatus(`Erro .scl: ${err.message}`); }
  finally { inpScalaScl.value = ''; }
});

inpScalaKbm?.addEventListener('change', async () => {
  const f = inpScalaKbm.files?.[0];
  if (!f) return;
  try { applyScalaTuning(activeScale, parseScalaKbm(await f.text())); }
  catch (err) { setStatus(`Erro .kbm: ${err.message}`); }
  finally { inpScalaKbm.value = ''; }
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

btnSharedScalaExport?.addEventListener('click', () => {
  const jsonText = exportSharedScalaJson([activeScale, SCALA_PRESETS['24-tet'], SCALA_PRESETS['hijaz-just']]);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = 'shared-scala.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  setStatus('shared-scala.json exportado (compatível com Sayr Studio macOS / AUv3)');
});

inpSharedScalaImport?.addEventListener('change', async () => {
  const f = inpSharedScalaImport.files?.[0];
  if (!f) return;
  try {
    const entries = parseSharedScalaJson(await f.text());
    applyScalaTuning(entries[0].scale);
    setStatus(`shared-scala.json importado (${entries.length} escala(s) · ativa: ${entries[0].name})`);
  } catch (err) {
    setStatus(`Erro shared-scala.json: ${err.message}`);
  } finally {
    inpSharedScalaImport.value = '';
  }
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
    setBtnLabelPreservingEclipse(btnSessionRec, '■ Parar Timeline');
    btnSessionRec.classList.add('is-recording');
    setStatus('Gravando timeline da sessão…');
  } else {
    const count = sessionRecorder.stopRecording();
    setBtnLabelPreservingEclipse(btnSessionRec, '⏺ Gravar Timeline');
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
      bpmFilament?.sync();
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

// ── Command Deck ⌘K v2 (Paramétrico + Atalhos + Recentes + 3 Perfis) ──
function applyOnboardingProfile(profile) {
  const cfg = profile.config;
  state.layout = cfg.layout;
  state.primaryApp = cfg.primaryApp;
  state.secondaryApp = cfg.secondaryApp;
  applyLayout();
  const bpm = clock.setBpm(cfg.bpm);
  if (rngClockBpm) rngClockBpm.value = String(bpm);
  bpmFilament?.sync();
  if (valClockBpm) valClockBpm.textContent = `${bpm} BPM`;
  broadcastMacro(cfg.macroX, cfg.macroY);
  if (cfg.binaural) {
    Object.assign(state.binaural, cfg.binaural);
    if (rng3dElev) rng3dElev.value = String(state.binaural.elevationDeg);
    elevFilament?.sync();
    if (val3dElev) val3dElev.textContent = `${state.binaural.elevationDeg}°`;
    if (rng3dOrbit) rng3dOrbit.value = String(state.binaural.autoOrbitHz);
    orbitFilament?.sync();
    if (val3dOrbit) val3dOrbit.textContent = `${state.binaural.autoOrbitHz.toFixed(2)} Hz`;
    orbitalAzimuthDial?.setValue((state.binaural.azimuthDeg + 360) % 360);
    setBinauralEnabled(state.binaural.enabled);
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
    shortcut: p.shortcut,
    keywords: p.keywords,
    run: () => applyOnboardingProfile(p)
  })),
  { title: 'Layout 1×1 (Foco)', subtitle: 'Exibe um único motor em tela cheia', category: 'Layout', shortcut: 'layout 1', keywords: 'single foco 1x1', run: () => { state.layout = 'single'; applyLayout(); } },
  { title: 'Layout 2×1 (Dividido)', subtitle: 'Dois motores lado a lado', category: 'Layout', shortcut: 'layout 2', keywords: 'split dividido 2x1', run: () => { state.layout = 'split'; applyLayout(); } },
  { title: 'Layout 2×2 (Matriz)', subtitle: 'Todos os 4 motores simultâneos', category: 'Layout', shortcut: 'layout 4', keywords: 'quad matriz 2x2', run: () => { state.layout = 'quad'; applyLayout(); } },
  { title: 'Alternar Clock Mestre', subtitle: 'Inicia ou pausa o pulso sincronizado', category: 'Clock', shortcut: 'bpm 120', keywords: 'play stop bpm clock', run: () => btnClockToggle?.click() },
  { title: 'Alternar Cockpit Rack', subtitle: 'Abre ou recolhe o rack inferior', category: 'Rack', shortcut: '`', keywords: 'rack painel cockpit', run: () => setRackOpen(!state.rackOpen) },
  { title: 'Rack: XY Macro & Gestos', subtitle: 'Lente de Cáustica e curva de resposta', category: 'Rack', shortcut: 'rack xy', keywords: 'xy macro gesto curva', run: () => setRackOpen(true, 'xy') },
  { title: 'Rack: Radar 3D HRTF', subtitle: 'Astrolábio Espectral e Dial Moiré', category: 'Rack', shortcut: 'rack 3d', keywords: '3d radar binaural hrtf', run: () => setRackOpen(true, '3d') },
  { title: 'Rack: Patchbay Visual SVG', subtitle: 'Constelação de Plasma entre módulos', category: 'Rack', shortcut: 'rack patch', keywords: 'patchbay cabos roteamento', run: () => setRackOpen(true, 'patch') },
  { title: 'Rack: Modo Palco', subtitle: 'Setlist de cenas ao vivo', category: 'Rack', shortcut: 'Shift+→', keywords: 'palco setlist live', run: () => setRackOpen(true, 'stage') },
  { title: 'Rack: Cofre & Timeline', subtitle: '.sayrpack/v3 e .sayrsession.json', category: 'Rack', shortcut: 'rack vault', keywords: 'cofre vault sayrpack timeline', run: () => setRackOpen(true, 'vault') },
  { title: 'Rack: Hub, Scala & WASM', subtitle: 'Afinação .scl/.kbm, BLE MIDI e telemetria', category: 'Rack', shortcut: 'rack hub', keywords: 'diagnostico scala ble midi wasm', run: () => setRackOpen(true, 'hub') },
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
    subtitle: 'Tema exclusivo do Observatório Dream',
    category: 'Tema',
    keywords: `tema theme ${t.id} ${t.label}`,
    run: () => {
      if (selTheme) selTheme.value = t.id;
      applyTheme(t.id, true);
    }
  }))
];

const cmdPalette = mountCommandPalette({
  commands: paletteCommands,
  onParametric: (cmd) => {
    if (cmd.kind === 'bpm') {
      const bpm = clock.setBpm(cmd.value);
      if (rngClockBpm) rngClockBpm.value = String(bpm);
      bpmFilament?.sync();
      if (valClockBpm) valClockBpm.textContent = `${bpm} BPM`;
      setStatus(`Clock → ${bpm} BPM`);
    } else if (cmd.kind === 'cue') {
      const cue = setlist.select(cmd.value);
      if (cue) fireCue(cue);
    } else if (cmd.kind === '3d') {
      setBinauralEnabled(cmd.value);
    } else if (cmd.kind === 'layout') {
      state.layout = cmd.value;
      applyLayout();
      setStatus(`Layout → ${cmd.value}`);
    } else if (cmd.kind === 'rack') {
      if (cmd.value === 'off') setRackOpen(false);
      else if (cmd.value === 'on') setRackOpen(true);
      else setRackOpen(true, cmd.value);
    }
  }
});

const btnCmdPalette = document.getElementById('btn-cmd-palette');
btnCmdPalette?.addEventListener('click', () => cmdPalette.open());

function animLoop(now) {
  const nowSec = now / 1000;
  const fx = stageFx.step(nowSec);
  if (gestureRecorder.looping) {
    const pt = gestureRecorder.sampleAt(now);
    if (pt) broadcastMacro(pt.x, pt.y);
  }
  if (state.rackOpen) {
    const pal = INSTRUMENT_PALETTES[state.primaryApp] || INSTRUMENT_PALETTES.tape;
    if (state.rackTab === 'xy') {
      drawCausticXyPad(xyCtx, xyCanvas, {
        macroX: state.macroX,
        macroY: state.macroY,
        trail: state.xyTrail,
        gesturePoints: gestureRecorder.points,
        recording: gestureRecorder.recording,
        accentHex: pal.hex,
        nowSec,
        energy: fx.energy,
        reducedMotion: stageFx.reducedMotion
      });
    } else if (state.rackTab === '3d') {
      drawAstrolabeRadar(radarCtx, radarCanvas, state.binaural, nowSec, {
        energy: fx.energy,
        reducedMotion: stageFx.reducedMotion
      });
    } else if (state.rackTab === 'patch') {
      patchbayApi.tickParticles(nowSec, fx.energy, stageFx.reducedMotion);
    }
    const bins = masterBus.sampleSpectrum(nowSec);
    spectrumRenderer.draw(bins, nowSec, fx.energy);
  }
  requestAnimationFrame(animLoop);
}

initThemeAndLang();
applyLayout();
renderSetlist();
renderVault();
renderDiagnostics();
enhanceSigilButtons(document);
wasmBridge.init().then(() => renderDiagnostics());
requestAnimationFrame(animLoop);

console.info(`[${SUITE_SLUG}] v3.7.0 pronta (Interoperabilidade .sayrpack/v3 + shared-scala.json, Barramento de Áudio Real Same-Origin e Motor WASM DSP Real).`);
