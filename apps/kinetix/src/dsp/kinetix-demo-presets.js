/**
 * kinetix-demo-presets.js (v2.0.0) — 12 Artefatos Físico-Sonoros Curados + curvas de transferência MIDI/MPE.
 */

export const TRANSFER_CURVES = [
  ['linear', 'Linear'],
  ['exp', 'Exponencial'],
  ['bipolar', 'Bipolar (Centro)'],
  ['invert', 'Invertida']
];

export function applyTransferCurve(norm01, curve = 'linear') {
  const x = Math.max(0, Math.min(1, Number(norm01) || 0));
  if (curve === 'exp') return x * x;
  if (curve === 'invert') return 1 - x;
  if (curve === 'bipolar') return Math.abs(x * 2 - 1);
  return x;
}

export const KINETIX_DEMO_PRESETS = {
  'pendulum-microtonal': {
    id: 'pendulum-microtonal', label: 'Pêndulo Microtonal 24-TET',
    scene: 'pendulum', scale: 'neutral24', gravity: 1.15, slew: 0.22, rateHz: 60,
    zones: [
      { id: 'z1', x: -0.42, y: 0.18, r: 0.17, active: false, noteOffset: 0 },
      { id: 'z2', x: 0.42, y: 0.15, r: 0.17, active: false, noteOffset: 7 },
      { id: 'z3', x: 0.0, y: 0.46, r: 0.15, active: false, noteOffset: 12 }
    ],
    routes: [
      { source: 'x', dest: 'pitchBend', curve: 'linear' },
      { source: 'y', dest: 'cc74', curve: 'exp' },
      { source: 'kineticEnergy', dest: 'pressure', curve: 'linear' },
      { source: 'speed', dest: 'cc1', curve: 'bipolar' }
    ]
  },
  'orbit-drone': {
    id: 'orbit-drone', label: 'Órbita Gravitacional (Drone)',
    scene: 'orbit', scale: 'pentatonic', gravity: 0.85, slew: 0.45, rateHz: 50,
    zones: [
      { id: 'z1', x: -0.35, y: -0.25, r: 0.20, active: false, noteOffset: 0 },
      { id: 'z2', x: 0.35, y: 0.25, r: 0.20, active: false, noteOffset: 5 }
    ],
    routes: [
      { source: 'distCenter', dest: 'cc74', curve: 'exp' },
      { source: 'x', dest: 'pitchBend', curve: 'linear' },
      { source: 'y', dest: 'pressure', curve: 'invert' },
      { source: 'collision', dest: 'note', curve: 'linear' }
    ]
  },
  'particles-percussive': {
    id: 'particles-percussive', label: 'Câmara Percussiva (Colisões)',
    scene: 'particles', scale: 'modal24', gravity: 1.35, slew: 0.12, rateHz: 75,
    zones: [
      { id: 'z1', x: -0.52, y: 0.42, r: 0.18, active: false, noteOffset: 0 },
      { id: 'z2', x: 0.52, y: 0.42, r: 0.18, active: false, noteOffset: 5 },
      { id: 'z3', x: -0.45, y: -0.38, r: 0.16, active: false, noteOffset: 7 },
      { id: 'z4', x: 0.45, y: -0.38, r: 0.16, active: false, noteOffset: 12 }
    ],
    routes: [
      { source: 'collision', dest: 'note', curve: 'linear' },
      { source: 'kineticEnergy', dest: 'cc74', curve: 'exp' },
      { source: 'x', dest: 'pitchBend', curve: 'bipolar' },
      { source: 'speed', dest: 'pressure', curve: 'linear' }
    ]
  },
  'vortex-hijaz': {
    id: 'vortex-hijaz', label: 'Vórtice Hijaz (Campo Rotacional)',
    scene: 'orbit', scale: 'aug2_24', gravity: 1.05, slew: 0.28, rateHz: 65,
    forceFields: [{ type: 'vortex', x: 0.25, y: -0.15, strength: 0.85, r: 0.32 }],
    zones: [
      { id: 'z1', x: -0.45, y: 0.0, r: 0.16, active: false, noteOffset: 0 },
      { id: 'z2', x: 0.45, y: 0.0, r: 0.16, active: false, noteOffset: 7 },
      { id: 'z3', x: 0.0, y: -0.45, r: 0.16, active: false, noteOffset: 12 }
    ],
    routes: [
      { source: 'speed', dest: 'cc74', curve: 'exp' },
      { source: 'x', dest: 'pitchBend', curve: 'linear' },
      { source: 'distCenter', dest: 'pressure', curve: 'invert' },
      { source: 'collision', dest: 'note', curve: 'linear' }
    ]
  },
  'hybrid-collider': {
    id: 'hybrid-collider', label: 'Colisor Híbrido (3 Camadas + Atrator)',
    scene: 'pendulum', allLayers: true, scale: 'dorian', gravity: 1.25, slew: 0.18, rateHz: 70,
    forceFields: [{ type: 'attractor', x: 0.0, y: 0.22, strength: 0.75, r: 0.30 }],
    zones: [
      { id: 'z1', x: -0.5, y: 0.2, r: 0.15, active: false, noteOffset: 0 },
      { id: 'z2', x: 0.5, y: 0.2, r: 0.15, active: false, noteOffset: 7 },
      { id: 'z3', x: 0.0, y: -0.48, r: 0.15, active: false, noteOffset: 10 }
    ],
    routes: [
      { source: 'collision', dest: 'note', curve: 'linear' },
      { source: 'x', dest: 'pitchBend', curve: 'linear' },
      { source: 'kineticEnergy', dest: 'cc74', curve: 'exp' },
      { source: 'y', dest: 'pressure', curve: 'linear' }
    ]
  },
  'zero-g-crystal': {
    id: 'zero-g-crystal', label: 'Cristal em Gravidade Zero',
    scene: 'particles', scale: 'pentatonic', gravity: 0.22, slew: 0.55, rateHz: 45,
    forceFields: [{ type: 'repulsor', x: 0.0, y: 0.0, strength: 0.65, r: 0.28 }],
    zones: [
      { id: 'z1', x: -0.55, y: -0.4, r: 0.16, active: false, noteOffset: 0 },
      { id: 'z2', x: 0.55, y: -0.4, r: 0.16, active: false, noteOffset: 4 },
      { id: 'z3', x: -0.55, y: 0.4, r: 0.16, active: false, noteOffset: 7 },
      { id: 'z4', x: 0.55, y: 0.4, r: 0.16, active: false, noteOffset: 12 }
    ],
    routes: [
      { source: 'collision', dest: 'note', curve: 'linear' },
      { source: 'distCenter', dest: 'cc74', curve: 'linear' },
      { source: 'y', dest: 'pitchBend', curve: 'bipolar' },
      { source: 'speed', dest: 'pressure', curve: 'exp' }
    ]
  },
  'double-whip': {
    id: 'double-whip', label: 'Chicote Caótico (5 Elos FM)',
    scene: 'pendulum', scale: 'dim4_24', gravity: 1.95, slew: 0.10, rateHz: 80,
    synthEngine: 'fm',
    zones: [
      { id: 'z1', x: -0.35, y: 0.35, r: 0.18, active: false, noteOffset: 0 },
      { id: 'z2', x: 0.35, y: 0.35, r: 0.18, active: false, noteOffset: 5 }
    ],
    routes: [
      { source: 'kineticEnergy', dest: 'cc74', curve: 'exp' },
      { source: 'x', dest: 'pitchBend', curve: 'linear' },
      { source: 'speed', dest: 'pressure', curve: 'linear' },
      { source: 'collision', dest: 'note', curve: 'linear' }
    ]
  },
  'nebula-pad': {
    id: 'nebula-pad', label: 'Nebulosa Lenta (Pad Subtrativo)',
    scene: 'orbit', scale: 'dorian', gravity: 0.45, slew: 0.72, rateHz: 40,
    synthEngine: 'pad',
    zones: [
      { id: 'z1', x: -0.38, y: 0.0, r: 0.22, active: false, noteOffset: 0 },
      { id: 'z2', x: 0.38, y: 0.0, r: 0.22, active: false, noteOffset: 7 }
    ],
    routes: [
      { source: 'distCenter', dest: 'cc74', curve: 'linear' },
      { source: 'y', dest: 'pressure', curve: 'exp' },
      { source: 'x', dest: 'pitchBend', curve: 'linear' },
      { source: 'speed', dest: 'cc1', curve: 'linear' }
    ]
  },
  'saba-attractor': {
    id: 'saba-attractor', label: 'Atrator Saba (4ª Diminuta 24-TET)',
    scene: 'orbit', scale: 'dim4_24', gravity: 1.10, slew: 0.30, rateHz: 60,
    forceFields: [{ type: 'attractor', x: -0.32, y: 0.22, strength: 0.9, r: 0.28 }],
    zones: [
      { id: 'z1', x: -0.32, y: 0.22, r: 0.16, active: false, noteOffset: 0 },
      { id: 'z2', x: 0.42, y: -0.22, r: 0.16, active: false, noteOffset: 4 }
    ],
    routes: [
      { source: 'x', dest: 'pitchBend', curve: 'linear' },
      { source: 'y', dest: 'cc74', curve: 'exp' },
      { source: 'kineticEnergy', dest: 'pressure', curve: 'linear' },
      { source: 'collision', dest: 'note', curve: 'linear' }
    ]
  },
  'binary-storm': {
    id: 'binary-storm', label: 'Tempestade Binária (Atrator + Repulsor)',
    scene: 'particles', scale: 'chromatic', gravity: 1.50, slew: 0.14, rateHz: 85,
    forceFields: [
      { type: 'attractor', x: -0.35, y: 0.0, strength: 0.95, r: 0.26 },
      { type: 'repulsor', x: 0.35, y: 0.0, strength: 0.95, r: 0.26 }
    ],
    zones: [
      { id: 'z1', x: 0.0, y: -0.42, r: 0.16, active: false, noteOffset: 0 },
      { id: 'z2', x: 0.0, y: 0.42, r: 0.16, active: false, noteOffset: 7 }
    ],
    routes: [
      { source: 'collision', dest: 'note', curve: 'linear' },
      { source: 'speed', dest: 'cc74', curve: 'exp' },
      { source: 'x', dest: 'pitchBend', curve: 'bipolar' },
      { source: 'kineticEnergy', dest: 'pressure', curve: 'linear' }
    ]
  },
  'bayati-pendula': {
    id: 'bayati-pendula', label: 'Pêndulos Bayati (Corda Karplus)',
    scene: 'pendulum', scale: 'modal24', gravity: 0.92, slew: 0.32, rateHz: 60,
    synthEngine: 'karplus',
    zones: [
      { id: 'z1', x: -0.46, y: 0.1, r: 0.16, active: false, noteOffset: 0 },
      { id: 'z2', x: 0.0, y: 0.48, r: 0.16, active: false, noteOffset: 5 },
      { id: 'z3', x: 0.46, y: 0.1, r: 0.16, active: false, noteOffset: 7 }
    ],
    routes: [
      { source: 'x', dest: 'pitchBend', curve: 'linear' },
      { source: 'y', dest: 'cc74', curve: 'linear' },
      { source: 'speed', dest: 'pressure', curve: 'exp' },
      { source: 'collision', dest: 'note', curve: 'linear' }
    ]
  },
  'cosmic-clockwork': {
    id: 'cosmic-clockwork', label: 'Relojoaria Cósmica (Vórtice Duplo)',
    scene: 'orbit', allLayers: true, scale: 'neutral24', gravity: 0.95, slew: 0.25, rateHz: 65,
    forceFields: [
      { type: 'vortex', x: -0.38, y: -0.22, strength: 0.75, r: 0.26 },
      { type: 'vortex', x: 0.38, y: 0.22, strength: -0.75, r: 0.26 }
    ],
    zones: [
      { id: 'z1', x: -0.45, y: 0.35, r: 0.15, active: false, noteOffset: 0 },
      { id: 'z2', x: 0.45, y: -0.35, r: 0.15, active: false, noteOffset: 7 },
      { id: 'z3', x: 0.0, y: 0.0, r: 0.14, active: false, noteOffset: 12 }
    ],
    routes: [
      { source: 'collision', dest: 'note', curve: 'linear' },
      { source: 'distCenter', dest: 'cc74', curve: 'exp' },
      { source: 'x', dest: 'pitchBend', curve: 'linear' },
      { source: 'kineticEnergy', dest: 'pressure', curve: 'linear' }
    ]
  }
};
