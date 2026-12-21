/**
 * tape-canvas.js (v1.5.0) — Órbitas Não-Euclidianas & Matéria dos Sonhos (1–8 Órbitas)
 * - Abandona círculos concêntricos cartesianos em favor de contornos orgânicos vivos (superfórmula/harmônicos)
 * - Hit-testing exato sobre as curvas deformadas (scrub, clique e duplo-clique preservados 100%)
 * - Núcleo central fluido em nó toroidal respirante + arcos de ressonância Bézier entre cabeçotes
 * - Filamentos de luz líquida e fragmentos luminosos tangentes à curva real de cada órbita
 */

function readPalette() {
  const cs = getComputedStyle(document.documentElement);
  const g = (v, fb) => (cs.getPropertyValue(v) || '').trim() || fb;
  const light = document.documentElement.dataset.mode === 'light';
  return {
    accent: g('--accent', '#dfb86c'),
    accent2: g('--accent-2', '#c8a3de'),
    ink: g('--text', '#f3e5d0'),
    muted: g('--text-muted', '#bfb3a3'),
    danger: g('--danger', '#ef4444'),
    light,
    ringBase: light ? 'rgba(42, 30, 18, 0.16)' : 'rgba(243, 229, 208, 0.12)',
    brassHair: light ? 'rgba(154, 91, 19, 0.38)' : 'rgba(223, 184, 108, 0.36)',
    silkFill: light ? 'rgba(42, 30, 18, 0.035)' : 'rgba(0, 0, 0, 0.20)',
    orbitColors: [
      g('--accent', '#dfb86c'),
      '#7bb8de',
      g('--accent-2', '#c8a3de'),
      '#5ea394',
      '#d98b5f',
      '#8da6d6',
      '#c97882',
      '#a8b878'
    ]
  };
}

export class TapeCanvasRenderer {
  constructor(canvas, getState, onSelectReel, onScrubReel, onToggleMute) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.getState = getState;
    this.onSelectReel = onSelectReel;
    this.onScrubReel = onScrubReel;
    this.onToggleMute = onToggleMute;
    this.rafId = null;
    this.t = 0;
    this.draggingReel = -1;
    this.bindPointer();
  }

  getGeometry(rect) {
    const state = this.getState();
    const count = Math.max(1, Math.min(8, state.activeCount || state.reels.length || 4));
    const cx = rect.width * 0.5;
    const cy = rect.height * 0.5;
    const maxR = Math.min(rect.width, rect.height) * 0.39;
    const minR = count === 1 ? maxR * 0.62 : maxR * (count >= 6 ? 0.23 : 0.29);
    const step = count > 1 ? (maxR - minR) / (count - 1) : 0;
    return { count, cx, cy, maxR, minR, step };
  }

  /**
   * Computes a non-Euclidean organic dream-matter contour point for orbit `i` at polar angle `angle`.
   * Both renderer and pointer hit-testing share this exact equation so scrubbing stays 100% faithful.
   */
  orbitPoint(i, angle, geom, level = 0) {
    const { cx, cy, minR, step } = geom;
    const baseR = minR + i * step;
    const seed = (i + 1) * 1.6180339;
    const lobeA = 2 + (i % 3);          // 2, 3, 4 lobes
    const lobeB = 3 + ((i * 2) % 4);    // 3, 5, 3, 5 secondary asymmetry
    const drift = this.t * (0.28 + (i % 3) * 0.09) * (i % 2 === 0 ? 1 : -1);

    // Organic harmonic deformation (breaks rigid circles cleanly while remaining non-self-intersecting)
    const warp =
      0.115 * Math.sin(lobeA * angle + drift + seed) +
      0.068 * Math.cos(lobeB * angle - drift * 0.72 + seed * 1.7) +
      0.032 * Math.sin((lobeA + lobeB) * angle + this.t * 0.6 + i);
    const breath = level * 0.075 * Math.sin(angle * 4 - this.t * 3.4 + i);
    const r = baseR * (1 + warp + breath);

    // Gentle per-orbit elliptic shear & slow precession
    const tilt = i * 0.42 + Math.sin(this.t * 0.14 + i) * 0.18;
    const sx = 1.07;
    const sy = 0.91;
    const lx = Math.cos(angle) * r * sx;
    const ly = Math.sin(angle) * r * sy;
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    return {
      x: cx + lx * ct - ly * st,
      y: cy + lx * st + ly * ct
    };
  }

  hitTestRing(ev) {
    const rect = this.canvas.getBoundingClientRect();
    const geom = this.getGeometry(rect);
    const mx = ev.clientX - rect.left;
    const my = ev.clientY - rect.top;

    let closestReel = 0;
    let closestPhase = 0;
    let bestDist = Infinity;

    const samples = 72;
    for (let i = 0; i < geom.count; i++) {
      for (let s = 0; s < samples; s++) {
        const phase = s / samples;
        const a = phase * Math.PI * 2 - Math.PI * 0.5;
        const pt = this.orbitPoint(i, a, geom, 0);
        const d = Math.hypot(mx - pt.x, my - pt.y);
        if (d < bestDist) {
          bestDist = d;
          closestReel = i;
          closestPhase = phase;
        }
      }
    }

    const hitTol = geom.count === 1 ? 48 : Math.max(18, geom.step * 0.68);
    return { hit: bestDist < hitTol, reel: closestReel, phase: closestPhase };
  }

  bindPointer() {
    this.canvas.addEventListener('pointerdown', (ev) => {
      const { hit, reel, phase } = this.hitTestRing(ev);
      if (!hit) return;
      this.canvas.setPointerCapture(ev.pointerId);
      this.draggingReel = reel;
      this.onSelectReel?.(reel);
      this.onScrubReel?.(reel, phase);
    });
    this.canvas.addEventListener('pointermove', (ev) => {
      if (this.draggingReel < 0 || ev.buttons === 0) return;
      const rect = this.canvas.getBoundingClientRect();
      const geom = this.getGeometry(rect);
      const mx = ev.clientX - rect.left;
      const my = ev.clientY - rect.top;
      let bestPhase = 0;
      let bestDist = Infinity;
      const samples = 96;
      for (let s = 0; s < samples; s++) {
        const phase = s / samples;
        const a = phase * Math.PI * 2 - Math.PI * 0.5;
        const pt = this.orbitPoint(this.draggingReel, a, geom, 0);
        const d = Math.hypot(mx - pt.x, my - pt.y);
        if (d < bestDist) { bestDist = d; bestPhase = phase; }
      }
      this.onScrubReel?.(this.draggingReel, bestPhase);
    });
    const end = () => { this.draggingReel = -1; };
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);
    this.canvas.addEventListener('dblclick', (ev) => {
      const { hit, reel } = this.hitTestRing(ev);
      if (hit) this.onToggleMute?.(reel);
    });
  }

  start() {
    if (this.rafId) return;
    const loop = () => {
      this.t += 0.016;
      this.draw();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  drawShard(ctx, x, y, r, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.moveTo(r * 1.45, 0);
    ctx.quadraticCurveTo(0, -r * 0.72, -r * 1.05, 0);
    ctx.quadraticCurveTo(0, r * 0.72, r * 1.45, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  drawDreamCore(ctx, cx, cy, r, pal, spin, totalEnergy) {
    ctx.save();
    ctx.translate(cx, cy);

    // Breathing dream-nebula aura
    const aura = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r * (1.7 + totalEnergy * 0.5));
    aura.addColorStop(0, `${pal.accent}42`);
    aura.addColorStop(0.5, `${pal.accent2}20`);
    aura.addColorStop(1, 'transparent');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, r * (1.7 + totalEnergy * 0.5), 0, Math.PI * 2);
    ctx.fill();

    // Two intertwined non-Euclidean fluid torus-knot ribbons
    for (let layer = 0; layer < 2; layer++) {
      ctx.beginPath();
      const segs = 90;
      const p = layer === 0 ? 3 : 2;
      const q = layer === 0 ? 5 : 3;
      const radBase = r * (layer === 0 ? 0.88 : 0.62) * (1 + totalEnergy * 0.16);
      const ph = spin * (layer === 0 ? 0.35 : -0.48) + layer * 1.2;
      for (let s = 0; s <= segs; s++) {
        const u = (s / segs) * Math.PI * 2;
        const rr = radBase * (0.68 + 0.32 * Math.cos(q * u + ph));
        const px = Math.cos(p * u + ph * 0.5) * rr;
        const py = Math.sin(p * u + ph * 0.5) * rr * 0.86;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = layer === 0 ? pal.accent : pal.accent2;
      ctx.globalAlpha = layer === 0 ? 0.62 + totalEnergy * 0.25 : 0.45 + totalEnergy * 0.25;
      ctx.lineWidth = layer === 0 ? 1.45 : 1.05;
      ctx.stroke();
    }

    // Obsidian sanctuary core disk
    ctx.globalAlpha = 1;
    ctx.fillStyle = pal.light ? 'rgba(252,247,238,0.86)' : 'rgba(13,9,7,0.82)';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.46, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = pal.brassHair;
    ctx.lineWidth = 1.1;
    ctx.stroke();

    ctx.restore();
  }

  draw() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = this.canvas.clientWidth || 360;
    const h = this.canvas.clientHeight || 360;
    if (this.canvas.width !== Math.floor(w * dpr) || this.canvas.height !== Math.floor(h * dpr)) {
      this.canvas.width = Math.floor(w * dpr);
      this.canvas.height = Math.floor(h * dpr);
    }

    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const pal = readPalette();
    const state = this.getState();
    const geom = this.getGeometry({ width: w, height: h });
    const { count, cx, cy, maxR, minR, step } = geom;

    let totalEnergy = 0;
    for (let i = 0; i < count; i++) {
      if (!state.reels[i]?.muted) totalEnergy += Math.min(1, (state.levels[i] || 0) * 3.2);
    }
    totalEnergy = Math.min(1, totalEnergy / Math.max(1, count));

    // 1. Atmospheric Dream-Field Wash
    const bgGrad = ctx.createRadialGradient(cx, cy, minR * 0.15, cx, cy, maxR * 1.32);
    bgGrad.addColorStop(0, `${pal.accent}1f`);
    bgGrad.addColorStop(0.48, `${pal.accent2}10`);
    bgGrad.addColorStop(1, 'transparent');
    ctx.fillStyle = bgGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, maxR * 1.32, 0, Math.PI * 2);
    ctx.fill();

    // 2. Asymmetric Floating Horizon Arcs (replaces rigid Cartesian compass ticks)
    ctx.save();
    for (let k = 0; k < 5; k++) {
      const a0 = this.t * (0.04 + k * 0.015) * (k % 2 === 0 ? 1 : -1) + k * 1.35;
      const span = 0.45 + (k % 3) * 0.28;
      const rad = maxR * (1.06 + (k % 2) * 0.055);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rad * 1.06, rad * 0.94, k * 0.55, a0, a0 + span);
      ctx.strokeStyle = k % 2 === 0 ? pal.brassHair : pal.ringBase;
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = k === 0 ? 1.3 : 0.85;
      ctx.stroke();
    }
    ctx.restore();

    const activeHeads = [];
    const segs = 128;

    // 3. Non-Euclidean Organic Dream Orbits (1..8)
    for (let i = 0; i < count; i++) {
      const reel = state.reels[i];
      if (!reel) continue;
      const isActive = state.activeReel === i;
      const color = pal.orbitColors[i % pal.orbitColors.length];
      const phase = state.running ? (state.phases[i] || 0) : ((this.t * 0.03 * (i + 1)) % 1);
      const level = Math.min(1, (state.levels[i] || 0) * 3.8);
      const headAngle = phase * Math.PI * 2 - Math.PI * 0.5;

      // Sample full organic contour once
      const pts = [];
      for (let s = 0; s <= segs; s++) {
        const a = (s / segs) * Math.PI * 2 - Math.PI * 0.5;
        pts.push(this.orbitPoint(i, a, geom, reel.muted ? 0 : level));
      }

      // Soft recessed silk-matter ribbon body
      ctx.save();
      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.strokeStyle = pal.silkFill;
      ctx.lineWidth = count >= 6 ? 7 : isActive ? 13 : 9;
      ctx.stroke();

      // Primary sculpted contour hairline
      ctx.strokeStyle = reel.muted ? pal.ringBase : color;
      ctx.globalAlpha = reel.muted ? 0.22 : isActive ? 0.72 : 0.34;
      ctx.lineWidth = isActive ? 1.85 : 1.05;
      ctx.stroke();

      // Whisper-thin harmonic echo shadow-contour (offset phase)
      if (!reel.muted && (isActive || level > 0.03)) {
        ctx.beginPath();
        for (let s = 0; s <= segs; s++) {
          const a = (s / segs) * Math.PI * 2 - Math.PI * 0.5;
          const p = pts[s];
          const wave = Math.sin(a * (5 + (i % 4) * 2) - this.t * (2.6 + i * 0.5)) * (2.5 + level * 12);
          const nx = (p.x - cx) / Math.max(1, Math.hypot(p.x - cx, p.y - cy));
          const ny = (p.y - cy) / Math.max(1, Math.hypot(p.x - cx, p.y - cy));
          const ex = p.x + nx * wave;
          const ey = p.y + ny * wave;
          if (s === 0) ctx.moveTo(ex, ey);
          else ctx.lineTo(ex, ey);
        }
        ctx.closePath();
        ctx.strokeStyle = color;
        ctx.globalAlpha = isActive ? 0.34 + level * 0.36 : 0.16 + level * 0.25;
        ctx.lineWidth = 0.95;
        ctx.stroke();
      }

      // Loop In / Out organic span & crescent anchors
      const loopStart = reel.loopStart || 0;
      const loopEnd = reel.loopEnd ?? 1;
      if (loopStart > 0.01 || loopEnd < 0.99) {
        const s0 = Math.floor(loopStart * segs);
        const s1 = Math.max(s0 + 1, Math.floor(loopEnd * segs));
        ctx.beginPath();
        for (let s = s0; s <= s1; s++) {
          const p = pts[s % segs];
          if (s === s0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.strokeStyle = color;
        ctx.globalAlpha = isActive ? 0.42 : 0.22;
        ctx.lineWidth = isActive ? 6.5 : 4.2;
        ctx.stroke();

        const pIn = pts[s0 % segs];
        const pOut = pts[s1 % segs];
        ctx.fillStyle = pal.accent;
        ctx.globalAlpha = 0.9;
        ctx.beginPath(); ctx.arc(pIn.x, pIn.y, 3.2, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(pOut.x, pOut.y, 3.2, 0, Math.PI * 2); ctx.fill();
      }

      // Liquid-light comet wake following the exact non-Euclidean contour
      const tailSteps = Math.max(8, Math.round(14 + level * 22));
      const dir = reel.speed < 0 ? 1 : -1;
      const headIdx = Math.floor((((phase % 1) + 1) % 1) * segs);
      ctx.lineCap = 'round';
      for (let k = 0; k < tailSteps; k++) {
        const idxA = (headIdx + dir * k + segs * 4) % segs;
        const idxB = (headIdx + dir * (k + 1) + segs * 4) % segs;
        const frac = 1 - k / tailSteps;
        ctx.beginPath();
        ctx.moveTo(pts[idxA].x, pts[idxA].y);
        ctx.lineTo(pts[idxB].x, pts[idxB].y);
        ctx.strokeStyle = reel.muted ? pal.muted : color;
        ctx.globalAlpha = (reel.muted ? 0.2 : 0.85) * frac * frac;
        ctx.lineWidth = (isActive ? 5.2 : 3.2) * frac + level * 2.5 * frac;
        ctx.stroke();
      }
      ctx.restore();

      // Tangential Sculpted Luminous Shard Head
      const headPt = this.orbitPoint(i, headAngle, geom, reel.muted ? 0 : level);
      const nextPt = this.orbitPoint(i, headAngle + 0.04, geom, reel.muted ? 0 : level);
      const tangent = Math.atan2(nextPt.y - headPt.y, nextPt.x - headPt.x);
      if (!reel.muted && (level > 0.04 || state.running)) {
        activeHeads.push({ x: headPt.x, y: headPt.y, color, level: Math.max(0.22, level) });
      }

      ctx.save();
      const headR = isActive ? 7.6 : 5.2;
      const headCol = state.overdub && isActive ? pal.danger : reel.muted ? pal.muted : color;
      const auraGrad = ctx.createRadialGradient(headPt.x, headPt.y, 1, headPt.x, headPt.y, headR * 2.8);
      auraGrad.addColorStop(0, headCol);
      auraGrad.addColorStop(1, 'transparent');
      ctx.globalAlpha = reel.muted ? 0.14 : 0.55 + level * 0.35;
      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.arc(headPt.x, headPt.y, headR * 2.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 1;
      ctx.fillStyle = headCol;
      this.drawShard(ctx, headPt.x, headPt.y, headR, tangent);
      ctx.fillStyle = pal.ink;
      ctx.beginPath();
      ctx.arc(headPt.x, headPt.y, headR * 0.32, 0, Math.PI * 2);
      ctx.fill();

      // v2.0 Dual-Head Canon secondary glowing diamond head
      if ((state.dualHeadOffset || 0) > 0.005 && !reel.muted) {
        const canonAngle = ((phase + state.dualHeadOffset) % 1) * Math.PI * 2 - Math.PI * 0.5;
        const cPt = this.orbitPoint(i, canonAngle, geom, level);
        ctx.fillStyle = pal.accent2;
        ctx.globalAlpha = 0.78;
        this.drawShard(ctx, cPt.x, cPt.y, headR * 0.68, tangent + 0.3);
      }
      ctx.restore();

      // Quiet floating telemetry tag anchored near top lobe
      if (isActive || count <= 5) {
        const topPt = this.orbitPoint(i, -Math.PI * 0.5, geom, 0);
        ctx.fillStyle = isActive ? pal.ink : pal.muted;
        ctx.font = isActive ? '600 9.5px ui-monospace, monospace' : '8.5px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`R${i + 1} · ${reel.lengthSec.toFixed(1)}s · ${reel.speed.toFixed(2)}×${reel.muted ? ' [M]' : ''}`, topPt.x, topPt.y - 8);
      }
    }

    // 4. Curved Bezier Resonance Filaments & Magnetic Crosstalk Sparks
    if (activeHeads.length >= 2) {
      const xtalk = state.crosstalk || 0;
      ctx.save();
      for (let a = 0; a < activeHeads.length; a++) {
        const b = (a + 1) % activeHeads.length;
        const hA = activeHeads[a];
        const hB = activeHeads[b];
        const dist = Math.hypot(hA.x - hB.x, hA.y - hB.y);
        const spark = xtalk > 0.02 && dist < maxR * 0.55;
        const g = ctx.createLinearGradient(hA.x, hA.y, hB.x, hB.y);
        g.addColorStop(0, spark ? pal.accent : hA.color);
        g.addColorStop(1, spark ? pal.accent2 : hB.color);
        ctx.strokeStyle = g;
        ctx.globalAlpha = spark ? Math.min(0.85, 0.35 + xtalk * 0.55) : Math.min(0.36, (hA.level + hB.level) * 0.18);
        ctx.lineWidth = spark ? 1.8 + xtalk * 1.4 : 1.05;
        ctx.beginPath();
        ctx.moveTo(hA.x, hA.y);
        ctx.quadraticCurveTo(
          cx + Math.sin(this.t * (spark ? 6 : 1) + a) * (spark ? 38 : 26),
          cy + Math.cos(this.t * (spark ? 6 : 1) + b) * (spark ? 38 : 26),
          hB.x,
          hB.y
        );
        ctx.stroke();
      }
      ctx.restore();
    }

    // 5. Morphing Dream-Core Hub
    this.drawDreamCore(ctx, cx, cy, Math.max(24, minR * 0.54), pal, state.running ? this.t : this.t * 0.25, totalEnergy);

    ctx.fillStyle = state.freeze ? pal.accent2 : state.overdub ? pal.danger : pal.ink;
    ctx.font = '700 9.5px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(state.freeze ? 'FREEZE' : state.overdub ? 'OVERDUB' : state.running ? `R${state.activeReel + 1}/${count}` : `${count} ÓRBITAS`, cx, cy);
  }
}
