import { initSayrShell } from './ui/sayr-shell.js';
import { MidiMpeBus } from './core/midi-mpe-bus.js';
import { triggerBlobDownload } from './core/file-download.js';
import { MidiFileRecorder } from './core/midi-file-writer.js';
import { MasterWavRecorder, SayrSyncBridge, mountStudioPerformanceBar } from './core/sayr-studio-bridge.js';
import { Binaural3DStage, LiveAudioInput, exportSfzBundle, mountWave4SuiteBridge } from './core/sayr-wave4-engine.js';
import { KinetixPhysicsEngine } from './dsp/physics-engine.js';
import {
  KINETIX_DEMO_PRESETS,
  TRANSFER_CURVES,
  applyTransferCurve
} from './dsp/kinetix-demo-presets.js';
import { KinetixCanvasView } from './ui/kinetix-canvas.js';

const APP_SLUG = 'sayr-kinetix';
const syncBridge = new SayrSyncBridge(APP_SLUG);
const syncChannel = syncBridge.channel;
const masterRecorder = new MasterWavRecorder(APP_SLUG);
const binauralStage = new Binaural3DStage();
const liveInput = new LiveAudioInput();
let liveInRaf = null;
let lastLiveOnsetMs = 0;
const midiFileRec = new MidiFileRecorder(120);
let cvBroadcastOn = false;

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('[SW] Registro falhou:', err);
    });
  });
}

export const SCALES = {
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  pentatonic: [0, 2, 4, 7, 9],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  neutral24: [0, 2, 3.5, 5, 7, 9, 10.5],
  modal24: [0, 1.5, 3, 5, 7, 8, 10],
  aug2_24: [0, 1, 4, 5, 7, 8, 10],
  dim4_24: [0, 1.5, 3, 4, 7, 8, 10]
};

export function quantizeMicrotonalPitch(norm01, scaleName = 'pentatonic', baseNote = 48, bendRangeSemis = 48) {
  const degrees = SCALES[scaleName] || SCALES.chromatic;
  const totalSteps = degrees.length * 2;
  const idx = Math.max(0, Math.min(totalSteps - 1, Math.floor(norm01 * totalSteps)));
  const exactSemis = baseNote + Math.floor(idx / degrees.length) * 12 + degrees[idx % degrees.length];
  const midiNote = Math.round(exactSemis);
  const detuneSemis = exactSemis - midiNote;
  const bendNorm = Math.max(-1, Math.min(1, detuneSemis / bendRangeSemis));
  return { midiNote, detuneSemis, bendNorm };
}

const SOURCES = [
  ['x', 'Posição X'],
  ['y', 'Posição Y'],
  ['speed', 'Velocidade'],
  ['distCenter', 'Distância ao Centro'],
  ['kineticEnergy', 'Energia Cinética'],
  ['collision', 'Colisão']
];

const DESTS = [
  ['pitchBend', 'Pitch Bend 14-bit'],
  ['cc74', 'CC 74 (Slide)'],
  ['pressure', 'Channel Pressure'],
  ['cc1', 'CC 1 (Mod Wheel)'],
  ['note', 'Note Trigger']
];

const state = {
  synthEngine: 'karplus',
  cutoffHz: 3600,
  resonance: 0.28,
  attackSec: 0.025,
  releaseSec: 0.45,
  delayMix: 0.28,
  scale: 'pentatonic',
  rootNote: 48,
  slew: 0.25,
  rateHz: 60,
  editZones: false,
  autoImpulse: false,
  pulseBpm: 25,
  customTuningTable: null,
  customTuningName: null,
  routes: [
    { source: 'x', dest: 'pitchBend', curve: 'linear' },
    { source: 'y', dest: 'cc74', curve: 'exp' },
    { source: 'kineticEnergy', dest: 'pressure', curve: 'linear' },
    { source: 'collision', dest: 'note', curve: 'linear' }
  ],
  smoothed: { x: 0.5, y: 0.5, speed: 0, distCenter: 0, kineticEnergy: 0, collision: 0 }
};

let audioCtx = null;
let workletNode = null;
let sampleBuffer = null;
let sampleBaseMidi = 48;
let lastFrameMs = performance.now();
let lastCollisionNoteMs = 0;
let lastAutoImpulseMs = 0;
let msgCountWindow = 0;
let lastMonitorTickMs = performance.now();

const engine = new KinetixPhysicsEngine();
const canvasView = new KinetixCanvasView(
  document.getElementById('primary-canvas'),
  engine,
  () => state.editZones
);

const elBadge = document.getElementById('midi-badge');
const elMonitor = document.getElementById('midi-monitor');
const elMonRate = document.getElementById('mon-rate');
const elMonLast = document.getElementById('mon-last');
const modMeterEls = [0, 1, 2, 3].map((i) => document.getElementById(`mod-m-${i}`));
const btnAudio = document.getElementById('btn-audio-toggle');
const btnPanic = document.getElementById('btn-panic');
const btnImpulse = document.getElementById('btn-impulse');
const btnExciteAll = document.getElementById('btn-excite-all');
const btnAutoImpulse = document.getElementById('btn-auto-impulse');
const btnExport = document.getElementById('btn-export');
const btnRandMatrix = document.getElementById('btn-rand-matrix');
const btnReset = document.getElementById('btn-reset-scene');
const btnEditZones = document.getElementById('btn-edit-zones');
const btnClearZones = document.getElementById('btn-clear-zones');
const btnZoneDec = document.getElementById('btn-zone-dec');
const btnZoneInc = document.getElementById('btn-zone-inc');
const valZoneCount = document.getElementById('val-zone-count');
const btnLayerAll = document.getElementById('btn-layer-all');
const btnMonitorToggle = document.getElementById('btn-monitor-toggle');
const selDemoPreset = document.getElementById('sel-demo-preset');
const sceneButtons = Array.from(document.querySelectorAll('#scene-pills button[data-scene]'));
const engineButtons = Array.from(document.querySelectorAll('#engine-pills button[data-engine]'));
const selKinetixSample = document.getElementById('sel-kinetix-sample');
const selMidiOut = document.getElementById('sel-midi-out');
const selScale = document.getElementById('sel-scale');
const selRoot = document.getElementById('sel-root');
const inpPatch = document.getElementById('inp-patch-file');
const rngCutoff = document.getElementById('rng-cutoff');
const rngReso = document.getElementById('rng-reso');
const rngAttack = document.getElementById('rng-attack');
const rngRelease = document.getElementById('rng-release');
const rngDelay = document.getElementById('rng-delay');
const rngGrav = document.getElementById('rng-grav');
const rngDamp = document.getElementById('rng-damp');
const rngSlew = document.getElementById('rng-slew');
const rngRate = document.getElementById('rng-rate');
const rngPulseBpm = document.getElementById('rng-pulse-bpm');
const valCutoff = document.getElementById('val-cutoff');
const valReso = document.getElementById('val-reso');
const valAttack = document.getElementById('val-attack');
const valRelease = document.getElementById('val-release');
const valDelay = document.getElementById('val-delay');
const valGrav = document.getElementById('val-grav');
const valDamp = document.getElementById('val-damp');
const valSlew = document.getElementById('val-slew');
const valRate = document.getElementById('val-rate');
const valPulseBpm = document.getElementById('val-pulse-bpm');
const matrixRowsEl = document.getElementById('matrix-rows');

function pushSynthParams() {
  workletNode?.port.postMessage({
    type: 'setSynth',
    engine: state.synthEngine,
    cutoffHz: state.cutoffHz,
    resonance: state.resonance,
    attackSec: state.attackSec,
    releaseSec: state.releaseSec,
    delayMix: state.delayMix
  });
}

function syncLayerButtons() {
  const layers = engine.activeLayers || { pendulum: engine.scene === 'pendulum', orbit: engine.scene === 'orbit', particles: engine.scene === 'particles' };
  for (const b of sceneButtons) {
    const active = Boolean(layers[b.dataset.scene]);
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  if (btnLayerAll) {
    const allOn = Boolean(layers.pendulum && layers.orbit && layers.particles);
    btnLayerAll.classList.toggle('is-active', allOn);
    btnLayerAll.setAttribute('aria-pressed', String(allOn));
  }
}

function syncZoneCountBadge() {
  if (valZoneCount) valZoneCount.textContent = `Zonas: ${engine.zones.length}`;
}

function setScene(sceneId) {
  engine.resetScene(sceneId);
  syncLayerButtons();
}

function setSynthEngine(engId) {
  state.synthEngine = engId;
  for (const b of engineButtons) {
    const active = b.dataset.engine === engId;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-pressed', String(active));
  }
  pushSynthParams();
  if (audioCtx && audioCtx.state === 'running') {
    triggerMicrotonalNoteOn('drone', 0.5, state.rootNote, 0.6, performance.now());
  }
}

for (const b of sceneButtons) {
  b.addEventListener('click', () => {
    engine.toggleLayer(b.dataset.scene);
    syncLayerButtons();
    const activeNames = Object.entries(engine.activeLayers).filter(([, on]) => on).map(([k]) => k);
    elBadge.textContent = activeNames.length > 1 ? `Híbrido: ${activeNames.join(' + ')}` : `Camada: ${activeNames[0] || engine.scene}`;
  });
}

btnLayerAll?.addEventListener('click', () => {
  engine.enableAllLayers();
  syncLayerButtons();
  engine.exciteAll(1.0);
  elBadge.textContent = 'Híbrido Total (Pêndulos + Órbitas + Partículas)';
});
for (const b of engineButtons) b.addEventListener('click', () => setSynthEngine(b.dataset.engine));

const midiBus = new MidiMpeBus({
  throttleHz: state.rateHz,
  onMidiInput: ({ strength }) => {
    engine.applyImpulse(strength);
    if (!elMonitor.hidden && elMonLast) elMonLast.textContent = `MIDI IN → Impulso (${Math.round(strength * 100)}%)`;
  },
  onFallbackMessage: (meta) => {
    workletNode?.port.postMessage(meta);
    msgCountWindow += 1;
    if (!elMonitor.hidden && elMonLast) {
      elMonLast.textContent = `CH${meta.channel} · ${meta.type}${meta.note !== undefined ? ` #${meta.note}` : ''}${meta.value !== undefined ? ` (${Number(meta.value).toFixed(2)})` : ''}`;
    }
  },
  onStateChange: ({ available, outputs }) => {
    selMidiOut.replaceChildren();
    const fallbackOpt = document.createElement('option');
    fallbackOpt.value = '';
    fallbackOpt.textContent = 'Synth Interno (3 Motores)';
    selMidiOut.appendChild(fallbackOpt);
    for (const o of outputs) {
      const opt = document.createElement('option');
      opt.value = o.id;
      opt.textContent = o.name;
      selMidiOut.appendChild(opt);
    }
    elBadge.textContent = available && outputs.length > 0 ? `MIDI: ${outputs.length} porta(s)` : 'Synth Interno';
  }
});

midiBus.init();

function triggerWavSample(exactMidi, velocity) {
  if (!audioCtx || audioCtx.state !== 'running' || !sampleBuffer) return;
  const src = audioCtx.createBufferSource();
  const gain = audioCtx.createGain();
  src.buffer = sampleBuffer;
  if (Array.isArray(state.customTuningTable) && state.customTuningTable.length === 128) {
    const idx = Math.max(0, Math.min(127, Math.round(exactMidi)));
    const baseIdx = Math.max(0, Math.min(127, Math.round(sampleBaseMidi)));
    src.playbackRate.value = Math.max(0.125, Math.min(8, state.customTuningTable[idx] / Math.max(20, state.customTuningTable[baseIdx])));
  } else {
    src.playbackRate.value = Math.pow(2, (exactMidi - sampleBaseMidi) / 12);
  }
  gain.gain.value = Math.max(0.08, Math.min(0.65, velocity * 0.55));
  src.connect(gain);
  gain.connect(audioCtx.destination);
  src.start();
}

function triggerMicrotonalNoteOn(voiceId, norm01, baseNote, velocity, nowMs) {
  const { midiNote, detuneSemis, bendNorm } = quantizeMicrotonalPitch(norm01, state.scale, baseNote, 48);
  midiBus.sendNoteOn(voiceId, midiNote, velocity);
  if (midiFileRec.recording && voiceId !== 'drone') {
    midiFileRec.recordNote(midiNote, Math.round(velocity * 127), 260, 0);
  }
  if (workletNode) {
    workletNode.port.postMessage({ type: 'noteOn', voiceId, note: midiNote, velocity, pan: (norm01 * 2 - 1) * 0.85 });
  }
  if (voiceId !== 'drone') triggerWavSample(midiNote + detuneSemis, velocity);
  if (Math.abs(bendNorm) > 1e-4) {
    midiBus.sendPitchBend(voiceId, bendNorm, nowMs + 100);
  }
  return midiNote;
}

function buildMatrixUI() {
  matrixRowsEl.replaceChildren();
  state.routes.forEach((route, idx) => {
    const row = document.createElement('div');
    row.className = 'matrix-row';

    const selSrc = document.createElement('select');
    selSrc.setAttribute('aria-label', `Fonte física ${idx + 1}`);
    for (const [val, label] of SOURCES) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = label;
      if (route.source === val) opt.selected = true;
      selSrc.appendChild(opt);
    }
    selSrc.addEventListener('change', () => { route.source = selSrc.value; });

    const selCurve = document.createElement('select');
    selCurve.setAttribute('aria-label', `Curva de transferência ${idx + 1}`);
    for (const [val, label] of TRANSFER_CURVES) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = label;
      if ((route.curve || 'linear') === val) opt.selected = true;
      selCurve.appendChild(opt);
    }
    selCurve.addEventListener('change', () => { route.curve = selCurve.value; });

    const selDst = document.createElement('select');
    selDst.setAttribute('aria-label', `Destino MIDI ${idx + 1}`);
    for (const [val, label] of DESTS) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = label;
      if (route.dest === val) opt.selected = true;
      selDst.appendChild(opt);
    }
    selDst.addEventListener('change', () => { route.dest = selDst.value; });

    row.append(selSrc, selCurve, selDst);
    matrixRowsEl.appendChild(row);
  });
}

async function ensureAudioRunning() {
  if (!audioCtx) {
    audioCtx = new AudioContext({ latencyHint: 'interactive' });
    await audioCtx.audioWorklet.addModule('./src/dsp/sayr-kinetix-processor.js');
    workletNode = new AudioWorkletNode(audioCtx, 'sayr-kinetix-processor', {
      numberOfOutputs: 1, outputChannelCount: [2]
    });
    const stageOut = binauralStage.attach(audioCtx, workletNode, audioCtx.destination);
    await masterRecorder.attach(audioCtx, stageOut);
    pushSynthParams();
    if (Array.isArray(state.customTuningTable) && state.customTuningTable.length === 128) {
      workletNode.port.postMessage({ type: 'setTuningTable', tableHz: state.customTuningTable });
    }
    triggerMicrotonalNoteOn('drone', 0.5, state.rootNote, 0.6, performance.now());
  }
  if (audioCtx.state !== 'running') await audioCtx.resume();
  btnAudio.textContent = 'Pausar Áudio';
}

async function toggleAudio() {
  if (!audioCtx || audioCtx.state !== 'running') {
    await ensureAudioRunning();
  } else {
    await audioCtx.suspend();
    btnAudio.textContent = 'Retomar Áudio';
  }
}

async function applyDemoPreset(presetId) {
  const preset = KINETIX_DEMO_PRESETS[presetId];
  if (!preset) return;
  await ensureAudioRunning();
  midiBus.sendAllNotesOff();
  if (preset.allLayers) { engine.enableAllLayers(); syncLayerButtons(); }
  else setScene(preset.scene);
  if (preset.synthEngine) setSynthEngine(preset.synthEngine);
  engine.forceFields = Array.isArray(preset.forceFields) ? preset.forceFields.map((f, i) => ({ id: 'ffp' + i, ...f })) : [];
  engine.gravity = preset.gravity;
  rngGrav.value = String(preset.gravity);
  valGrav.textContent = preset.gravity.toFixed(2);

  state.scale = preset.scale;
  selScale.value = preset.scale;
  state.slew = preset.slew;
  rngSlew.value = String(preset.slew);
  valSlew.textContent = preset.slew.toFixed(2);
  state.rateHz = preset.rateHz;
  rngRate.value = String(preset.rateHz);
  valRate.textContent = `${preset.rateHz} Hz`;
  midiBus.setThrottleHz(preset.rateHz);

  engine.zones = preset.zones.map((z) => ({ ...z }));
  syncZoneCountBadge();
  state.routes = preset.routes.map((r) => ({ ...r }));
  buildMatrixUI();
  engine.applyImpulse(0.95);
  triggerMicrotonalNoteOn('drone', 0.5, state.rootNote, 0.6, performance.now());
  elBadge.textContent = `Demo: ${preset.scene}`;
  syncChannel?.postMessage({ source: APP_SLUG, type: 'preset', presetId });
}

function tick(nowMs) {
  const dt = (nowMs - lastFrameMs) / 1000;
  lastFrameMs = nowMs;

  const pulseIntervalMs = 60000 / Math.max(15, state.pulseBpm);
  if (state.autoImpulse && nowMs - lastAutoImpulseMs >= pulseIntervalMs) {
    lastAutoImpulseMs = nowMs;
    engine.exciteAll(0.85);
  }
  const { metrics, points, zoneEvents } = engine.step(dt);
  canvasView.draw(points, metrics);

  const alpha = 1 - state.slew * 0.9;
  for (const key of Object.keys(metrics)) {
    state.smoothed[key] += (metrics[key] - state.smoothed[key]) * alpha;
  }
  if (cvBroadcastOn) {
    syncBridge.sendCV({
      x: state.smoothed.x,
      y: state.smoothed.y,
      energy: state.smoothed.kineticEnergy,
      speed: state.smoothed.speed
    });
  }

  for (const ev of zoneEvents) {
    if (ev.type === 'enter') {
      ev.zone.lastMidiNote = triggerMicrotonalNoteOn(ev.zone.id, state.smoothed.x, state.rootNote + ev.zone.noteOffset, 0.78, nowMs);
    } else {
      midiBus.sendNoteOff(ev.zone.id, ev.zone.lastMidiNote ?? (state.rootNote + ev.zone.noteOffset));
    }
  }

  state.routes.forEach((route, idx) => {
    const raw = state.smoothed[route.source] ?? 0;
    const val = applyTransferCurve(raw, route.curve || 'linear');
    if (modMeterEls[idx]) {
      modMeterEls[idx].textContent = `${route.source} → ${route.dest}: ${Math.round(val * 100)}%`;
    }
    if (route.dest === 'pitchBend') midiBus.sendPitchBend('drone', val * 2 - 1, nowMs);
    else if (route.dest === 'cc74') midiBus.sendSlide('drone', val, nowMs);
    else if (route.dest === 'pressure') midiBus.sendChannelPressure('drone', val, nowMs);
    else if (route.dest === 'cc1') midiBus.sendCC('drone', 1, val, nowMs);
    else if (route.dest === 'note' && metrics.collision > 0.25 && nowMs - lastCollisionNoteMs > 160) {
      lastCollisionNoteMs = nowMs;
      const n = triggerMicrotonalNoteOn('col', state.smoothed.y, state.rootNote + 4, Math.min(1, metrics.collision + 0.25), nowMs);
      setTimeout(() => midiBus.sendNoteOff('col', n), 140);
    }
  });

  if (nowMs - lastMonitorTickMs >= 1000) {
    if (!elMonitor.hidden && elMonRate) elMonRate.textContent = `${msgCountWindow} msg/s`;
    msgCountWindow = 0;
    lastMonitorTickMs = nowMs;
  }

  requestAnimationFrame(tick);
}

btnAudio.addEventListener('click', toggleAudio);
btnPanic.addEventListener('click', () => {
  midiBus.sendAllNotesOff();
  elBadge.textContent = 'Panic: All Notes Off';
});
btnImpulse.addEventListener('click', () => engine.applyImpulse(1.0));
btnExciteAll?.addEventListener('click', () => {
  engine.exciteAll(1.25);
  elBadge.textContent = 'Excitação Simultânea';
});
btnAutoImpulse?.addEventListener('click', () => {
  state.autoImpulse = !state.autoImpulse;
  btnAutoImpulse.classList.toggle('is-active', state.autoImpulse);
  btnAutoImpulse.setAttribute('aria-pressed', String(state.autoImpulse));
  if (state.autoImpulse) { lastAutoImpulseMs = performance.now(); engine.exciteAll(0.85); }
});
selDemoPreset.addEventListener('change', () => {
  if (selDemoPreset.value) applyDemoPreset(selDemoPreset.value);
});
btnReset.addEventListener('click', () => {
  engine.resetActiveLayers();
  syncLayerButtons();
});
btnRandMatrix?.addEventListener('click', () => {
  const srcs = SOURCES.map((s) => s[0]);
  const curves = TRANSFER_CURVES.map((c) => c[0]);
  const dsts = DESTS.map((d) => d[0]);
  state.routes = [0, 1, 2, 3].map((i) => ({
    source: srcs[Math.floor(Math.random() * srcs.length)],
    curve: curves[Math.floor(Math.random() * curves.length)],
    dest: i === 3 ? 'note' : dsts[i % (dsts.length - 1)]
  }));
  buildMatrixUI();
  elBadge.textContent = 'Matriz aleatorizada';
});

rngCutoff?.addEventListener('input', () => {
  state.cutoffHz = Number(rngCutoff.value) || 3600;
  if (valCutoff) valCutoff.textContent = state.cutoffHz >= 1000 ? `${(state.cutoffHz / 1000).toFixed(1)} kHz` : `${state.cutoffHz} Hz`;
  pushSynthParams();
});
rngReso?.addEventListener('input', () => {
  const pct = Number(rngReso.value) || 28;
  state.resonance = pct / 100;
  if (valReso) valReso.textContent = `${pct}%`;
  pushSynthParams();
});
rngAttack?.addEventListener('input', () => {
  const ms = Number(rngAttack.value) || 25;
  state.attackSec = ms / 1000;
  if (valAttack) valAttack.textContent = `${ms} ms`;
  pushSynthParams();
});
rngRelease?.addEventListener('input', () => {
  state.releaseSec = Number(rngRelease.value) || 0.45;
  if (valRelease) valRelease.textContent = `${state.releaseSec.toFixed(2)}s`;
  pushSynthParams();
});
rngDelay?.addEventListener('input', () => {
  const pct = Number(rngDelay.value) || 0;
  state.delayMix = pct / 100;
  if (valDelay) valDelay.textContent = `${pct}%`;
  pushSynthParams();
});

selKinetixSample?.addEventListener('change', async () => {
  const val = selKinetixSample.value;
  if (!val) { sampleBuffer = null; elBadge.textContent = 'Sampler WAV desligado'; return; }
  const [file, base] = val.split(':');
  try {
    await ensureAudioRunning();
    const res = await fetch(`./assets/samples/${file}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    sampleBuffer = await audioCtx.decodeAudioData(await res.arrayBuffer());
    sampleBaseMidi = Number(base) || 48;
    triggerWavSample(state.rootNote, 0.75);
    elBadge.textContent = `Sampler WAV: ${file}`;
  } catch {
    elBadge.textContent = 'Erro ao carregar WAV';
  }
});
selMidiOut.addEventListener('change', () => midiBus.selectOutput(selMidiOut.value));
selScale.addEventListener('change', () => { state.scale = selScale.value; });
selRoot.addEventListener('change', () => { state.rootNote = Number(selRoot.value) || 48; });
rngDamp.addEventListener('input', () => {
  const pct = Number(rngDamp.value);
  engine.damping = 1 - (pct / 100) * 0.012;
  valDamp.textContent = `${pct}%`;
});

window.addEventListener('keydown', (ev) => {
  if (['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(document.activeElement?.tagName)) return;
  if (ev.code === 'Space') { ev.preventDefault(); toggleAudio(); }
  else if (ev.key.toLowerCase() === 'i') engine.applyImpulse(1.0);
  else if (ev.key.toLowerCase() === 'p') { midiBus.sendAllNotesOff(); elBadge.textContent = 'Panic: All Notes Off'; }
});

btnClearZones?.addEventListener('click', () => {
  engine.setZoneCount(0);
  syncZoneCountBadge();
  elBadge.textContent = 'Zonas limpas';
});

btnZoneDec?.addEventListener('click', () => {
  const next = engine.setZoneCount(Math.max(0, engine.zones.length - 1));
  syncZoneCountBadge();
  elBadge.textContent = `Zonas tonais: ${next}`;
});

btnZoneInc?.addEventListener('click', () => {
  const next = engine.setZoneCount(Math.min(12, engine.zones.length + 1));
  syncZoneCountBadge();
  elBadge.textContent = `Zonas tonais: ${next}`;
});

rngPulseBpm?.addEventListener('input', () => {
  state.pulseBpm = Number(rngPulseBpm.value) || 25;
  if (valPulseBpm) valPulseBpm.textContent = `${state.pulseBpm} BPM`;
});

btnEditZones.addEventListener('click', () => {
  state.editZones = !state.editZones;
  btnEditZones.classList.toggle('is-active', state.editZones);
  btnEditZones.setAttribute('aria-pressed', String(state.editZones));
  elBadge.textContent = state.editZones ? 'Clique: criar/arrastar · 2x: apagar' : 'Synth Interno';
});

btnMonitorToggle.addEventListener('click', () => {
  const nextHidden = !elMonitor.hidden;
  elMonitor.hidden = nextHidden;
  btnMonitorToggle.classList.toggle('is-active', !nextHidden);
  btnMonitorToggle.setAttribute('aria-expanded', String(!nextHidden));
});

rngGrav.addEventListener('input', () => { engine.gravity = Number(rngGrav.value); valGrav.textContent = engine.gravity.toFixed(2); });
rngSlew.addEventListener('input', () => { state.slew = Number(rngSlew.value); valSlew.textContent = state.slew.toFixed(2); });
rngRate.addEventListener('input', () => { state.rateHz = Number(rngRate.value); valRate.textContent = `${state.rateHz} Hz`; midiBus.setThrottleHz(state.rateHz); });

btnExport.addEventListener('click', () => {
  const patch = {
    schema: 'sayrpack/v3',
    app: APP_SLUG,
    version: '1.0.0',
    scene: engine.scene,
    synthEngine: state.synthEngine,
    cutoffHz: state.cutoffHz,
    resonance: state.resonance,
    attackSec: state.attackSec,
    releaseSec: state.releaseSec,
    delayMix: state.delayMix,
    gravity: engine.gravity,
    damping: engine.damping,
    scale: state.scale,
    rootNote: state.rootNote,
    slew: state.slew,
    rateHz: state.rateHz,
    zones: engine.zones.map(({ x, y, r, noteOffset }) => ({ x, y, r, noteOffset })),
    routes: state.routes
  };
  triggerBlobDownload(new Blob([JSON.stringify(patch, null, 2)], { type: 'application/json' }), 'sayr-kinetix-patch.sayrpack');
});

inpPatch.addEventListener('change', async (ev) => {
  const file = ev.target.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    if (parsed.scene) setScene(parsed.scene);
    if (parsed.synthEngine) setSynthEngine(parsed.synthEngine);
    if (typeof parsed.gravity === 'number') { engine.gravity = parsed.gravity; rngGrav.value = String(parsed.gravity); valGrav.textContent = parsed.gravity.toFixed(2); }
    if (parsed.scale && SCALES[parsed.scale]) { state.scale = parsed.scale; selScale.value = parsed.scale; }
    if (typeof parsed.rootNote === 'number') { state.rootNote = parsed.rootNote; selRoot.value = String(parsed.rootNote); }
    if (typeof parsed.damping === 'number') { engine.damping = parsed.damping; const pct = Math.round(((1 - parsed.damping) / 0.012) * 100); rngDamp.value = String(Math.max(0, Math.min(100, pct))); valDamp.textContent = `${rngDamp.value}%`; }
    if (typeof parsed.slew === 'number') { state.slew = parsed.slew; rngSlew.value = String(parsed.slew); valSlew.textContent = parsed.slew.toFixed(2); }
    if (typeof parsed.rateHz === 'number') { state.rateHz = parsed.rateHz; rngRate.value = String(parsed.rateHz); valRate.textContent = `${parsed.rateHz} Hz`; midiBus.setThrottleHz(parsed.rateHz); }
    if (Array.isArray(parsed.zones) && parsed.zones.length > 0) {
      engine.zones = parsed.zones.map((z, i) => ({ id: `z${i + 1}`, x: z.x, y: z.y, r: z.r || 0.15, active: false, noteOffset: z.noteOffset || 0 }));
      syncZoneCountBadge();
    }
    if (Array.isArray(parsed.routes) && parsed.routes.length > 0) { state.routes = parsed.routes.slice(0, 4); buildMatrixUI(); }
  } catch {
    elBadge.textContent = 'Patch inválido';
  }
  inpPatch.value = '';
});

const SESSION_KEY = 'sayr-kinetix:session:v1';
let saveSessionTimer = null;
function scheduleSaveSession() {
  clearTimeout(saveSessionTimer);
  saveSessionTimer = setTimeout(() => {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify({
        scene: engine.scene, synthEngine: state.synthEngine, cutoffHz: state.cutoffHz,
        resonance: state.resonance, attackSec: state.attackSec, releaseSec: state.releaseSec, delayMix: state.delayMix,
        gravity: engine.gravity, damping: engine.damping,
        scale: state.scale, rootNote: state.rootNote, slew: state.slew,
        rateHz: state.rateHz, pulseBpm: state.pulseBpm, routes: state.routes
      }));
    } catch { /* ignore */ }
  }, 300);
}
try {
  const raw = localStorage.getItem(SESSION_KEY);
  if (raw) {
    const s = JSON.parse(raw);
    if (s.scene) setScene(s.scene);
    if (s.synthEngine) setSynthEngine(s.synthEngine);
    if (typeof s.cutoffHz === 'number' && rngCutoff) { state.cutoffHz = s.cutoffHz; rngCutoff.value = String(s.cutoffHz); valCutoff.textContent = s.cutoffHz >= 1000 ? `${(s.cutoffHz / 1000).toFixed(1)} kHz` : `${s.cutoffHz} Hz`; }
    if (typeof s.resonance === 'number' && rngReso) { state.resonance = s.resonance; rngReso.value = String(Math.round(s.resonance * 100)); valReso.textContent = `${Math.round(s.resonance * 100)}%`; }
    if (typeof s.attackSec === 'number' && rngAttack) { state.attackSec = s.attackSec; rngAttack.value = String(Math.round(s.attackSec * 1000)); valAttack.textContent = `${Math.round(s.attackSec * 1000)} ms`; }
    if (typeof s.delayMix === 'number' && rngDelay) { state.delayMix = s.delayMix; rngDelay.value = String(Math.round(s.delayMix * 100)); valDelay.textContent = `${Math.round(s.delayMix * 100)}%`; }
    if (typeof s.gravity === 'number') { engine.gravity = s.gravity; rngGrav.value = String(s.gravity); valGrav.textContent = s.gravity.toFixed(2); }
    if (typeof s.damping === 'number') { engine.damping = s.damping; const pct = Math.round(((1 - s.damping) / 0.012) * 100); rngDamp.value = String(Math.max(0, Math.min(100, pct))); valDamp.textContent = `${rngDamp.value}%`; }
    if (s.scale && SCALES[s.scale]) { state.scale = s.scale; selScale.value = s.scale; }
    if (typeof s.rootNote === 'number') { state.rootNote = s.rootNote; selRoot.value = String(s.rootNote); }
    if (typeof s.slew === 'number') { state.slew = s.slew; rngSlew.value = String(s.slew); valSlew.textContent = s.slew.toFixed(2); }
    if (typeof s.rateHz === 'number') { state.rateHz = s.rateHz; rngRate.value = String(s.rateHz); valRate.textContent = `${s.rateHz} Hz`; midiBus.setThrottleHz(s.rateHz); }
    if (typeof s.pulseBpm === 'number' && rngPulseBpm) { state.pulseBpm = s.pulseBpm; rngPulseBpm.value = String(s.pulseBpm); if (valPulseBpm) valPulseBpm.textContent = `${s.pulseBpm} BPM`; }
    if (typeof s.releaseSec === 'number' && rngRelease) { state.releaseSec = s.releaseSec; rngRelease.value = String(s.releaseSec); if (valRelease) valRelease.textContent = `${s.releaseSec.toFixed(2)}s`; }
    if (Array.isArray(s.routes) && s.routes.length > 0) state.routes = s.routes.slice(0, 4);
  }
} catch { /* ignore */ }
document.getElementById('controls-panel')?.addEventListener('input', scheduleSaveSession);
document.getElementById('controls-panel')?.addEventListener('change', scheduleSaveSession);
buildMatrixUI();
requestAnimationFrame(tick);
console.info(`[${APP_SLUG}] v1.0.0 standalone pronto.`);

initSayrShell();
syncLayerButtons();
syncZoneCountBadge();

// v1.4.0 Customizable Pendulums, Links (Desdobramentos), Orbits & Particles (additive layer blend)
const popBindings = [
  ['rng-pend-count', 'val-pend-count', 'pendulumCount', 'pendulum'],
  ['rng-pend-links', 'val-pend-links', 'pendulumLinks', 'pendulum'],
  ['rng-orbit-count', 'val-orbit-count', 'orbitCount', 'orbit'],
  ['rng-part-count', 'val-part-count', 'particleCount', 'particles']
];
for (const [rngId, valId, key, targetLayer] of popBindings) {
  const inp = document.getElementById(rngId);
  const out = document.getElementById(valId);
  inp?.addEventListener('input', () => {
    const v = Number(inp.value);
    if (out) out.textContent = String(v);
    engine.toggleLayer(targetLayer, true);
    syncLayerButtons();
    engine.setPopulation({ [key]: v });
  });
}

// v2.0.0 Force Fields + Studio Performance Bar (Live WAV, Live .MID, CV Broadcast, Cenas A-D, MIDI Learn)
document.getElementById('btn-ff-attractor')?.addEventListener('click', () => {
  engine.addForceField('attractor');
  elBadge.textContent = `Atrator adicionado (${engine.forceFields.length})`;
});
document.getElementById('btn-ff-repulsor')?.addEventListener('click', () => {
  engine.addForceField('repulsor');
  elBadge.textContent = `Repulsor adicionado (${engine.forceFields.length})`;
});
document.getElementById('btn-ff-vortex')?.addEventListener('click', () => {
  engine.addForceField('vortex');
  elBadge.textContent = `Vórtice adicionado (${engine.forceFields.length})`;
});
document.getElementById('btn-ff-clear')?.addEventListener('click', () => {
  engine.clearForceFields();
  elBadge.textContent = 'Campos de força limpos';
});

mountStudioPerformanceBar({
  appSlug: APP_SLUG,
  onStatus: (txt) => { elBadge.textContent = txt; },
  captureSnapshot: () => ({
    gravity: engine.gravity,
    damping: engine.damping,
    slew: state.slew,
    cutoffHz: state.cutoffHz,
    resonance: state.resonance,
    delayMix: state.delayMix,
    releaseSec: state.releaseSec,
    pulseBpm: state.pulseBpm
  }),
  applySnapshot: (snap) => {
    if (typeof snap.gravity === 'number') { engine.gravity = snap.gravity; rngGrav.value = String(snap.gravity); valGrav.textContent = snap.gravity.toFixed(2); }
    if (typeof snap.damping === 'number') { engine.damping = snap.damping; }
    if (typeof snap.slew === 'number') { state.slew = snap.slew; rngSlew.value = String(snap.slew); valSlew.textContent = snap.slew.toFixed(2); }
    if (typeof snap.cutoffHz === 'number' && rngCutoff) { state.cutoffHz = snap.cutoffHz; rngCutoff.value = String(snap.cutoffHz); valCutoff.textContent = snap.cutoffHz >= 1000 ? `${(snap.cutoffHz / 1000).toFixed(1)} kHz` : `${Math.round(snap.cutoffHz)} Hz`; }
    if (typeof snap.resonance === 'number' && rngReso) { state.resonance = snap.resonance; rngReso.value = String(Math.round(snap.resonance * 100)); valReso.textContent = `${Math.round(snap.resonance * 100)}%`; }
    if (typeof snap.delayMix === 'number' && rngDelay) { state.delayMix = snap.delayMix; rngDelay.value = String(Math.round(snap.delayMix * 100)); valDelay.textContent = `${Math.round(snap.delayMix * 100)}%`; }
    if (typeof snap.releaseSec === 'number' && rngRelease) { state.releaseSec = snap.releaseSec; rngRelease.value = String(snap.releaseSec); valRelease.textContent = `${snap.releaseSec.toFixed(2)}s`; }
    pushSynthParams();
  },
  onToggleRecordWav: async () => {
    await ensureAudioRunning();
    if (!masterRecorder.recording) {
      masterRecorder.start();
      elBadge.textContent = '● Gravando WAV 24-bit…';
      return true;
    }
    await masterRecorder.stop(true);
    elBadge.textContent = 'WAV 24-bit exportado';
    return false;
  },
  onToggleCvLink: (on) => {
    cvBroadcastOn = on;
    elBadge.textContent = on ? 'Transmitindo CV → Tape/Body/Optic' : 'Link CV desligado';
  },
  extraButtons: [
    {
      id: 'btn-rec-mid',
      label: '● Gravar .MID',
      onClick: async (btn) => {
        if (!midiFileRec.recording) {
          midiFileRec.start();
          btn.textContent = '■ Baixar .MID';
          elBadge.textContent = '● Gravando performance MIDI…';
          return true;
        }
        const bytes = midiFileRec.stopAndEncode();
        triggerBlobDownload(new Blob([bytes], { type: 'audio/midi' }), 'sayr-kinetix-performance.mid');
        btn.textContent = '● Gravar .MID';
        elBadge.textContent = '.MID exportado (SMF Type-0)';
        return false;
      }
    }
  ]
});


// ── Onda 4: Live In (Envelope → Impulso Físico), Binaural 3D HRTF, SFZ/.sayrinst e Sync de Suite ──
mountWave4SuiteBridge({
  appSlug: APP_SLUG,
  liveInLabel: '🎙 Mic→Impulso',
  sfzLabel: '📦 SFZ/.sayrinst',
  onToggleLiveIn: async (btn) => {
    try {
      await ensureAudioRunning();
      if (!liveInput.active) {
        await liveInput.start(audioCtx);
        btn.textContent = '■ Mic Ativo';
        elBadge.textContent = 'Mic/Oud excitando a física ao vivo…';
        const poll = () => {
          if (!liveInput.active) return;
          const rms = liveInput.getRmsLevel();
          const now = performance.now();
          if (rms > 0.06 && now - lastLiveOnsetMs > 160) {
            lastLiveOnsetMs = now;
            const boost = Math.min(2.2, 0.7 + rms * 5.0);
            if (typeof engine.exciteAll === 'function') engine.exciteAll(boost);
          }
          liveInRaf = requestAnimationFrame(poll);
        };
        liveInRaf = requestAnimationFrame(poll);
        return true;
      }
      if (liveInRaf) cancelAnimationFrame(liveInRaf);
      liveInput.stop();
      btn.textContent = '🎙 Mic→Impulso';
      elBadge.textContent = 'Mic→Impulso desativado';
      return false;
    } catch (err) {
      liveInput.stop();
      elBadge.textContent = err?.message || 'Permissão de microfone recusada';
      return false;
    }
  },
  onToggleBinaural: async (enabled) => {
    await ensureAudioRunning();
    binauralStage.setEnabled(enabled);
    elBadge.textContent = enabled ? 'Binaural 3D HRTF ativo' : 'Binaural 3D desativado';
    return enabled;
  },
  onExportSfzStems: async () => {
    const sr = audioCtx ? audioCtx.sampleRate : 48000;
    const len = sr * 4;
    const left = new Float32Array(len);
    const right = new Float32Array(len);
    const rootHz = 440 * Math.pow(2, ((state.rootNote || 60) - 69) / 12);
    const ratios = [1, 1.5, 2.0, 2.5];
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const env = Math.exp(-t * 1.15) * Math.min(1, t * 40);
      let sL = 0;
      let sR = 0;
      for (let k = 0; k < ratios.length; k++) {
        const v = Math.sin(2 * Math.PI * rootHz * ratios[k] * t) * (0.28 / (k + 1));
        sL += v * (k % 2 === 0 ? 0.85 : 0.45);
        sR += v * (k % 2 === 0 ? 0.45 : 0.85);
      }
      left[i] = Math.tanh(sL * env * 1.3);
      right[i] = Math.tanh(sR * env * 1.3);
    }
    exportSfzBundle({
      appSlug: APP_SLUG,
      presetName: selDemoPreset?.value || 'kinetix-voice',
      channels: [left, right],
      sampleRate: sr,
      rootNote: state.rootNote || 60,
      loopMode: 'no_loop',
      metadata: { scale: state.scale, gravity: state.gravity }
    });
    elBadge.textContent = 'SFZ + WAV + .sayrinst exportados';
  },
  onClockTick: (msg) => {
    if (msg.beat && typeof engine.exciteAll === 'function' && msg.beat % 4 === 0) {
      engine.exciteAll(0.65);
    }
  },
  onMacroXY: (msg) => {
    if (typeof msg.x === 'number') {
      state.gravity = Number((0.15 + msg.x * 1.65).toFixed(2));
      if (engine.setGravity) engine.setGravity(state.gravity);
    }
    if (typeof msg.y === 'number' && Array.isArray(engine.forceFields)) {
      for (const ff of engine.forceFields) ff.strength = 0.25 + msg.y * 1.5;
    }
  },
  onBinauralUpdate: (msg) => {
    if (typeof msg.enabled === 'boolean') binauralStage.setEnabled(msg.enabled);
    binauralStage.setSpatial(msg);
  },
  onSetlistRecall: (cue) => {
    if (cue?.presetId && typeof applyDemoPreset === 'function') applyDemoPreset(cue.presetId);
  },
  onThemeSync: (themeId) => {
    document.documentElement.dataset.theme = themeId;
  },
  onTuningSync: (msg) => {
    if (Array.isArray(msg.tableHz) && msg.tableHz.length === 128) {
      state.customTuningTable = msg.tableHz;
      state.customTuningName = msg.name || 'Scala';
      workletNode?.port.postMessage({ type: 'setTuningTable', tableHz: msg.tableHz });
      elBadge.textContent = `Scala: ${state.customTuningName} (${msg.refHz || 440} Hz)`;
    }
  },
  onBleMidi: async (events) => {
    await ensureAudioRunning();
    for (const ev of events) {
      if (ev.kind === 'noteon') {
        const voiceId = `ble-${ev.note}`;
        workletNode?.port.postMessage({ type: 'noteOn', voiceId, note: ev.note, velocity: ev.velocity || 0.75, pan: ((ev.note % 12) / 11) * 1.4 - 0.7 });
        triggerWavSample(ev.note, ev.velocity || 0.75);
        engine.applyImpulse(Math.max(0.35, (ev.velocity || 0.7) * 0.95));
      } else if (ev.kind === 'noteoff') {
        workletNode?.port.postMessage({ type: 'noteOff', voiceId: `ble-${ev.note}` });
      } else if (ev.kind === 'cc' && (ev.cc === 1 || ev.cc === 74)) {
        state.cutoffHz = Math.round(350 + (ev.value || 0) * 9000);
        if (rngCutoff) rngCutoff.value = String(state.cutoffHz);
        pushSynthParams();
      } else if (ev.kind === 'pitchbend') {
        workletNode?.port.postMessage({ type: 'pitchBend', voiceId: 'drone', value: ev.value || 0 });
      }
    }
  }
});
