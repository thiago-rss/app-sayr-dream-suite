/**
 * tape-demo-presets.js (v2.0.0) — 12 Artefatos Sonoros Curados para Sayr Tape
 * Síntese imediata de buffers para polirritmia prima, varispeed, cânones e alquimia magnética.
 */

export const TAPE_DEMO_PRESETS = {
  'polyrhythm-primes': {
    id: 'polyrhythm-primes',
    label: 'Polirritmia Prima (Fitas Sintéticas)',
    saturation: 1.35, wear: 0.24, crosstalk: 0.15, dualHeadOffset: 0, oxidize: 0,
    reels: [
      { lengthSec: 3.1, speed: 1.0, feedback: 0.90, gain: 0.80, drift: 0.8, pan: -0.65, muted: false, solo: false },
      { lengthSec: 5.3, speed: 1.0, feedback: 0.90, gain: 0.76, drift: 1.0, pan: -0.22, muted: false, solo: false },
      { lengthSec: 7.1, speed: 1.0, feedback: 0.92, gain: 0.74, drift: 1.1, pan: 0.22, muted: false, solo: false },
      { lengthSec: 11.3, speed: 1.0, feedback: 0.94, gain: 0.72, drift: 1.2, pan: 0.65, muted: false, solo: false }
    ],
    notes: [220, 329.63, 440, 293.66]
  },
  'harmonic-varispeed': {
    id: 'harmonic-varispeed',
    label: 'Oitavas & Reverso (Varispeed)',
    saturation: 1.55, wear: 0.32, crosstalk: 0.20, dualHeadOffset: 0.18, oxidize: 0.05,
    reels: [
      { lengthSec: 3.7, speed: 0.5, feedback: 0.92, gain: 0.82, drift: 0.7, pan: -0.60, muted: false, solo: false },
      { lengthSec: 5.9, speed: 1.0, feedback: 0.88, gain: 0.75, drift: 0.9, pan: -0.20, muted: false, solo: false },
      { lengthSec: 7.3, speed: 1.5, feedback: 0.88, gain: 0.66, drift: 1.0, pan: 0.25, muted: false, solo: false },
      { lengthSec: 8.9, speed: -0.75, feedback: 0.90, gain: 0.72, drift: 1.2, pan: 0.65, muted: false, solo: false }
    ],
    notes: [164.81, 246.94, 329.63, 493.88]
  },
  'lofi-drift': {
    id: 'lofi-drift',
    label: 'Fita Desgastada (Histerese & Drift)',
    saturation: 2.45, wear: 0.68, crosstalk: 0.35, dualHeadOffset: 0.08, oxidize: 0.45,
    reels: [
      { lengthSec: 2.3, speed: 0.75, feedback: 0.94, gain: 0.78, drift: 1.7, pan: -0.55, muted: false, solo: false },
      { lengthSec: 4.1, speed: -1.0, feedback: 0.92, gain: 0.74, drift: 1.9, pan: -0.15, muted: false, solo: false },
      { lengthSec: 6.7, speed: 0.5, feedback: 0.95, gain: 0.82, drift: 1.6, pan: 0.25, muted: false, solo: false },
      { lengthSec: 9.7, speed: 1.0, feedback: 0.90, gain: 0.68, drift: 2.0, pan: 0.60, muted: false, solo: false }
    ],
    notes: [146.83, 220, 261.63, 392.0]
  },
  'hijaz-canon': {
    id: 'hijaz-canon',
    label: 'Cânone Hijaz (Cabeçote Duplo)',
    saturation: 1.4, wear: 0.22, crosstalk: 0.25, dualHeadOffset: 0.33, oxidize: 0.05,
    reels: [
      { lengthSec: 4.1, speed: 1.0, feedback: 0.88, gain: 0.78, drift: 0.7, pan: -0.7, muted: false, solo: false },
      { lengthSec: 6.1, speed: 0.75, feedback: 0.90, gain: 0.76, drift: 0.9, pan: -0.25, muted: false, solo: false },
      { lengthSec: 8.3, speed: 1.5, feedback: 0.86, gain: 0.66, drift: 0.8, pan: 0.25, muted: false, solo: false },
      { lengthSec: 12.7, speed: -0.5, feedback: 0.92, gain: 0.74, drift: 1.1, pan: 0.7, muted: false, solo: false }
    ],
    notes: [146.83, 155.56, 185.0, 220.0]
  },
  'obsidian-drone': {
    id: 'obsidian-drone',
    label: 'Drone Obsidiana (Sub-Oitavas)',
    saturation: 2.1, wear: 0.52, crosstalk: 0.45, dualHeadOffset: 0.25, oxidize: 0.25,
    reels: [
      { lengthSec: 6.7, speed: 0.5, feedback: 0.96, gain: 0.84, drift: 1.3, pan: -0.5, muted: false, solo: false },
      { lengthSec: 9.7, speed: 0.5, feedback: 0.95, gain: 0.80, drift: 1.5, pan: 0.5, muted: false, solo: false },
      { lengthSec: 13.1, speed: -0.5, feedback: 0.96, gain: 0.76, drift: 1.2, pan: -0.2, muted: false, solo: false },
      { lengthSec: 17.3, speed: 0.6667, feedback: 0.95, gain: 0.74, drift: 1.4, pan: 0.2, muted: false, solo: false }
    ],
    notes: [110.0, 164.81, 146.83, 220.0]
  },
  'magnetic-storm': {
    id: 'magnetic-storm',
    label: 'Tempestade Magnética (Crosstalk Máximo)',
    saturation: 2.8, wear: 0.48, crosstalk: 0.88, dualHeadOffset: 0.14, oxidize: 0.35,
    reels: [
      { lengthSec: 2.9, speed: 1.5, feedback: 0.91, gain: 0.78, drift: 1.6, pan: -0.8, muted: false, solo: false },
      { lengthSec: 3.1, speed: -1.5, feedback: 0.91, gain: 0.76, drift: 1.7, pan: 0.8, muted: false, solo: false },
      { lengthSec: 4.3, speed: 1.0, feedback: 0.92, gain: 0.74, drift: 1.5, pan: -0.3, muted: false, solo: false },
      { lengthSec: 4.7, speed: -0.75, feedback: 0.92, gain: 0.72, drift: 1.8, pan: 0.3, muted: false, solo: false }
    ],
    notes: [196.0, 277.18, 329.63, 415.3]
  },
  'alchemical-decay': {
    id: 'alchemical-decay',
    label: 'Decaimento Alquímico (Oxidação Viva)',
    saturation: 1.85, wear: 0.55, crosstalk: 0.30, dualHeadOffset: 0.22, oxidize: 0.82,
    reels: [
      { lengthSec: 3.7, speed: 1.0, feedback: 0.93, gain: 0.80, drift: 1.4, pan: -0.6, muted: false, solo: false },
      { lengthSec: 5.3, speed: 0.75, feedback: 0.94, gain: 0.78, drift: 1.5, pan: 0.6, muted: false, solo: false },
      { lengthSec: 7.9, speed: -1.0, feedback: 0.92, gain: 0.72, drift: 1.3, pan: -0.2, muted: false, solo: false },
      { lengthSec: 10.9, speed: 0.5, feedback: 0.95, gain: 0.75, drift: 1.6, pan: 0.2, muted: false, solo: false }
    ],
    notes: [174.61, 261.63, 311.13, 392.0]
  },
  'glass-bells': {
    id: 'glass-bells',
    label: 'Sinos de Vidro (Agudos Cristalinos)',
    saturation: 0.95, wear: 0.08, crosstalk: 0.12, dualHeadOffset: 0.41, oxidize: 0,
    reels: [
      { lengthSec: 2.3, speed: 2.0, feedback: 0.85, gain: 0.70, drift: 0.3, pan: -0.75, muted: false, solo: false },
      { lengthSec: 3.7, speed: 1.5, feedback: 0.88, gain: 0.72, drift: 0.4, pan: -0.25, muted: false, solo: false },
      { lengthSec: 5.3, speed: 1.0, feedback: 0.90, gain: 0.76, drift: 0.3, pan: 0.25, muted: false, solo: false },
      { lengthSec: 8.3, speed: 0.75, feedback: 0.92, gain: 0.78, drift: 0.4, pan: 0.75, muted: false, solo: false }
    ],
    notes: [329.63, 493.88, 659.25, 587.33]
  },
  'micro-glitch': {
    id: 'micro-glitch',
    label: 'Micro-Cortes Relógio (Loops Curtos)',
    saturation: 1.75, wear: 0.38, crosstalk: 0.55, dualHeadOffset: 0.12, oxidize: 0.1,
    reels: [
      { lengthSec: 1.1, speed: 1.0, feedback: 0.86, gain: 0.80, drift: 0.6, pan: -0.7, muted: false, solo: false },
      { lengthSec: 1.7, speed: -1.5, feedback: 0.88, gain: 0.74, drift: 0.8, pan: -0.2, muted: false, solo: false },
      { lengthSec: 2.3, speed: 2.0, feedback: 0.84, gain: 0.68, drift: 0.7, pan: 0.2, muted: false, solo: false },
      { lengthSec: 2.9, speed: -0.75, feedback: 0.90, gain: 0.76, drift: 0.9, pan: 0.7, muted: false, solo: false }
    ],
    notes: [261.63, 392.0, 523.25, 311.13]
  },
  'bayati-amber': {
    id: 'bayati-amber',
    label: 'Âmbar Bayati (3/4 de Tom)',
    saturation: 1.45, wear: 0.28, crosstalk: 0.22, dualHeadOffset: 0.29, oxidize: 0.15,
    reels: [
      { lengthSec: 4.3, speed: 1.0, feedback: 0.90, gain: 0.80, drift: 0.9, pan: -0.6, muted: false, solo: false },
      { lengthSec: 6.7, speed: 1.0, feedback: 0.91, gain: 0.76, drift: 1.0, pan: -0.2, muted: false, solo: false },
      { lengthSec: 8.9, speed: 0.75, feedback: 0.92, gain: 0.74, drift: 1.1, pan: 0.2, muted: false, solo: false },
      { lengthSec: 11.3, speed: -0.5, feedback: 0.93, gain: 0.72, drift: 1.0, pan: 0.6, muted: false, solo: false }
    ],
    notes: [146.83, 160.18, 174.61, 220.0]
  },
  'velvet-reverse': {
    id: 'velvet-reverse',
    label: 'Veludo Reverso (Espelho Total)',
    saturation: 1.65, wear: 0.42, crosstalk: 0.30, dualHeadOffset: 0.37, oxidize: 0.2,
    reels: [
      { lengthSec: 3.7, speed: -1.0, feedback: 0.92, gain: 0.80, drift: 1.2, pan: -0.65, muted: false, solo: false },
      { lengthSec: 5.9, speed: -0.75, feedback: 0.92, gain: 0.78, drift: 1.3, pan: -0.22, muted: false, solo: false },
      { lengthSec: 7.3, speed: -1.5, feedback: 0.90, gain: 0.70, drift: 1.1, pan: 0.22, muted: false, solo: false },
      { lengthSec: 10.1, speed: -0.5, feedback: 0.94, gain: 0.76, drift: 1.4, pan: 0.65, muted: false, solo: false }
    ],
    notes: [196.0, 246.94, 293.66, 392.0]
  },
  'astral-cathedral': {
    id: 'astral-cathedral',
    label: 'Catedral Astral (Deriva Longa)',
    saturation: 1.25, wear: 0.18, crosstalk: 0.40, dualHeadOffset: 0.47, oxidize: 0.08,
    reels: [
      { lengthSec: 7.1, speed: 0.75, feedback: 0.95, gain: 0.80, drift: 0.8, pan: -0.75, muted: false, solo: false },
      { lengthSec: 11.3, speed: 1.0, feedback: 0.95, gain: 0.78, drift: 0.9, pan: -0.25, muted: false, solo: false },
      { lengthSec: 13.7, speed: 0.5, feedback: 0.96, gain: 0.76, drift: 1.0, pan: 0.25, muted: false, solo: false },
      { lengthSec: 17.3, speed: 1.5, feedback: 0.94, gain: 0.66, drift: 0.7, pan: 0.75, muted: false, solo: false }
    ],
    notes: [130.81, 196.0, 261.63, 329.63]
  }
};

export function synthesizeDemoReelBuffer(lengthSec, baseFreq, reelIndex, sampleRate = 48000) {
  const n = Math.max(1024, Math.floor(lengthSec * sampleRate));
  const out = new Float32Array(n);
  const twoPi = 2 * Math.PI;
  const hitCount = reelIndex === 3 ? 2 : 3;

  for (let h = 0; h < hitCount; h++) {
    const startIdx = Math.floor(((h + 0.12 * reelIndex) / hitCount) * n) % n;
    const freq = baseFreq * (h === 1 ? 1.5 : h === 2 ? 1.25 : 1.0);
    const decaySec = Math.min(lengthSec * 0.42, 0.9 + reelIndex * 0.45);
    const decayFrames = Math.floor(decaySec * sampleRate);

    for (let i = 0; i < decayFrames; i++) {
      const idx = (startIdx + i) % n;
      const t = i / sampleRate;
      const attack = Math.min(1, i / (0.012 * sampleRate));
      const env = attack * Math.exp(-t / (decaySec * 0.36));
      const s =
        0.62 * Math.sin(twoPi * freq * t) +
        0.24 * Math.sin(twoPi * freq * 2 * t + 0.4) * Math.exp(-t * 4) +
        0.10 * Math.sin(twoPi * freq * 3 * t) * Math.exp(-t * 7);
      out[idx] += s * env * 0.45;
    }
  }

  if (reelIndex >= 2) {
    const droneF = baseFreq * 0.5;
    for (let i = 0; i < n; i++) {
      const t = i / sampleRate;
      const lfo = 0.5 + 0.5 * Math.sin((twoPi * i) / n);
      out[i] += 0.14 * lfo * Math.sin(twoPi * droneF * t);
    }
  }

  const fade = Math.min(Math.floor(sampleRate * 0.015), Math.floor(n * 0.1));
  for (let i = 0; i < fade; i++) {
    const w = 0.5 * (1 - Math.cos((Math.PI * i) / fade));
    out[i] *= w;
    out[n - 1 - i] *= w;
  }

  return out;
}

export function exportTapeSayrPack(state) {
  return {
    schema: 'sayrpack/v3',
    app: 'sayr-tape',
    version: '2.0.0',
    exportedAt: new Date().toISOString(),
    global: {
      saturation: state.saturation,
      wear: state.wear,
      crosstalk: state.crosstalk ?? 0,
      dualHeadOffset: state.dualHeadOffset ?? 0,
      oxidize: state.oxidize ?? 0,
      ratioLock: state.ratioLock
    },
    reels: state.reels.map((r) => ({ ...r }))
  };
}

export function parseTapeSayrPack(obj) {
  if (!obj || obj.app !== 'sayr-tape' || !Array.isArray(obj.reels) || obj.reels.length < 4) {
    throw new Error('Arquivo .sayrpack inválido para sayr-tape.');
  }
  return {
    saturation: Number(obj.global?.saturation ?? 1.35),
    wear: Number(obj.global?.wear ?? 0.28),
    crosstalk: Number(obj.global?.crosstalk ?? 0),
    dualHeadOffset: Number(obj.global?.dualHeadOffset ?? 0),
    oxidize: Number(obj.global?.oxidize ?? 0),
    ratioLock: Boolean(obj.global?.ratioLock),
    reels: obj.reels.map((r, i) => ({
      lengthSec: Math.max(0.5, Math.min(30, Number(r.lengthSec) || 3.1)),
      speed: Math.max(-2, Math.min(2, Number(r.speed) || 1)),
      feedback: Math.max(0, Math.min(0.98, Number(r.feedback) ?? 0.88)),
      gain: Math.max(0, Math.min(1.2, Number(r.gain) ?? 0.78)),
      drift: Math.max(0, Math.min(2, Number(r.drift) ?? 1.0)),
      pan: Number(r.pan ?? [-0.65, -0.22, 0.22, 0.65][i % 4]),
      muted: Boolean(r.muted),
      solo: Boolean(r.solo)
    }))
  };
}
