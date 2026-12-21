import { initSayrShell } from './ui/sayr-shell.js';
import { encodeWavArrayBufferFromChannels, triggerBlobDownload } from './core/wav-encoder.js';
import { MasterWavRecorder, SayrSyncBridge, mountStudioPerformanceBar } from './core/sayr-studio-bridge.js';
import { Binaural3DStage, LiveAudioInput, exportSfzBundle, mountWave4SuiteBridge } from './core/sayr-wave4-engine.js';
import {
  TAPE_DEMO_PRESETS,
  exportTapeSayrPack,
  parseTapeSayrPack,
  synthesizeDemoReelBuffer
} from './dsp/tape-demo-presets.js';
import { TapeCanvasRenderer } from './ui/tape-canvas.js';

const APP_SLUG = 'sayr-tape';
let MUSICAL_RATIOS = [-2, -1.5, -1, -0.75, -0.6667, -0.5, 0.5, 0.6667, 0.75, 1, 1.5, 2];
const syncBridge = new SayrSyncBridge(APP_SLUG);
const syncChannel = syncBridge.channel;
const masterRecorder = new MasterWavRecorder(APP_SLUG);
const binauralStage = new Binaural3DStage();
const liveInput = new LiveAudioInput();
let liveCaptureRecorder = null;
let lastExportedSamples = null;

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('[SW] Registro falhou:', err);
    });
  });
}

const state = {
  running: false,
  activeReel: 0,
  activeCount: 4,
  overdub: false,
  freeze: false,
  tapeStop: false,
  cascade: 0,
  crosstalk: 0,
  dualHeadOffset: 0,
  oxidize: 0,
  toneHz: 14000,
  micActive: false,
  bouncing: false,
  ratioLock: false,
  saturation: 1.35,
  wear: 0.28,
  customTuningTable: null,
  customTuningName: null,
  reels: [
    { lengthSec: 3.1, loopStart: 0, loopEnd: 1, speed: 1.0, feedback: 0.88, gain: 0.78, drift: 1.0, pan: -0.65, muted: false, solo: false },
    { lengthSec: 5.3, loopStart: 0, loopEnd: 1, speed: 1.0, feedback: 0.88, gain: 0.78, drift: 1.0, pan: -0.22, muted: false, solo: false },
    { lengthSec: 7.1, loopStart: 0, loopEnd: 1, speed: 1.0, feedback: 0.88, gain: 0.78, drift: 1.0, pan: 0.22, muted: false, solo: false },
    { lengthSec: 11.3, loopStart: 0, loopEnd: 1, speed: 1.0, feedback: 0.88, gain: 0.78, drift: 1.0, pan: 0.65, muted: false, solo: false },
    { lengthSec: 13.7, loopStart: 0, loopEnd: 1, speed: 1.0, feedback: 0.86, gain: 0.72, drift: 1.0, pan: -0.42, muted: false, solo: false },
    { lengthSec: 17.3, loopStart: 0, loopEnd: 1, speed: 0.75, feedback: 0.85, gain: 0.68, drift: 1.1, pan: 0.42, muted: false, solo: false },
    { lengthSec: 19.1, loopStart: 0, loopEnd: 1, speed: 1.5, feedback: 0.84, gain: 0.64, drift: 0.9, pan: -0.78, muted: false, solo: false },
    { lengthSec: 23.3, loopStart: 0, loopEnd: 1, speed: -0.5, feedback: 0.84, gain: 0.62, drift: 1.2, pan: 0.78, muted: false, solo: false }
  ],
  wavePeaks: [null, null, null, null],
  phases: [0, 0, 0, 0, 0, 0, 0, 0],
  levels: [0, 0, 0, 0]
};

let audioCtx = null;
let workletNode = null;
let micStream = null;
let micSource = null;
let hasAudioLoaded = false;

const elStatus = document.getElementById('status-pill');
const elVuFill = document.getElementById('vu-fill');
const btnAudio = document.getElementById('btn-audio-toggle');
const btnTapeStop = document.getElementById('btn-tape-stop');
const btnExport = document.getElementById('btn-export');
const btnExportStems = document.getElementById('btn-export-stems');
const btnExportPack = document.getElementById('btn-export-pack');
const inpSayrPack = document.getElementById('inp-sayrpack');
const selDemoPreset = document.getElementById('sel-demo-preset');
const selSampleWav = document.getElementById('sel-sample-wav');
const btnMute = document.getElementById('btn-mute');
const btnSolo = document.getElementById('btn-solo');
const btnReverse = document.getElementById('btn-reverse');
const btnOverdub = document.getElementById('btn-overdub');
const btnFreeze = document.getElementById('btn-freeze');
const btnSyncHeads = document.getElementById('btn-sync-heads');
const btnSeed = document.getElementById('btn-seed');
const btnMic = document.getElementById('btn-mic');
const btnResetMix = document.getElementById('btn-reset-mix');
const btnClearReel = document.getElementById('btn-clear-reel');
const btnSharePreset = document.getElementById('btn-share-preset');
const inpAudioFile = document.getElementById('inp-audio-file');
const selPrimePreset = document.getElementById('sel-prime-preset');
const selBounceMode = document.getElementById('sel-bounce-mode');
const chkRatioLock = document.getElementById('chk-ratio-lock');
const reelTabs = document.getElementById('reel-tabs');
const reelMixerGrid = document.getElementById('reel-mixer-grid');
const dropzone = document.getElementById('canvas-dropzone');

const rngLoopIn = document.getElementById('rng-loop-in');
const rngLoopOut = document.getElementById('rng-loop-out');
const rngLen = document.getElementById('rng-len');
const rngSpeed = document.getElementById('rng-speed');
const rngFb = document.getElementById('rng-fb');
const rngGain = document.getElementById('rng-gain');
const rngPan = document.getElementById('rng-pan');
const rngDrift = document.getElementById('rng-drift');
const rngSat = document.getElementById('rng-sat');
const rngWear = document.getElementById('rng-wear');
const rngCascade = document.getElementById('rng-cascade');
const rngTone = document.getElementById('rng-tone');

const valLoopIn = document.getElementById('val-loop-in');
const valLoopOut = document.getElementById('val-loop-out');
const valLen = document.getElementById('val-len');
const valSpeed = document.getElementById('val-speed');
const valFb = document.getElementById('val-fb');
const valGain = document.getElementById('val-gain');
const valPan = document.getElementById('val-pan');
const valDrift = document.getElementById('val-drift');
const valSat = document.getElementById('val-sat');
const valWear = document.getElementById('val-wear');
const valCascade = document.getElementById('val-cascade');
const valTone = document.getElementById('val-tone');

const stripRefs = [];

function setStatus(text) { if (elStatus) elStatus.textContent = text; }

function extractWavePeaks(samples, bins = 64) {
  const out = new Float32Array(bins);
  if (!samples || samples.length === 0) return out;
  const stride = Math.max(1, Math.floor(samples.length / bins));
  for (let b = 0; b < bins; b++) {
    let pk = 0;
    const start = b * stride;
    for (let k = 0; k < stride && start + k < samples.length; k++) {
      const a = Math.abs(samples[start + k]);
      if (a > pk) pk = a;
    }
    out[b] = pk;
  }
  return out;
}

function drawMiniWaveforms() {
  const cs = getComputedStyle(document.documentElement);
  const gold = (cs.getPropertyValue('--accent-gold') || '#dfb86c').trim();
  const compare = (cs.getPropertyValue('--accent-compare') || '#7bb8de').trim();
  const muted = (cs.getPropertyValue('--text-muted') || '#bfb3a3').trim();

  for (let i = 0; i < state.activeCount; i++) {
    const ref = stripRefs[i];
    if (!ref) continue;
    const cvs = ref.waveCanvas;
    const w = cvs.clientWidth || 120;
    const h = cvs.clientHeight || 30;
    if (cvs.width !== w || cvs.height !== h) { cvs.width = w; cvs.height = h; }
    const ctx = cvs.getContext('2d');
    ctx.clearRect(0, 0, w, h);

    const r = state.reels[i];
    // Loop In/Out shaded window
    const xIn = (r.loopStart ?? 0) * w;
    const xOut = (r.loopEnd ?? 1) * w;
    ctx.fillStyle = gold;
    ctx.globalAlpha = 0.14;
    ctx.fillRect(xIn, 0, Math.max(2, xOut - xIn), h);
    ctx.globalAlpha = 1;

    // Waveform bars
    const peaks = state.wavePeaks[i];
    if (peaks) {
      ctx.fillStyle = r.muted ? muted : (i === state.activeReel ? gold : compare);
      ctx.globalAlpha = r.muted ? 0.35 : 0.85;
      const bw = w / peaks.length;
      for (let b = 0; b < peaks.length; b++) {
        const bh = Math.max(2, peaks[b] * (h - 4));
        ctx.fillRect(b * bw, (h - bh) * 0.5, Math.max(1, bw - 0.8), bh);
      }
      ctx.globalAlpha = 1;
    }

    // Playhead line
    const phX = (state.phases[i] || 0) * w;
    ctx.fillStyle = gold;
    ctx.fillRect(phX - 1, 0, 2, h);

    // Mini VU fill
    ref.vuFill.style.width = `${Math.min(100, Math.round((state.levels[i] || 0) * 180))}%`;
  }
}

function buildMixerStrips() {
  if (!reelMixerGrid) return;
  reelMixerGrid.replaceChildren();
  stripRefs.length = 0;

  for (let i = 0; i < state.activeCount; i++) {
    const r = state.reels[i];
    const strip = document.createElement('div');
    strip.className = 'reel-strip' + (state.activeReel === i ? ' is-active' : '');
    strip.addEventListener('click', (ev) => {
      if (ev.target.tagName === 'BUTTON' || ev.target.tagName === 'INPUT') return;
      selectReel(i);
    });

    const head = document.createElement('div');
    head.className = 'reel-strip-head';
    const title = document.createElement('span');
    title.textContent = `R${i + 1} · ${r.lengthSec.toFixed(1)}s`;
    const vuTrack = document.createElement('div');
    vuTrack.className = 'vu-track';
    const vuFill = document.createElement('div');
    vuFill.className = 'vu-fill';
    vuTrack.appendChild(vuFill);
    head.append(title, vuTrack);

    const waveCanvas = document.createElement('canvas');
    waveCanvas.className = 'reel-strip-wave';

    const btns = document.createElement('div');
    btns.className = 'reel-strip-btns';

    const bMute = document.createElement('button');
    bMute.type = 'button';
    bMute.textContent = 'M';
    bMute.title = `Mute R${i + 1}`;
    bMute.classList.toggle('is-active', r.muted);
    bMute.addEventListener('click', () => {
      state.reels[i].muted = !state.reels[i].muted;
      workletNode?.port.postMessage({ type: 'setReelParam', reel: i, muted: state.reels[i].muted });
      syncControlsToActiveReel();
    });

    const bSolo = document.createElement('button');
    bSolo.type = 'button';
    bSolo.textContent = 'S';
    bSolo.title = `Solo R${i + 1}`;
    bSolo.classList.toggle('is-active', r.solo);
    bSolo.addEventListener('click', () => {
      state.reels[i].solo = !state.reels[i].solo;
      workletNode?.port.postMessage({ type: 'setReelParam', reel: i, solo: state.reels[i].solo });
      syncControlsToActiveReel();
    });

    const bRev = document.createElement('button');
    bRev.type = 'button';
    bRev.textContent = '⇄';
    bRev.title = `Reverso R${i + 1}`;
    bRev.classList.toggle('is-active', r.speed < 0);
    bRev.addEventListener('click', () => {
      state.reels[i].speed = state.reels[i].speed === 0 ? -1 : -state.reels[i].speed;
      workletNode?.port.postMessage({ type: 'setReelParam', reel: i, speed: state.reels[i].speed });
      syncControlsToActiveReel();
    });

    btns.append(bMute, bSolo, bRev);

    const faderGain = document.createElement('label');
    faderGain.className = 'reel-strip-fader';
    const gLbl = document.createElement('span');
    gLbl.textContent = 'Vol';
    const gInp = document.createElement('input');
    gInp.type = 'range'; gInp.min = '0'; gInp.max = '1.2'; gInp.step = '0.02'; gInp.value = String(r.gain);
    gInp.addEventListener('input', () => {
      state.reels[i].gain = Number(gInp.value);
      workletNode?.port.postMessage({ type: 'setReelParam', reel: i, gain: state.reels[i].gain });
      if (i === state.activeReel) syncControlsToActiveReel();
    });
    faderGain.append(gLbl, gInp);

    const faderSpd = document.createElement('label');
    faderSpd.className = 'reel-strip-fader';
    const sLbl = document.createElement('span');
    sLbl.textContent = 'Vel';
    const sInp = document.createElement('input');
    sInp.type = 'range'; sInp.min = '-2'; sInp.max = '2'; sInp.step = '0.05'; sInp.value = String(r.speed);
    sInp.addEventListener('input', () => {
      let v = Number(sInp.value);
      if (state.ratioLock) v = snapToMusicalRatio(v);
      state.reels[i].speed = v;
      workletNode?.port.postMessage({ type: 'setReelParam', reel: i, speed: v });
      if (i === state.activeReel) syncControlsToActiveReel();
    });
    faderSpd.append(sLbl, sInp);

    strip.append(head, waveCanvas, btns, faderGain, faderSpd);
    reelMixerGrid.appendChild(strip);
    stripRefs.push({ strip, title, vuFill, waveCanvas, bMute, bSolo, bRev, gInp, sInp });
  }
}

function syncMixerStrips() {
  for (let i = 0; i < state.activeCount; i++) {
    const ref = stripRefs[i];
    if (!ref) continue;
    const r = state.reels[i];
    ref.strip.classList.toggle('is-active', state.activeReel === i);
    ref.title.textContent = `R${i + 1} · ${r.lengthSec.toFixed(1)}s`;
    ref.bMute.classList.toggle('is-active', r.muted);
    ref.bSolo.classList.toggle('is-active', r.solo);
    ref.bRev.classList.toggle('is-active', r.speed < 0);
    ref.gInp.value = String(r.gain);
    ref.sInp.value = String(r.speed);
  }
}

function snapToMusicalRatio(v) {
  let best = MUSICAL_RATIOS[0];
  let bestDist = Infinity;
  for (const r of MUSICAL_RATIOS) {
    const d = Math.abs(v - r);
    if (d < bestDist) { bestDist = d; best = r; }
  }
  return best;
}

function buildReelTabs() {
  reelTabs.replaceChildren();
  for (let i = 0; i < state.activeCount; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = `R${i + 1}`;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', String(state.activeReel === i));
    if (state.activeReel === i) btn.classList.add('is-active');
    btn.addEventListener('click', () => selectReel(i));
    reelTabs.appendChild(btn);
  }
}

function selectReel(idx) {
  state.activeReel = idx;
  workletNode?.port.postMessage({ type: 'setGlobal', activeReel: idx });
  buildReelTabs();
  syncControlsToActiveReel();
}

function syncControlsToActiveReel() {
  const r = state.reels[state.activeReel];
  if (rngLoopIn && valLoopIn) {
    rngLoopIn.value = String(r.loopStart ?? 0);
    valLoopIn.textContent = `${Math.round((r.loopStart ?? 0) * 100)}%`;
  }
  if (rngLoopOut && valLoopOut) {
    rngLoopOut.value = String(r.loopEnd ?? 1);
    valLoopOut.textContent = `${Math.round((r.loopEnd ?? 1) * 100)}%`;
  }
  rngLen.value = String(r.lengthSec);
  valLen.textContent = r.lengthSec.toFixed(1);
  rngSpeed.value = String(r.speed);
  valSpeed.textContent = `${r.speed.toFixed(2)}x`;
  rngFb.value = String(r.feedback);
  valFb.textContent = `${Math.round(r.feedback * 100)}%`;
  rngGain.value = String(r.gain);
  valGain.textContent = `${Math.round(r.gain * 100)}%`;
  const pan = r.pan ?? 0;
  if (rngPan && valPan) {
    rngPan.value = String(pan);
    valPan.textContent = Math.abs(pan) < 0.05 ? 'C' : pan < 0 ? `L${Math.round(-pan * 100)}` : `R${Math.round(pan * 100)}`;
  }
  rngDrift.value = String(r.drift ?? 1);
  valDrift.textContent = `${(r.drift ?? 1).toFixed(2)}x`;
  rngSat.value = String(state.saturation);
  valSat.textContent = state.saturation.toFixed(2);
  rngWear.value = String(state.wear);
  valWear.textContent = `${Math.round(state.wear * 100)}%`;
  chkRatioLock.checked = state.ratioLock;

  btnMute.classList.toggle('is-active', r.muted);
  btnMute.setAttribute('aria-pressed', String(r.muted));
  btnSolo.classList.toggle('is-active', r.solo);
  btnSolo.setAttribute('aria-pressed', String(r.solo));
  btnReverse.classList.toggle('is-active', r.speed < 0);
  btnReverse.setAttribute('aria-pressed', String(r.speed < 0));
  if (btnFreeze) {
    btnFreeze.classList.toggle('is-active', state.freeze);
    btnFreeze.setAttribute('aria-pressed', String(state.freeze));
  }
  if (btnTapeStop) {
    btnTapeStop.classList.toggle('is-active', state.tapeStop);
    btnTapeStop.setAttribute('aria-pressed', String(state.tapeStop));
  }
  if (rngCascade && valCascade) {
    rngCascade.value = String(state.cascade);
    valCascade.textContent = `${Math.round(state.cascade * 100)}%`;
  }
  if (rngTone && valTone) {
    rngTone.value = String(state.toneHz);
    valTone.textContent = state.toneHz >= 1000 ? `${(state.toneHz / 1000).toFixed(1)} kHz` : `${state.toneHz} Hz`;
  }
  syncMixerStrips();
}

function pushAllStateToWorklet() {
  if (!workletNode) return;
  state.reels.forEach((r, idx) => {
    workletNode.port.postMessage({ type: 'setReelParam', reel: idx, ...r });
  });
  workletNode.port.postMessage({
    type: 'setGlobal',
    activeReel: state.activeReel,
    overdub: state.overdub,
    freeze: state.freeze,
    tapeStop: state.tapeStop,
    cascade: state.cascade,
    crosstalk: state.crosstalk,
    dualHeadOffset: state.dualHeadOffset,
    oxidize: state.oxidize,
    toneHz: state.toneHz,
    saturation: state.saturation,
    wear: state.wear,
    hysteresis: 0.1 + state.wear * 0.55,
    wowDepth: 0.001 + state.wear * 0.009
  });
}

async function ensureAudio() {
  try {
    if (!audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AudioCtx({ latencyHint: 'interactive' });
      await audioCtx.audioWorklet.addModule('./src/dsp/sayr-tape-processor.js');
      workletNode = new AudioWorkletNode(audioCtx, 'sayr-tape-processor', {
        numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2]
      });
      workletNode.port.onmessage = (ev) => {
        const msg = ev.data;
        if (msg?.type === 'telemetry') {
          state.phases = msg.phases;
          state.levels = msg.levels;
          if (elVuFill) elVuFill.style.width = `${Math.min(100, Math.round((msg.peak || 0) * 100))}%`;
          if (state.bouncing) setStatus(`Bounce ${msg.bounceSec.toFixed(1)}s`);
          drawMiniWaveforms();
        } else if (msg?.type === 'bounceComplete') {
          const ab = encodeWavArrayBufferFromChannels([msg.left, msg.right], msg.sampleRate, {
            bitDepth: 24, normalize: true, removeDcOffset: true
          });
          triggerBlobDownload(new Blob([ab], { type: 'audio/wav' }), 'sayr-tape-bounce.wav');
          state.bouncing = false;
          btnExport.textContent = 'Bounce WAV';
          btnExport.classList.remove('is-recording');
          setStatus('WAV exportado');
        } else if (msg?.type === 'stemsComplete') {
          msg.stems.forEach((stem, idx) => {
            const ab = encodeWavArrayBufferFromChannels([stem], msg.sampleRate, {
              bitDepth: 24, normalize: true, removeDcOffset: true
            });
            triggerBlobDownload(new Blob([ab], { type: 'audio/wav' }), `sayr-tape-stem-R${idx + 1}.wav`);
          });
          setStatus('4 Stems WAV exportados');
        } else if (msg?.type === 'reelBufferUpdated') {
          state.wavePeaks[msg.reel] = extractWavePeaks(msg.samples);
          drawMiniWaveforms();
          setStatus(`R${msg.reel + 1} recortado & permutado`);
        } else if (msg?.type === 'activeBufferExport') {
          lastExportedSamples = { samples: new Float32Array(msg.samples), sampleRate: msg.sampleRate, reel: msg.reel };
          if (window.__tapePendingSfz) {
            window.__tapePendingSfz = false;
            exportSfzBundle({ appSlug: APP_SLUG, presetName: selDemoPreset?.value || `reel-${msg.reel + 1}`, channels: [lastExportedSamples.samples, lastExportedSamples.samples], sampleRate: msg.sampleRate || 48000 });
            setStatus(`SFZ + WAV + .sayrinst exportados (R${msg.reel + 1})`);
          } else {
            syncBridge.sendAudioTransfer('sayr-body', msg.samples, msg.sampleRate, `Sayr Tape R${msg.reel + 1}`);
            setStatus(`R${msg.reel + 1} enviado ao Sayr Body`);
          }
        }
      };
      const stageOut = binauralStage.attach(audioCtx, workletNode, audioCtx.destination);
      await masterRecorder.attach(audioCtx, stageOut);
      pushAllStateToWorklet();
    }
    if (audioCtx.state !== 'running') await audioCtx.resume();
    state.running = true;
    btnAudio.textContent = 'Pausar Áudio';
    setStatus(hasAudioLoaded ? 'Ativo' : 'Carregando fitas…');
  } catch (err) {
    console.error('[sayr-tape] Erro de áudio:', err);
    setStatus('Erro de áudio: ' + (err?.message || 'ver console'));
    throw err;
  }
}

async function applyDemoPreset(presetId) {
  const preset = TAPE_DEMO_PRESETS[presetId];
  if (!preset) return;
  await ensureAudio();
  state.saturation = preset.saturation;
  state.wear = preset.wear;
  state.crosstalk = preset.crosstalk ?? 0;
  state.dualHeadOffset = preset.dualHeadOffset ?? 0;
  state.oxidize = preset.oxidize ?? 0;
  preset.reels.forEach((r, idx) => {
    state.reels[idx] = { loopStart: 0, loopEnd: 1, ...r };
  });
  syncControlsToActiveReel();
  syncV2Controls();
  pushAllStateToWorklet();

  const sr = audioCtx.sampleRate;
  preset.reels.forEach((r, idx) => {
    const buf = synthesizeDemoReelBuffer(r.lengthSec, preset.notes[idx], idx, sr);
    state.wavePeaks[idx] = extractWavePeaks(buf);
    workletNode.port.postMessage({ type: 'loadBuffer', reel: idx, samples: buf }, [buf.buffer]);
  });
  hasAudioLoaded = true;
  drawMiniWaveforms();
  setStatus(`Demo: ${presetId}`);
  syncChannel?.postMessage({ source: APP_SLUG, type: 'preset', presetId });
}

async function toggleAudio() {
  if (!audioCtx || audioCtx.state !== 'running') {
    await ensureAudio();
    if (!hasAudioLoaded) {
      await applyDemoPreset('polyrhythm-primes');
      if (selDemoPreset) selDemoPreset.value = 'polyrhythm-primes';
    }
  } else {
    await audioCtx.suspend();
    state.running = false;
    btnAudio.textContent = 'Retomar Áudio';
    setStatus('Pausado');
  }
}

async function toggleMic() {
  await ensureAudio();
  if (state.micActive) {
    micSource?.disconnect();
    micStream?.getTracks().forEach((t) => t.stop());
    micStream = null; micSource = null;
    state.micActive = false;
    btnMic.classList.remove('is-active');
    btnMic.setAttribute('aria-pressed', 'false');
    setStatus('Mic desligado');
    return;
  }
  try {
    micStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, autoGainControl: false, noiseSuppression: false }
    });
    micSource = audioCtx.createMediaStreamSource(micStream);
    micSource.connect(workletNode);
    state.micActive = true;
    btnMic.classList.add('is-active');
    btnMic.setAttribute('aria-pressed', 'true');
    setStatus('Mic conectado');
  } catch {
    setStatus('Mic indisponível');
  }
}

async function loadBundledSample(filename, targetReel = state.activeReel) {
  await ensureAudio();
  const res = await fetch(`./assets/samples/${filename}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const decoded = await audioCtx.decodeAudioData(await res.arrayBuffer());
  const mono = new Float32Array(decoded.length);
  const chCount = decoded.numberOfChannels;
  for (let ch = 0; ch < chCount; ch++) {
    const data = decoded.getChannelData(ch);
    for (let i = 0; i < decoded.length; i++) mono[i] += data[i] / chCount;
  }
  const lenSec = Math.min(30, Math.max(0.5, decoded.duration));
  state.reels[targetReel].lengthSec = Number(lenSec.toFixed(1));
  state.reels[targetReel].loopStart = 0;
  state.reels[targetReel].loopEnd = 1;
  state.wavePeaks[targetReel] = extractWavePeaks(mono);
  syncControlsToActiveReel();
  hasAudioLoaded = true;
  workletNode.port.postMessage({ type: 'loadBuffer', reel: targetReel, samples: mono }, [mono.buffer]);
  drawMiniWaveforms();
}

async function loadAudioFile(file) {
  if (!file) return;
  await ensureAudio();
  const ab = await file.arrayBuffer();
  const decoded = await audioCtx.decodeAudioData(ab);
  const mono = new Float32Array(decoded.length);
  const chCount = decoded.numberOfChannels;
  for (let ch = 0; ch < chCount; ch++) {
    const data = decoded.getChannelData(ch);
    for (let i = 0; i < decoded.length; i++) mono[i] += data[i] / chCount;
  }
  const lenSec = Math.min(30, Math.max(0.5, decoded.duration));
  state.reels[state.activeReel].lengthSec = Number(lenSec.toFixed(1));
  state.reels[state.activeReel].loopStart = 0;
  state.reels[state.activeReel].loopEnd = 1;
  state.wavePeaks[state.activeReel] = extractWavePeaks(mono);
  syncControlsToActiveReel();
  hasAudioLoaded = true;
  workletNode.port.postMessage({ type: 'loadBuffer', reel: state.activeReel, samples: mono }, [mono.buffer]);
  drawMiniWaveforms();
  setStatus(`Carregado em R${state.activeReel + 1}`);
}

function encodePresetHash() {
  const payload = {
    s: state.saturation,
    w: state.wear,
    r: state.reels.map((x) => [x.lengthSec, x.speed, x.feedback, x.gain, x.drift])
  };
  const b64 = btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `#s=${b64}`;
}

function loadPresetFromHash() {
  const hash = window.location.hash;
  if (!hash.startsWith('#s=')) return;
  try {
    const raw = hash.slice(3).replace(/-/g, '+').replace(/_/g, '/');
    const parsed = JSON.parse(atob(raw));
    if (typeof parsed.s === 'number') state.saturation = parsed.s;
    if (typeof parsed.w === 'number') state.wear = parsed.w;
    if (Array.isArray(parsed.r) && parsed.r.length === 4) {
      parsed.r.forEach((arr, i) => {
        state.reels[i].lengthSec = Number(arr[0]) || state.reels[i].lengthSec;
        state.reels[i].speed = Number(arr[1]) || 1;
        state.reels[i].feedback = Number(arr[2]) ?? 0.88;
        state.reels[i].gain = Number(arr[3]) ?? 0.78;
        state.reels[i].drift = Number(arr[4]) ?? 1.0;
      });
    }
  } catch { /* ignore */ }
}

btnAudio.addEventListener('click', toggleAudio);
btnTapeStop?.addEventListener('click', async () => {
  await ensureAudio();
  state.tapeStop = !state.tapeStop;
  btnTapeStop.classList.toggle('is-active', state.tapeStop);
  btnTapeStop.setAttribute('aria-pressed', String(state.tapeStop));
  workletNode?.port.postMessage({ type: 'setGlobal', tapeStop: state.tapeStop });
  setStatus(state.tapeStop ? 'Tape Stop (freio ativo)' : 'Ativo');
});

btnMic.addEventListener('click', toggleMic);
selDemoPreset.addEventListener('change', () => {
  if (selDemoPreset.value) applyDemoPreset(selDemoPreset.value);
});

selSampleWav?.addEventListener('change', async () => {
  const val = selSampleWav.value;
  if (!val) return;
  try {
    if (val === 'all') {
      const list = ['oud-phrase-d.wav', 'harmonic-chime.wav', 'perc-pulse-78.wav'];
      for (let i = 0; i < list.length; i++) await loadBundledSample(list[i], i);
      setStatus('3 amostras .WAV carregadas (R1–R3)');
    } else {
      await loadBundledSample(val, state.activeReel);
      setStatus(`WAV carregado em R${state.activeReel + 1}`);
    }
  } catch {
    setStatus('Falha ao carregar amostra .WAV');
  }
});

btnMute.addEventListener('click', () => {
  const r = state.reels[state.activeReel];
  r.muted = !r.muted;
  workletNode?.port.postMessage({ type: 'setReelParam', reel: state.activeReel, muted: r.muted });
  syncControlsToActiveReel();
});

btnSolo.addEventListener('click', () => {
  const r = state.reels[state.activeReel];
  r.solo = !r.solo;
  workletNode?.port.postMessage({ type: 'setReelParam', reel: state.activeReel, solo: r.solo });
  syncControlsToActiveReel();
});

btnReverse.addEventListener('click', () => {
  const r = state.reels[state.activeReel];
  r.speed = r.speed === 0 ? -1 : -r.speed;
  workletNode?.port.postMessage({ type: 'setReelParam', reel: state.activeReel, speed: r.speed });
  syncControlsToActiveReel();
});

btnOverdub.addEventListener('click', async () => {
  await ensureAudio();
  state.overdub = !state.overdub;
  btnOverdub.classList.toggle('is-recording', state.overdub);
  btnOverdub.setAttribute('aria-pressed', String(state.overdub));
  workletNode.port.postMessage({ type: 'setGlobal', overdub: state.overdub });
  setStatus(state.overdub ? `Overdub R${state.activeReel + 1}` : 'Ativo');
});

btnFreeze?.addEventListener('click', async () => {
  await ensureAudio();
  state.freeze = !state.freeze;
  btnFreeze.classList.toggle('is-active', state.freeze);
  btnFreeze.setAttribute('aria-pressed', String(state.freeze));
  workletNode.port.postMessage({ type: 'setGlobal', freeze: state.freeze });
  setStatus(state.freeze ? 'Freeze ativo (buffer protegido)' : 'Ativo');
});

btnSeed?.addEventListener('click', async () => {
  await ensureAudio();
  const r = state.reels[state.activeReel];
  const seedNotes = [146.83, 220.0, 293.66, 329.63];
  const buf = synthesizeDemoReelBuffer(r.lengthSec, seedNotes[state.activeReel], state.activeReel, audioCtx.sampleRate);
  state.wavePeaks[state.activeReel] = extractWavePeaks(buf);
  workletNode.port.postMessage({ type: 'loadBuffer', reel: state.activeReel, samples: buf }, [buf.buffer]);
  hasAudioLoaded = true;
  drawMiniWaveforms();
  setStatus(`R${state.activeReel + 1} semeado`);
});

btnSyncHeads?.addEventListener('click', () => {
  workletNode?.port.postMessage({ type: 'syncHeads' });
  setStatus('4 cabeçotes alinhados em fase');
});

btnResetMix?.addEventListener('click', () => {
  const defaultPans = [-0.65, -0.22, 0.22, 0.65];
  state.reels.forEach((r, i) => {
    r.speed = 1.0; r.gain = 0.78; r.feedback = 0.88; r.drift = 1.0;
    r.pan = defaultPans[i]; r.loopStart = 0; r.loopEnd = 1; r.muted = false; r.solo = false;
  });
  state.cascade = 0; state.toneHz = 14000; state.freeze = false; state.tapeStop = false;
  syncControlsToActiveReel();
  pushAllStateToWorklet();
  setStatus('Mix restaurado (buffers mantidos)');
});

btnClearReel.addEventListener('click', () => {
  state.wavePeaks[state.activeReel] = null;
  workletNode?.port.postMessage({ type: 'clearReel', reel: state.activeReel });
  drawMiniWaveforms();
  setStatus(`R${state.activeReel + 1} limpo`);
});

btnExport.addEventListener('click', async () => {
  await ensureAudio();
  if (!state.bouncing) {
    state.bouncing = true;
    btnExport.textContent = 'Parar & Salvar';
    btnExport.classList.add('is-recording');
    const mode = selBounceMode.value;
    const durationSec = mode === 'cycle'
      ? state.reels[state.activeReel].lengthSec / Math.max(0.25, Math.abs(state.reels[state.activeReel].speed))
      : mode === 'manual' ? 60 : Number(mode);
    workletNode.port.postMessage({ type: 'startBounce', durationSec });
  } else {
    workletNode.port.postMessage({ type: 'stopBounce' });
  }
});

btnExportStems.addEventListener('click', async () => {
  await ensureAudio();
  workletNode.port.postMessage({ type: 'exportStems' });
});

btnExportPack.addEventListener('click', () => {
  const pack = exportTapeSayrPack(state);
  triggerBlobDownload(
    new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' }),
    'sayr-tape-patch.sayrpack'
  );
  setStatus('.sayrpack salvo');
});

inpSayrPack.addEventListener('change', async () => {
  const file = inpSayrPack.files?.[0];
  if (!file) return;
  try {
    const parsed = parseTapeSayrPack(JSON.parse(await file.text()));
    state.saturation = parsed.saturation;
    state.wear = parsed.wear;
    state.ratioLock = parsed.ratioLock;
    state.reels = parsed.reels.map((r) => ({ loopStart: 0, loopEnd: 1, ...r }));
    syncControlsToActiveReel();
    pushAllStateToWorklet();
    setStatus('.sayrpack carregado');
  } catch {
    setStatus('.sayrpack inválido');
  } finally {
    inpSayrPack.value = '';
  }
});

btnSharePreset.addEventListener('click', async () => {
  window.history.replaceState(null, '', encodePresetHash());
  try { await navigator.clipboard.writeText(window.location.href); setStatus('Preset copiado'); }
  catch { setStatus('Hash atualizado'); }
});

inpAudioFile.addEventListener('change', (ev) => {
  const file = ev.target.files?.[0];
  if (file) loadAudioFile(file);
  inpAudioFile.value = '';
});

dropzone.addEventListener('dragover', (ev) => { ev.preventDefault(); dropzone.classList.add('is-dragover'); });
dropzone.addEventListener('dragleave', () => dropzone.classList.remove('is-dragover'));
dropzone.addEventListener('drop', (ev) => {
  ev.preventDefault();
  dropzone.classList.remove('is-dragover');
  const file = ev.dataTransfer?.files?.[0];
  if (file) loadAudioFile(file);
});

rngLoopIn?.addEventListener('input', () => {
  const r = state.reels[state.activeReel];
  r.loopStart = Math.min(Number(rngLoopIn.value), (r.loopEnd ?? 1) - 0.05);
  rngLoopIn.value = String(r.loopStart);
  if (valLoopIn) valLoopIn.textContent = `${Math.round(r.loopStart * 100)}%`;
  workletNode?.port.postMessage({ type: 'setReelParam', reel: state.activeReel, loopStart: r.loopStart });
  drawMiniWaveforms();
});

rngLoopOut?.addEventListener('input', () => {
  const r = state.reels[state.activeReel];
  r.loopEnd = Math.max(Number(rngLoopOut.value), (r.loopStart ?? 0) + 0.05);
  rngLoopOut.value = String(r.loopEnd);
  if (valLoopOut) valLoopOut.textContent = `${Math.round(r.loopEnd * 100)}%`;
  workletNode?.port.postMessage({ type: 'setReelParam', reel: state.activeReel, loopEnd: r.loopEnd });
  drawMiniWaveforms();
});

rngLen.addEventListener('input', () => {
  const v = Number(rngLen.value);
  state.reels[state.activeReel].lengthSec = v;
  valLen.textContent = v.toFixed(1);
  workletNode?.port.postMessage({ type: 'setReelParam', reel: state.activeReel, lengthSec: v });
  syncMixerStrips();
});

rngSpeed.addEventListener('input', () => {
  let v = Number(rngSpeed.value);
  if (state.ratioLock) v = snapToMusicalRatio(v);
  state.reels[state.activeReel].speed = v;
  rngSpeed.value = String(v);
  valSpeed.textContent = `${v.toFixed(2)}x`;
  btnReverse.classList.toggle('is-active', v < 0);
  workletNode?.port.postMessage({ type: 'setReelParam', reel: state.activeReel, speed: v });
  syncMixerStrips();
});

rngFb.addEventListener('input', () => {
  const v = Number(rngFb.value);
  state.reels[state.activeReel].feedback = v;
  valFb.textContent = `${Math.round(v * 100)}%`;
  workletNode?.port.postMessage({ type: 'setReelParam', reel: state.activeReel, feedback: v });
});

rngGain.addEventListener('input', () => {
  const v = Number(rngGain.value);
  state.reels[state.activeReel].gain = v;
  valGain.textContent = `${Math.round(v * 100)}%`;
  workletNode?.port.postMessage({ type: 'setReelParam', reel: state.activeReel, gain: v });
  syncMixerStrips();
});

rngPan?.addEventListener('input', () => {
  const v = Number(rngPan.value);
  state.reels[state.activeReel].pan = v;
  if (valPan) valPan.textContent = Math.abs(v) < 0.05 ? 'C' : v < 0 ? `L${Math.round(-v * 100)}` : `R${Math.round(v * 100)}`;
  workletNode?.port.postMessage({ type: 'setReelParam', reel: state.activeReel, pan: v });
});

rngCascade?.addEventListener('input', () => {
  state.cascade = Number(rngCascade.value);
  if (valCascade) valCascade.textContent = `${Math.round(state.cascade * 100)}%`;
  workletNode?.port.postMessage({ type: 'setGlobal', cascade: state.cascade });
});

rngTone?.addEventListener('input', () => {
  state.toneHz = Number(rngTone.value);
  if (valTone) valTone.textContent = state.toneHz >= 1000 ? `${(state.toneHz / 1000).toFixed(1)} kHz` : `${state.toneHz} Hz`;
  workletNode?.port.postMessage({ type: 'setGlobal', toneHz: state.toneHz });
});

rngDrift.addEventListener('input', () => {
  const v = Number(rngDrift.value);
  state.reels[state.activeReel].drift = v;
  valDrift.textContent = `${v.toFixed(2)}x`;
  workletNode?.port.postMessage({ type: 'setReelParam', reel: state.activeReel, drift: v });
});

rngSat.addEventListener('input', () => {
  state.saturation = Number(rngSat.value);
  valSat.textContent = state.saturation.toFixed(2);
  workletNode?.port.postMessage({ type: 'setGlobal', saturation: state.saturation });
});

rngWear.addEventListener('input', () => {
  state.wear = Number(rngWear.value);
  valWear.textContent = `${Math.round(state.wear * 100)}%`;
  workletNode?.port.postMessage({
    type: 'setGlobal',
    wear: state.wear,
    hysteresis: 0.1 + state.wear * 0.55,
    wowDepth: 0.001 + state.wear * 0.009
  });
});

selPrimePreset.addEventListener('change', () => {
  selPrimePreset.value.split(',').map(Number).forEach((len, idx) => {
    state.reels[idx].lengthSec = len;
    workletNode?.port.postMessage({ type: 'setReelParam', reel: idx, lengthSec: len });
  });
  syncControlsToActiveReel();
  setStatus('Razões primas aplicadas');
});

chkRatioLock.addEventListener('change', () => { state.ratioLock = chkRatioLock.checked; });

const SESSION_KEY = 'sayr-tape:session:v1';
let saveSessionTimer = null;
function scheduleSaveSession() {
  clearTimeout(saveSessionTimer);
  saveSessionTimer = setTimeout(() => {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify({
        saturation: state.saturation, wear: state.wear, cascade: state.cascade,
        toneHz: state.toneHz, ratioLock: state.ratioLock, reels: state.reels
      }));
    } catch { /* ignore */ }
  }, 300);
}
function loadSavedSession() {
  if (window.location.hash.startsWith('#s=')) return;
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return;
    const s = JSON.parse(raw);
    if (typeof s.saturation === 'number') state.saturation = s.saturation;
    if (typeof s.wear === 'number') state.wear = s.wear;
    if (typeof s.cascade === 'number') state.cascade = s.cascade;
    if (typeof s.toneHz === 'number') state.toneHz = s.toneHz;
    if (typeof s.ratioLock === 'boolean') state.ratioLock = s.ratioLock;
    if (Array.isArray(s.reels) && s.reels.length === 4) {
      state.reels = s.reels.map((r, i) => ({ ...state.reels[i], ...r }));
    }
  } catch { /* ignore */ }
}
document.getElementById('controls-panel')?.addEventListener('input', scheduleSaveSession);
document.getElementById('controls-panel')?.addEventListener('change', scheduleSaveSession);
loadSavedSession();
loadPresetFromHash();
buildMixerStrips();
buildReelTabs();
syncControlsToActiveReel();

window.addEventListener('keydown', (ev) => {
  if (/INPUT|SELECT|TEXTAREA|BUTTON/.test(document.activeElement?.tagName || '')) return;
  if (ev.code === 'Space') { ev.preventDefault(); toggleAudio(); }
  else if (['1', '2', '3', '4'].includes(ev.key)) selectReel(Number(ev.key) - 1);
  else if (ev.key.toLowerCase() === 'f') btnFreeze?.click();
  else if (ev.key.toLowerCase() === 'm') btnMute.click();
  else if (ev.key.toLowerCase() === 'b') btnTapeStop?.click();
});

const renderer = new TapeCanvasRenderer(
  document.getElementById('primary-canvas'),
  () => state,
  (idx) => selectReel(idx),
  (idx, phase) => {
    state.phases[idx] = phase;
    workletNode?.port.postMessage({ type: 'seekReel', reel: idx, phase });
  },
  (idx) => {
    state.reels[idx].muted = !state.reels[idx].muted;
    workletNode?.port.postMessage({ type: 'setReelParam', reel: idx, muted: state.reels[idx].muted });
    syncControlsToActiveReel();
  }
);
renderer.start();

console.info(`[${APP_SLUG}] v1.0.0 standalone pronto.`);

initSayrShell();

// v1.3.0 Customizable Orbit Count (1–8)
const btnOrbitDec = document.getElementById('btn-orbit-dec');
const btnOrbitInc = document.getElementById('btn-orbit-inc');
const valOrbitCount = document.getElementById('val-orbit-count');

function setOrbitCount(nextCount) {
  const clamped = Math.max(1, Math.min(8, nextCount));
  if (clamped === state.activeCount) return;
  state.activeCount = clamped;
  if (state.activeReel >= state.activeCount) state.activeReel = state.activeCount - 1;
  if (valOrbitCount) valOrbitCount.textContent = String(state.activeCount);
  if (reelMixerGrid) {
    reelMixerGrid.style.gridTemplateColumns = `repeat(${Math.min(4, state.activeCount)}, minmax(0, 1fr))`;
  }
  workletNode?.port.postMessage({ type: 'setGlobal', activeCount: state.activeCount, activeReel: state.activeReel });
  if (typeof buildReelTabs === 'function') buildReelTabs();
  if (typeof buildMixerStrips === 'function') {
    stripRefs.length = 0;
    reelMixerGrid.replaceChildren();
    buildMixerStrips();
  }
  if (typeof syncMixerStrips === 'function') syncMixerStrips();
  if (typeof syncControlsToActiveReel === 'function') syncControlsToActiveReel();
  setStatus(`${state.activeCount} órbita(s) ativa(s)`);
}
btnOrbitDec?.addEventListener('click', () => setOrbitCount(state.activeCount - 1));
btnOrbitInc?.addEventListener('click', () => setOrbitCount(state.activeCount + 1));

// v2.0.0 Alquimia da Fita (Crosstalk, Cânone, Oxidação, Splice) + Studio Bridge
const rngCrosstalk = document.getElementById('rng-crosstalk');
const valCrosstalk = document.getElementById('val-crosstalk');
const rngCanon = document.getElementById('rng-canon');
const valCanon = document.getElementById('val-canon');
const rngOxidize = document.getElementById('rng-oxidize');
const valOxidize = document.getElementById('val-oxidize');
const btnSplice = document.getElementById('btn-splice');

function syncV2Controls() {
  if (rngCrosstalk && valCrosstalk) {
    rngCrosstalk.value = String(state.crosstalk);
    valCrosstalk.textContent = `${Math.round(state.crosstalk * 100)}%`;
  }
  if (rngCanon && valCanon) {
    rngCanon.value = String(state.dualHeadOffset);
    valCanon.textContent = `${Math.round(state.dualHeadOffset * 200)}%`;
  }
  if (rngOxidize && valOxidize) {
    rngOxidize.value = String(state.oxidize);
    valOxidize.textContent = `${Math.round(state.oxidize * 100)}%`;
  }
}

rngCrosstalk?.addEventListener('input', () => {
  state.crosstalk = Number(rngCrosstalk.value);
  if (valCrosstalk) valCrosstalk.textContent = `${Math.round(state.crosstalk * 100)}%`;
  workletNode?.port.postMessage({ type: 'setGlobal', crosstalk: state.crosstalk });
});
rngCanon?.addEventListener('input', () => {
  state.dualHeadOffset = Number(rngCanon.value);
  if (valCanon) valCanon.textContent = `${Math.round(state.dualHeadOffset * 200)}%`;
  workletNode?.port.postMessage({ type: 'setGlobal', dualHeadOffset: state.dualHeadOffset });
});
rngOxidize?.addEventListener('input', () => {
  state.oxidize = Number(rngOxidize.value);
  if (valOxidize) valOxidize.textContent = `${Math.round(state.oxidize * 100)}%`;
  workletNode?.port.postMessage({ type: 'setGlobal', oxidize: state.oxidize });
});
btnSplice?.addEventListener('click', async () => {
  await ensureAudio();
  workletNode?.port.postMessage({ type: 'spliceReel', reel: state.activeReel, slices: 6 });
});
syncV2Controls();

syncBridge.onCV((cv) => {
  if (typeof cv.energy === 'number') {
    const targetSat = Math.max(0.5, Math.min(3.5, 1.0 + cv.energy * 2.1));
    state.saturation = targetSat;
    if (rngSat && valSat) { rngSat.value = String(targetSat); valSat.textContent = targetSat.toFixed(2); }
    workletNode?.port.postMessage({ type: 'setGlobal', saturation: targetSat });
  }
  if (typeof cv.x === 'number') {
    const r = state.reels[state.activeReel];
    if (r) {
      const targetDrift = Math.max(0.2, Math.min(2.0, 0.5 + cv.x * 1.4));
      r.drift = targetDrift;
      workletNode?.port.postMessage({ type: 'setReelParam', reel: state.activeReel, drift: targetDrift });
    }
  }
});

syncBridge.onAudioTransfer(async (msg) => {
  await ensureAudio();
  const samples = new Float32Array(msg.samples);
  const lenSec = Math.min(30, Math.max(0.5, samples.length / (msg.sampleRate || audioCtx.sampleRate)));
  state.reels[state.activeReel].lengthSec = Number(lenSec.toFixed(1));
  state.wavePeaks[state.activeReel] = extractWavePeaks(samples);
  workletNode.port.postMessage({ type: 'loadBuffer', reel: state.activeReel, samples }, [samples.buffer]);
  hasAudioLoaded = true;
  syncControlsToActiveReel();
  drawMiniWaveforms();
  setStatus(`Recebido em R${state.activeReel + 1}: ${msg.label || msg.source}`);
});

mountStudioPerformanceBar({
  appSlug: APP_SLUG,
  onStatus: setStatus,
  captureSnapshot: () => ({
    saturation: state.saturation,
    wear: state.wear,
    cascade: state.cascade,
    crosstalk: state.crosstalk,
    dualHeadOffset: state.dualHeadOffset,
    oxidize: state.oxidize,
    toneHz: state.toneHz,
    reels: state.reels.slice(0, state.activeCount).map((r) => ({ ...r }))
  }),
  applySnapshot: (snap) => {
    if (typeof snap.saturation === 'number') state.saturation = snap.saturation;
    if (typeof snap.wear === 'number') state.wear = snap.wear;
    if (typeof snap.cascade === 'number') state.cascade = snap.cascade;
    if (typeof snap.crosstalk === 'number') state.crosstalk = snap.crosstalk;
    if (typeof snap.dualHeadOffset === 'number') state.dualHeadOffset = snap.dualHeadOffset;
    if (typeof snap.oxidize === 'number') state.oxidize = snap.oxidize;
    if (typeof snap.toneHz === 'number') state.toneHz = snap.toneHz;
    if (Array.isArray(snap.reels)) {
      snap.reels.forEach((r, idx) => { if (state.reels[idx]) state.reels[idx] = { ...state.reels[idx], ...r }; });
    }
    syncControlsToActiveReel();
    syncV2Controls();
    pushAllStateToWorklet();
  },
  onToggleRecordWav: async () => {
    await ensureAudio();
    if (!masterRecorder.recording) {
      masterRecorder.start();
      setStatus('● Gravando WAV 24-bit…');
      return true;
    }
    await masterRecorder.stop(true);
    setStatus('WAV 24-bit exportado');
    return false;
  },
  onToggleCvLink: (on) => {
    syncBridge.setCvEnabled(on);
    setStatus(on ? 'Link CV ativo (escutando Kinetix/Studio)' : 'Link CV desligado');
  },
  sendAudioLabel: '↗ Enviar → Body',
  onSendAudio: async () => {
    await ensureAudio();
    workletNode?.port.postMessage({ type: 'requestActiveBuffer', reel: state.activeReel });
  }
});


// ── Onda 4: Live In (Oud/Mic → Rolo), Binaural 3D HRTF, SFZ/.sayrinst e Sync de Suite ──
mountWave4SuiteBridge({
  appSlug: APP_SLUG,
  liveInLabel: '🎙 Gravar Mic→Rolo',
  sfzLabel: '📦 SFZ/.sayrinst',
  onToggleLiveIn: async (btn) => {
    try {
      await ensureAudio();
      if (!liveInput.active) {
        await liveInput.start(audioCtx);
        if (!liveCaptureRecorder) liveCaptureRecorder = new MasterWavRecorder(APP_SLUG + '-mic');
        await liveCaptureRecorder.attach(audioCtx, liveInput.gainNode);
        liveCaptureRecorder.start();
        btn.textContent = '■ Parar Mic→Rolo';
        setStatus(`Captando Mic/Oud → R${state.activeReel + 1}…`);
        return true;
      }
      const rec = await liveCaptureRecorder.stop(false);
      liveInput.stop();
      btn.textContent = '🎙 Gravar Mic→Rolo';
      if (rec && rec.left && rec.left.length > 0) {
        const samples = new Float32Array(rec.left.length);
        for (let i = 0; i < rec.left.length; i++) samples[i] = (rec.left[i] + rec.right[i]) * 0.5;
        const lenSec = Math.min(30, Math.max(0.5, samples.length / (rec.sampleRate || audioCtx.sampleRate)));
        state.reels[state.activeReel].lengthSec = Number(lenSec.toFixed(1));
        state.wavePeaks[state.activeReel] = extractWavePeaks(samples);
        workletNode.port.postMessage({ type: 'loadBuffer', reel: state.activeReel, samples }, [samples.buffer]);
        hasAudioLoaded = true;
        syncControlsToActiveReel();
        drawMiniWaveforms();
        setStatus(`Mic/Oud carregado em R${state.activeReel + 1} (${lenSec.toFixed(1)}s)`);
      }
      return false;
    } catch (err) {
      liveInput.stop();
      setStatus(err?.message || 'Permissão de microfone recusada');
      return false;
    }
  },
  onToggleBinaural: async (enabled) => {
    await ensureAudio();
    binauralStage.setEnabled(enabled);
    setStatus(enabled ? 'Binaural 3D HRTF ativo' : 'Binaural 3D desativado');
    return enabled;
  },
  onExportSfzStems: async () => {
    await ensureAudio();
    window.__tapePendingSfz = true;
    workletNode?.port.postMessage({ type: 'requestActiveBuffer', reel: state.activeReel });
  },
  onClockTick: (msg) => {
    if (msg.playing === false && state.running) toggleAudio();
    else if (msg.playing === true && !state.running) toggleAudio();
  },
  onMacroXY: (msg) => {
    if (typeof msg.x === 'number') {
      state.crosstalk = Math.max(0, Math.min(1, msg.x));
      if (rngCrosstalk) rngCrosstalk.value = String(Math.round(state.crosstalk * 100));
      if (valCrosstalk) valCrosstalk.textContent = `${Math.round(state.crosstalk * 100)}%`;
    }
    if (typeof msg.y === 'number') {
      state.dualHeadOffset = Math.max(0, Math.min(0.5, msg.y * 0.5));
      if (rngCanon) rngCanon.value = String(Math.round(state.dualHeadOffset * 100));
      if (valCanon) valCanon.textContent = `${Math.round(state.dualHeadOffset * 100)}%`;
    }
    pushAllStateToWorklet();
  },
  onBinauralUpdate: (msg) => {
    if (typeof msg.enabled === 'boolean') binauralStage.setEnabled(msg.enabled);
    binauralStage.setSpatial(msg);
  },
  onSetlistRecall: (cue) => {
    if (cue?.presetId) applyDemoPreset(cue.presetId);
  },
  onThemeSync: (themeId) => {
    document.documentElement.dataset.theme = themeId;
  },
  onTuningSync: (msg) => {
    if (Array.isArray(msg.tableHz) && msg.tableHz.length === 128) {
      state.customTuningTable = msg.tableHz;
      state.customTuningName = msg.name || 'Scala';
      const c4 = msg.tableHz[60] || 261.6256;
      const posRatios = [48, 53, 55, 60, 65, 67, 72].map((m) => Number((msg.tableHz[m] / c4).toFixed(4)));
      MUSICAL_RATIOS = [...posRatios.slice().reverse().map((r) => -r), ...posRatios];
      setStatus(`Afinação Scala: ${state.customTuningName}`);
    }
  },
  onBleMidi: async (events) => {
    await ensureAudio();
    for (const ev of events) {
      if (ev.kind === 'noteon') {
        const ratio = Array.isArray(state.customTuningTable)
          ? state.customTuningTable[Math.max(0, Math.min(127, ev.note))] / Math.max(20, state.customTuningTable[60])
          : Math.pow(2, (ev.note - 60) / 12);
        const speed = Math.max(-2, Math.min(2, Number(ratio.toFixed(3))));
        state.reels[state.activeReel].speed = speed;
        workletNode?.port.postMessage({ type: 'setReelParam', reel: state.activeReel, speed });
        syncControlsToActiveReel();
      } else if (ev.kind === 'cc' && (ev.cc === 1 || ev.cc === 74)) {
        state.toneHz = Math.round(600 + (ev.value || 0) * 15000);
        workletNode?.port.postMessage({ type: 'setGlobal', toneHz: state.toneHz });
      }
    }
  }
});
