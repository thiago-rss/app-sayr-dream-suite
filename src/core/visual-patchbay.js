/**
 * visual-patchbay.js — Patchbay Visual Interativo com cabos SVG animados (zero innerHTML).
 * Conecta saídas de áudio e CV entre os 4 motores da Sayr Dream Suite.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

export const PATCH_SOURCES = [
  { id: 'optic-out', label: 'Optic · Espectro', kind: 'audio', color: '#3be4d0' },
  { id: 'tape-out', label: 'Tape · Órbitas', kind: 'audio', color: '#dfb86c' },
  { id: 'kinetix-cv', label: 'Kinetix · CV/Energia', kind: 'cv', color: '#a78bfa' },
  { id: 'live-in', label: 'Live In · Mic/Oud', kind: 'audio', color: '#f97316' }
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

export function mountVisualPatchbay(container, model, { onChange = () => {} } = {}) {
  if (!container) return { render: () => {} };
  let selectedSource = null;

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

    PATCH_SOURCES.forEach((src) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'patch-port' + (selectedSource === src.id ? ' is-selected' : '');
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

    model.routes.forEach((route) => {
      const sIdx = PATCH_SOURCES.findIndex((s) => s.id === route.from);
      const tIdx = PATCH_TARGETS.findIndex((t) => t.id === route.to);
      if (sIdx < 0 || tIdx < 0) return;
      const y1 = 20 + sIdx * 39;
      const y2 = 20 + tIdx * 39;
      const srcMeta = PATCH_SOURCES[sIdx];
      const pathEl = document.createElementNS(SVG_NS, 'path');
      pathEl.setAttribute('d', `M 4 ${y1} C 95 ${y1}, 145 ${y2}, 236 ${y2}`);
      pathEl.setAttribute('fill', 'none');
      pathEl.setAttribute('stroke', srcMeta.color);
      pathEl.setAttribute('stroke-width', String(1.6 + route.gain * 2.2));
      pathEl.setAttribute('stroke-linecap', 'round');
      pathEl.setAttribute('class', 'patch-cable');
      pathEl.addEventListener('click', () => {
        model.cycleGain(route.from, route.to);
        render();
        onChange(model.snapshot());
      });
      svg.appendChild(pathEl);
    });
  }

  render();
  return { render };
}
