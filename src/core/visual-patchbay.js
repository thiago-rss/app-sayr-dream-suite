/**
 * visual-patchbay.js — Patchbay Visual "Constelação de Plasma" (SVG puro, zero innerHTML).
 * Conecta saídas de áudio e CV entre os 4 motores com partículas de energia animadas por ganho e RMS.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

export const PATCH_SOURCES = [
  { id: 'optic-out', label: 'Optic · Espectro', kind: 'audio', color: '#ff4f8b' },
  { id: 'tape-out', label: 'Tape · Órbitas', kind: 'audio', color: '#ff9e4a' },
  { id: 'kinetix-cv', label: 'Kinetix · CV/Energia', kind: 'cv', color: '#36f5e1' },
  { id: 'live-in', label: 'Live In · Mic/Oud', kind: 'audio', color: '#dfb86c' }
];

export const PATCH_TARGETS = [
  { id: 'tape-in', label: 'Tape · Gravação/Crosstalk', kind: 'audio' },
  { id: 'body-in', label: 'Body · Relíquia Modal', kind: 'audio' },
  { id: 'kinetix-force', label: 'Kinetix · Campo/Gravidade', kind: 'cv' },
  { id: 'master-bus', label: 'Master · Bus LUFS/3D', kind: 'audio' }
];

export const PATCH_PRESETS = {
  spectral: [
    { from: 'optic-out', to: 'tape-in', gain: 0.85 },
    { from: 'tape-out', to: 'body-in', gain: 0.8 },
    { from: 'kinetix-cv', to: 'kinetix-force', gain: 0.65 }
  ],
  liveOud: [
    { from: 'live-in', to: 'tape-in', gain: 0.9 },
    { from: 'live-in', to: 'body-in', gain: 0.75 },
    { from: 'tape-out', to: 'master-bus', gain: 1.0 }
  ],
  kineticLoop: [
    { from: 'kinetix-cv', to: 'tape-in', gain: 0.7 },
    { from: 'kinetix-cv', to: 'body-in', gain: 0.6 },
    { from: 'optic-out', to: 'master-bus', gain: 0.9 }
  ]
};

export class SuitePatchbayModel {
  constructor(initialRoutes = PATCH_PRESETS.spectral) {
    this.routes = initialRoutes.map((r) => ({ ...r }));
  }

  toggleRoute(from, to, defaultGain = 0.8) {
    const idx = this.routes.findIndex((r) => r.from === from && r.to === to);
    if (idx >= 0) {
      this.routes.splice(idx, 1);
      return false;
    }
    this.routes.push({ from, to, gain: Math.max(0.1, Math.min(1, defaultGain)) });
    return true;
  }

  cycleGain(from, to) {
    const route = this.routes.find((r) => r.from === from && r.to === to);
    if (!route) return 0;
    const steps = [0.25, 0.5, 0.75, 1.0];
    const next = steps.find((s) => s > route.gain + 0.01) ?? steps[0];
    route.gain = next;
    return next;
  }

  applyPreset(presetId) {
    const list = PATCH_PRESETS[presetId];
    if (!list) return false;
    this.routes = list.map((r) => ({ ...r }));
    return true;
  }

  snapshot() {
    return this.routes.map((r) => ({ ...r }));
  }
}

function cubicBezierPoint(t, x0, y0, cx1, cy1, cx2, cy2, x1, y1) {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  const x = mt2 * mt * x0 + 3 * mt2 * t * cx1 + 3 * mt * t2 * cx2 + t2 * t * x1;
  const y = mt2 * mt * y0 + 3 * mt2 * t * cy1 + 3 * mt * t2 * cy2 + t2 * t * y1;
  return [x, y];
}

export function mountVisualPatchbay(container, model, { onChange = () => {} } = {}) {
  if (!container) return { render: () => {}, tickParticles: () => {} };
  let selectedSource = null;
  let particleHandles = [];

  const wrap = document.createElement('div');
  wrap.className = 'patchbay-visual';

  const presetRow = document.createElement('div');
  presetRow.className = 'drawer-actions';
  for (const [id, label] of [
    ['spectral', 'Cadeia Espectral'],
    ['liveOud', 'Oud ao Vivo'],
    ['kineticLoop', 'CV Cinético']
  ]) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'suite-pill';
    btn.textContent = label;
    btn.addEventListener('click', () => {
      model.applyPreset(id);
      selectedSource = null;
      render();
      onChange(model.snapshot());
    });
    presetRow.appendChild(btn);
  }

  const stage = document.createElement('div');
  stage.className = 'patchbay-stage';

  const colLeft = document.createElement('div');
  colLeft.className = 'patchbay-col';

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'patchbay-svg');
  svg.setAttribute('viewBox', '0 0 240 156');
  svg.setAttribute('preserveAspectRatio', 'none');

  const colRight = document.createElement('div');
  colRight.className = 'patchbay-col';

  stage.append(colLeft, svg, colRight);
  wrap.append(presetRow, stage);
  container.replaceChildren(wrap);

  function render() {
    colLeft.replaceChildren();
    colRight.replaceChildren();
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    particleHandles = [];

    PATCH_SOURCES.forEach((src) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'patch-port' + (selectedSource === src.id ? ' is-selected' : '');
      btn.style.setProperty('--port-color', src.color);
      btn.textContent = `${src.label} ●`;
      btn.addEventListener('click', () => {
        selectedSource = selectedSource === src.id ? null : src.id;
        render();
      });
      colLeft.appendChild(btn);
    });

    PATCH_TARGETS.forEach((tgt) => {
      const activeCount = model.routes.filter((r) => r.to === tgt.id).length;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'patch-port' + (activeCount > 0 ? ' is-connected' : '');
      btn.textContent = `● ${tgt.label}`;
      btn.addEventListener('click', () => {
        if (!selectedSource) return;
        model.toggleRoute(selectedSource, tgt.id, 0.8);
        selectedSource = null;
        render();
        onChange(model.snapshot());
      });
      colRight.appendChild(btn);
    });

    model.routes.forEach((route, rIdx) => {
      const sIdx = PATCH_SOURCES.findIndex((s) => s.id === route.from);
      const tIdx = PATCH_TARGETS.findIndex((t) => t.id === route.to);
      if (sIdx < 0 || tIdx < 0) return;
      const y1 = 20 + sIdx * 39;
      const y2 = 20 + tIdx * 39;
      const srcMeta = PATCH_SOURCES[sIdx];
      const d = `M 4 ${y1} C 95 ${y1}, 145 ${y2}, 236 ${y2}`;

      // Halo translúcido sob o cabo
      const glowEl = document.createElementNS(SVG_NS, 'path');
      glowEl.setAttribute('d', d);
      glowEl.setAttribute('fill', 'none');
      glowEl.setAttribute('stroke', srcMeta.color);
      glowEl.setAttribute('stroke-width', String(4.5 + route.gain * 3.5));
      glowEl.setAttribute('stroke-linecap', 'round');
      glowEl.setAttribute('class', 'patch-cable-glow');
      svg.appendChild(glowEl);

      // Núcleo clicável do cabo
      const pathEl = document.createElementNS(SVG_NS, 'path');
      pathEl.setAttribute('d', d);
      pathEl.setAttribute('fill', 'none');
      pathEl.setAttribute('stroke', srcMeta.color);
      pathEl.setAttribute('stroke-width', String(1.6 + route.gain * 2.1));
      pathEl.setAttribute('stroke-linecap', 'round');
      pathEl.setAttribute('class', 'patch-cable');
      pathEl.addEventListener('click', () => {
        model.cycleGain(route.from, route.to);
        render();
        onChange(model.snapshot());
      });
      svg.appendChild(pathEl);

      // 2 partículas de plasma correndo da origem ao destino
      for (let p = 0; p < 2; p++) {
        const dot = document.createElementNS(SVG_NS, 'circle');
        dot.setAttribute('r', String(2.2 + route.gain * 1.4));
        dot.setAttribute('fill', '#ffffff');
        dot.setAttribute('stroke', srcMeta.color);
        dot.setAttribute('stroke-width', '1.2');
        dot.setAttribute('class', 'patch-particle');
        svg.appendChild(dot);
        particleHandles.push({
          el: dot,
          y1,
          y2,
          gain: route.gain,
          phaseOffset: (rIdx * 0.27 + p * 0.5) % 1
        });
      }
    });
  }

  function tickParticles(nowSec = 0, energy = 0, reducedMotion = false) {
    if (particleHandles.length === 0) return;
    for (const h of particleHandles) {
      const speed = 0.24 + h.gain * 0.35 + energy * 0.65;
      const t = reducedMotion ? 0.5 : ((nowSec * speed + h.phaseOffset) % 1);
      const [x, y] = cubicBezierPoint(t, 4, h.y1, 95, h.y1, 145, h.y2, 236, h.y2);
      h.el.setAttribute('cx', x.toFixed(1));
      h.el.setAttribute('cy', y.toFixed(1));
    }
  }

  render();
  return { render, tickParticles };
}
