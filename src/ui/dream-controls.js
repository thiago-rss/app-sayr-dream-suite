/**
 * dream-controls.js — Biblioteca de Controles Cinéticos Autorais (Fase D2).
 * 100% DOM API / SVG (zero innerHTML), acessível por teclado/ARIA e reativa ao gesto.
 * Controles: DreamSigilButton, DreamFilamentSlider, DreamOrbitalDial, DreamPrismSelector, DreamEclipseToggle.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

/**
 * 1. DreamSigilButton — aprimora botões com halo dicroico que segue o ponteiro
 *    e pulso vetorial concêntrico no disparo.
 */
export function enhanceSigilButtons(root = document) {
  if (!root || typeof root.querySelectorAll !== 'function') return 0;
  const targets = root.querySelectorAll('.suite-tab, .suite-pill, .patch-port, .setlist-item');
  let count = 0;
  for (const btn of targets) {
    if (btn.dataset.sigilBound === '1') continue;
    btn.dataset.sigilBound = '1';
    btn.classList.add('dream-sigil');
    btn.addEventListener('pointermove', (ev) => {
      const r = btn.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      const mx = Math.round(((ev.clientX - r.left) / r.width) * 100);
      const my = Math.round(((ev.clientY - r.top) / r.height) * 100);
      btn.style.setProperty('--mx', `${mx}%`);
      btn.style.setProperty('--my', `${my}%`);
    });
    btn.addEventListener('pointerdown', () => {
      btn.classList.remove('is-pulsing');
      void btn.offsetWidth;
      btn.classList.add('is-pulsing');
      clearTimeout(btn._sigilTimer);
      btn._sigilTimer = setTimeout(() => btn.classList.remove('is-pulsing'), 340);
    });
    count++;
  }
  return count;
}

/**
 * 2. DreamFilamentSlider — fenda óptica SVG com filamento líquido elástico,
 *    graduação harmônica e ghost handle, sincronizada 1:1 com um <input type="range">.
 */
export function mountFilamentSlider(rangeInput, { ticks = 9, width = 128, compact = false } = {}) {
  if (!rangeInput || !rangeInput.parentElement) return null;
  if (rangeInput.dataset.filamentMounted === '1') return null;
  rangeInput.dataset.filamentMounted = '1';

  const min = Number(rangeInput.min || 0);
  const max = Number(rangeInput.max || 100);
  const step = Number(rangeInput.step || 1);
  let ghostNorm = (Number(rangeInput.value) - min) / Math.max(1e-6, max - min);
  let bend = 0;

  const wrap = document.createElement('div');
  wrap.className = 'dream-filament-wrap' + (compact ? ' is-compact' : '');
  wrap.style.width = `${width}px`;

  const svg = svgEl('svg', {
    class: 'dream-filament-svg',
    viewBox: '0 0 120 24',
    preserveAspectRatio: 'none',
    'aria-hidden': 'true'
  });

  // Graduação harmônica de fundo
  const tickGroup = svgEl('g', { class: 'filament-ticks' });
  for (let i = 0; i < ticks; i++) {
    const x = 8 + (i / Math.max(1, ticks - 1)) * 104;
    const tall = i === 0 || i === ticks - 1 || i === Math.floor(ticks / 2);
    tickGroup.appendChild(svgEl('line', {
      x1: x.toFixed(1),
      y1: tall ? 4 : 8,
      x2: x.toFixed(1),
      y2: tall ? 20 : 16
    }));
  }

  const slotLine = svgEl('line', { class: 'filament-slot', x1: 8, y1: 12, x2: 112, y2: 12 });
  const glowPath = svgEl('path', { class: 'filament-glow', d: 'M 8 12 Q 36 12 60 12' });
  const corePath = svgEl('path', { class: 'filament-core', d: 'M 8 12 Q 36 12 60 12' });
  const ghostDot = svgEl('circle', { class: 'filament-ghost', cx: 60, cy: 12, r: 2.6 });
  const thumbRing = svgEl('circle', { class: 'filament-thumb-ring', cx: 60, cy: 12, r: 6.2 });
  const thumbDot = svgEl('circle', { class: 'filament-thumb-dot', cx: 60, cy: 12, r: 2.5 });

  svg.append(tickGroup, slotLine, glowPath, corePath, ghostDot, thumbRing, thumbDot);

  const parent = rangeInput.parentElement;
  parent.insertBefore(wrap, rangeInput);
  wrap.append(svg, rangeInput);
  rangeInput.classList.add('dream-filament-native');

  function getNorm() {
    return Math.max(0, Math.min(1, (Number(rangeInput.value) - min) / Math.max(1e-6, max - min)));
  }

  function render(bendOffset = 0) {
    const norm = getNorm();
    const x = 8 + norm * 104;
    const gx = 8 + ghostNorm * 104;
    const midX = 8 + (x - 8) * 0.55;
    const midY = 12 + Math.max(-5, Math.min(5, bendOffset));
    const d = `M 8 12 Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${x.toFixed(1)} 12`;
    glowPath.setAttribute('d', d);
    corePath.setAttribute('d', d);
    ghostDot.setAttribute('cx', gx.toFixed(1));
    thumbRing.setAttribute('cx', x.toFixed(1));
    thumbDot.setAttribute('cx', x.toFixed(1));
  }

  let lastVal = Number(rangeInput.value);
  let decayTimer = null;

  rangeInput.addEventListener('pointerdown', () => {
    ghostNorm = getNorm();
    wrap.classList.add('is-dragging');
  });
  rangeInput.addEventListener('pointerup', () => {
    wrap.classList.remove('is-dragging');
    bend = 0;
    render(0);
  });
  rangeInput.addEventListener('input', () => {
    const cur = Number(rangeInput.value);
    const delta = (cur - lastVal) / Math.max(step, 1);
    lastVal = cur;
    bend = Math.max(-4.5, Math.min(4.5, delta * 1.6));
    render(bend);
    clearTimeout(decayTimer);
    decayTimer = setTimeout(() => { bend = 0; render(0); }, 140);
  });

  render(0);
  return {
    sync: () => {
      ghostNorm = getNorm();
      render(0);
    }
  };
}

/**
 * 3. DreamOrbitalDial — dial rotativo vetorial com dois anéis moiré concêntricos
 *    que giram em razão diferencial (1 : -0.62) criando interferência óptica.
 */
export function mountOrbitalDial(container, {
  label = 'Azimute',
  min = 0,
  max = 360,
  value = 0,
  unit = '°',
  onChange = () => {}
} = {}) {
  if (!container) return null;
  let current = Math.max(min, Math.min(max, value));

  const wrap = document.createElement('div');
  wrap.className = 'dream-orbital-dial';
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'slider');
  wrap.setAttribute('aria-label', label);
  wrap.setAttribute('aria-valuemin', String(min));
  wrap.setAttribute('aria-valuemax', String(max));
  wrap.setAttribute('aria-valuenow', String(Math.round(current)));

  const svg = svgEl('svg', { class: 'orbital-svg', viewBox: '0 0 72 72', 'aria-hidden': 'true' });
  const outerRing = svgEl('circle', {
    class: 'orbital-ring-outer',
    cx: 36, cy: 36, r: 30,
    'stroke-dasharray': '7 5'
  });
  const innerRing = svgEl('circle', {
    class: 'orbital-ring-inner',
    cx: 36, cy: 36, r: 22,
    'stroke-dasharray': '4 4'
  });
  const arcBg = svgEl('circle', { class: 'orbital-arc-bg', cx: 36, cy: 36, r: 15 });
  const arcVal = svgEl('circle', {
    class: 'orbital-arc-val',
    cx: 36, cy: 36, r: 15,
    'stroke-dasharray': '94.25',
    'stroke-dashoffset': '94.25'
  });
  const pointer = svgEl('line', { class: 'orbital-pointer', x1: 36, y1: 36, x2: 36, y2: 14 });
  const center = svgEl('circle', { class: 'orbital-center', cx: 36, cy: 36, r: 4 });

  svg.append(outerRing, innerRing, arcBg, arcVal, pointer, center);

  const meta = document.createElement('div');
  meta.className = 'orbital-meta';
  const lbl = document.createElement('span');
  lbl.className = 'orbital-label';
  lbl.textContent = label;
  const valEl = document.createElement('strong');
  valEl.className = 'orbital-val';
  meta.append(lbl, valEl);

  wrap.append(svg, meta);
  container.replaceChildren(wrap);

  function render() {
    const norm = (current - min) / Math.max(1e-6, max - min);
    const deg = norm * 360;
    outerRing.setAttribute('transform', `rotate(${deg.toFixed(1)} 36 36)`);
    innerRing.setAttribute('transform', `rotate(${(-deg * 0.62).toFixed(1)} 36 36)`);
    pointer.setAttribute('transform', `rotate(${deg.toFixed(1)} 36 36)`);
    arcVal.setAttribute('stroke-dashoffset', (94.25 * (1 - norm)).toFixed(2));
    valEl.textContent = `${Math.round(current)}${unit}`;
    wrap.setAttribute('aria-valuenow', String(Math.round(current)));
  }

  function setValue(next, emit = true) {
    current = Math.max(min, Math.min(max, next));
    render();
    if (emit) onChange(current);
  }

  let dragging = false;
  let startY = 0;
  let startVal = current;

  wrap.addEventListener('pointerdown', (ev) => {
    dragging = true;
    startY = ev.clientY;
    startVal = current;
    wrap.setPointerCapture(ev.pointerId);
    wrap.classList.add('is-dragging');
  });
  wrap.addEventListener('pointermove', (ev) => {
    if (!dragging) return;
    const dy = startY - ev.clientY;
    const span = max - min;
    setValue(startVal + (dy / 140) * span, true);
  });
  wrap.addEventListener('pointerup', () => {
    dragging = false;
    wrap.classList.remove('is-dragging');
  });
  wrap.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    const step = (max - min) / 36;
    setValue(current + (ev.deltaY < 0 ? step : -step), true);
  }, { passive: false });
  wrap.addEventListener('keydown', (ev) => {
    const step = (max - min) / 24;
    if (ev.key === 'ArrowUp' || ev.key === 'ArrowRight') { ev.preventDefault(); setValue(current + step, true); }
    else if (ev.key === 'ArrowDown' || ev.key === 'ArrowLeft') { ev.preventDefault(); setValue(current - step, true); }
  });

  render();
  return {
    setValue: (v) => setValue(v, false),
    getValue: () => current
  };
}

/**
 * 4. DreamPrismSelector — trilho magnético com lente refrativa deslizante
 *    espelhado em um <select> nativo oculto para compatibilidade total.
 */
export function mountPrismSelector(selectEl, { shortLabels = null } = {}) {
  if (!selectEl || !selectEl.parentElement) return null;
  if (selectEl.dataset.prismMounted === '1') return null;
  selectEl.dataset.prismMounted = '1';

  const track = document.createElement('div');
  track.className = 'dream-prism-track';
  track.setAttribute('role', 'radiogroup');
  track.setAttribute('aria-label', selectEl.getAttribute('aria-label') || 'Seletor');

  const lens = document.createElement('span');
  lens.className = 'dream-prism-lens';
  lens.setAttribute('aria-hidden', 'true');
  track.appendChild(lens);

  const buttons = [];
  const options = Array.from(selectEl.options);
  options.forEach((opt, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dream-prism-opt';
    btn.setAttribute('role', 'radio');
    btn.dataset.value = opt.value;
    btn.textContent = (shortLabels && shortLabels[opt.value]) || opt.textContent.replace(/^Curva:\s*/i, '');
    btn.addEventListener('click', () => {
      selectEl.value = opt.value;
      selectEl.dispatchEvent(new Event('change', { bubbles: true }));
      sync();
    });
    buttons.push(btn);
    track.appendChild(btn);
  });

  selectEl.parentElement.insertBefore(track, selectEl);
  selectEl.hidden = true;

  function sync() {
    const activeIdx = Math.max(0, buttons.findIndex((b) => b.dataset.value === selectEl.value));
    buttons.forEach((b, i) => {
      const on = i === activeIdx;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-checked', String(on));
    });
    const activeBtn = buttons[activeIdx];
    if (activeBtn && activeBtn.offsetWidth > 0) {
      lens.style.width = `${activeBtn.offsetWidth}px`;
      lens.style.transform = `translateX(${activeBtn.offsetLeft - 2}px)`;
    } else {
      const pct = (100 / Math.max(1, buttons.length));
      lens.style.width = `${pct}%`;
      lens.style.transform = `translateX(${activeIdx * 100}%)`;
    }
  }

  selectEl.addEventListener('change', sync);
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(sync);
  else sync();

  return { sync, element: track };
}

/**
 * 5. DreamEclipseToggle — injeta um ícone vetorial de eclipse (dois discos sobrepostos)
 *    dentro de botões binários críticos (Clock, Limiter, 3D HRTF, Rec).
 */
export function attachEclipseIcon(buttonEl) {
  if (!buttonEl || buttonEl.dataset.eclipseAttached === '1') return null;
  buttonEl.dataset.eclipseAttached = '1';
  buttonEl.classList.add('dream-eclipse-btn');

  const svg = svgEl('svg', {
    class: 'eclipse-svg',
    viewBox: '0 0 18 18',
    'aria-hidden': 'true'
  });
  const corona = svgEl('circle', { class: 'eclipse-corona', cx: 9, cy: 9, r: 6.5 });
  const moon = svgEl('circle', { class: 'eclipse-moon', cx: 11.5, cy: 9, r: 4.8 });
  svg.append(corona, moon);

  buttonEl.insertBefore(svg, buttonEl.firstChild);
  return svg;
}
