/* kinetix-canvas.js (v1.5.0) — Singularidade Não-Euclidiana & Hiper-Artefato Exótico
 * - Substitui a estrela simétrica por uma singularidade gravitacional alienígena:
 *   horizonte de eventos escuro, malha 4D-projetada em nó estranho assimétrico,
 *   arcos fraturados de lente gravitacional e tentáculos curvos de força que alcançam os corpos
 * - Renderização simultânea de Pêndulos + Órbitas + Partículas mesclados
 * - Onda de choque radial do Excitador Global + Portais tonais gravados (0–12 zonas)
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
    light,
    voidCore: light ? 'rgba(28, 22, 18, 0.92)' : 'rgba(6, 5, 8, 0.94)',
    ring: light ? 'rgba(28, 23, 18, 0.14)' : 'rgba(243, 229, 208, 0.12)',
    brassHair: light ? 'rgba(154, 91, 19, 0.36)' : 'rgba(223, 184, 108, 0.36)',
    arm: light ? 'rgba(28, 23, 18, 0.60)' : 'rgba(243, 229, 208, 0.58)',
    zoneIdle: light ? 'rgba(28, 23, 18, 0.045)' : 'rgba(255, 255, 255, 0.035)',
    colors: [g('--accent', '#dfb86c'), '#7bb8de', g('--accent-2', '#c8a3de'), '#5ea394', '#d98b5f', '#8da6d6', '#c97882', '#a8b878']
  };
}

export class KinetixCanvasView {
  constructor(canvas, engine, isZoneEditMode) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.engine = engine;
    this.isZoneEditMode = isZoneEditMode || (() => false);
    this.t = 0;
    this.bindPointer();
  }

  toNorm(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const scale = Math.min(rect.width, rect.height) * 0.44;
    return {
      nx: (clientX - rect.left - rect.width * 0.5) / scale,
      ny: (clientY - rect.top - rect.height * 0.5) / scale
    };
  }

  bindPointer() {
    this.canvas.addEventListener('pointerdown', (ev) => {
      this.canvas.setPointerCapture(ev.pointerId);
      const { nx, ny } = this.toNorm(ev.clientX, ev.clientY);
      if (this.isZoneEditMode()) {
        if (ev.shiftKey) { this.engine.removeZoneNear(nx, ny); return; }
        const hit = this.engine.beginZoneDrag(nx, ny);
        if (!hit && this.engine.zones.length < 12) {
          this.engine.addZone(nx, ny, (this.engine.zones.length * 3) % 12);
        }
        return;
      }
      this.engine.beginDrag(nx, ny);
    });
    this.canvas.addEventListener('dblclick', (ev) => {
      if (!this.isZoneEditMode()) return;
      const { nx, ny } = this.toNorm(ev.clientX, ev.clientY);
      this.engine.removeZoneNear(nx, ny);
    });
    this.canvas.addEventListener('pointermove', (ev) => {
      const { nx, ny } = this.toNorm(ev.clientX, ev.clientY);
      if (this.engine.dragZone) { this.engine.moveZoneDrag(nx, ny); return; }
      if (this.engine.dragTarget !== null) this.engine.moveDrag(nx, ny);
    });
    const end = () => { this.engine.endDrag(); this.engine.endZoneDrag(); };
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);
  }

  drawDiamond(ctx, x, y, r, rot = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.68, 0);
    ctx.lineTo(0, r);
    ctx.lineTo(-r * 0.68, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /**
   * Exotic Non-Euclidean Gravitational Singularity & 4D-Projected Hyper-Artifact Core
   */
  drawCentralSingularity(ctx, cx, cy, scale, pal, metrics) {
    const energy = metrics.kineticEnergy || 0;
    const shock = this.engine.shockwave || 0;
    const coreR = Math.max(24, scale * 0.16) * (1 + energy * 0.22 + shock * 0.28);

    ctx.save();

    // 1. Deep Abyssal Gravitational Well Halo
    const aura = ctx.createRadialGradient(cx, cy, coreR * 0.35, cx, cy, scale * 1.18);
    aura.addColorStop(0, `${pal.accent2}32`);
    aura.addColorStop(0.22, `${pal.accent}1c`);
    aura.addColorStop(0.58, `${pal.colors[3]}0a`);
    aura.addColorStop(1, 'transparent');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, cy, scale * 1.18, 0, Math.PI * 2);
    ctx.fill();

    // 2. Subtle Broken Horizon Arcs (replaces rigid Cartesian bullseye circles)
    ctx.save();
    for (let k = 0; k < 6; k++) {
      const r = scale * (0.42 + k * 0.105);
      const a0 = this.t * (0.06 + k * 0.018) * (k % 2 === 0 ? 1 : -1) + k * 1.18;
      const span = 0.55 + (k % 3) * 0.38;
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * (1.03 - (k % 2) * 0.06), r * (0.97 + (k % 2) * 0.05), k * 0.48, a0, a0 + span);
      ctx.strokeStyle = k % 3 === 0 ? pal.brassHair : pal.ring;
      ctx.globalAlpha = k % 3 === 0 ? 0.52 : 0.32;
      ctx.lineWidth = k % 3 === 0 ? 1.25 : 0.75;
      ctx.stroke();
    }
    ctx.restore();

    // 3. Asymmetric 4D-Projected Morphing Hyper-Torus / Strange Attractor Ribbons
    ctx.save();
    ctx.translate(cx, cy);
    const ribbons = [
      { p: 3, q: 7, rad: coreR * 2.15, col: pal.accent, spd: 0.34, alpha: 0.52, lw: 1.35 },
      { p: 2, q: 5, rad: coreR * 1.65, col: pal.accent2, spd: -0.46, alpha: 0.48, lw: 1.15 },
      { p: 5, q: 8, rad: coreR * 1.22, col: pal.colors[3], spd: 0.62, alpha: 0.42, lw: 0.95 }
    ];
    for (let ri = 0; ri < ribbons.length; ri++) {
      const rb = ribbons[ri];
      const segs = 120;
      const tilt = this.t * rb.spd * 0.5 + ri * 1.04;
      const ct = Math.cos(tilt);
      const st = Math.sin(tilt);
      ctx.beginPath();
      for (let s = 0; s <= segs; s++) {
        const u = (s / segs) * Math.PI * 2;
        const w4 = Math.sin(rb.q * u + this.t * rb.spd * 2.1 + ri * 2.0);
        const depth = 0.62 + 0.38 * Math.cos(rb.p * u - this.t * rb.spd * 1.3);
        const rr = rb.rad * (0.58 + 0.34 * w4 + 0.14 * Math.sin((rb.p + rb.q) * u + this.t));
        const x3 = Math.cos(u * 2 + this.t * rb.spd) * rr;
        const y3 = Math.sin(u * 3 - this.t * rb.spd * 0.8) * rr * depth;
        const px = x3 * ct - y3 * st;
        const py = x3 * st + y3 * ct;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = rb.col;
      ctx.globalAlpha = rb.alpha + energy * 0.25;
      ctx.lineWidth = rb.lw;
      ctx.stroke();
    }

    // 4. Fractured Gravitational Lensing Shards orbiting in counter-phase
    for (let s = 0; s < 5; s++) {
      const ang = this.t * (0.42 + s * 0.11) * (s % 2 === 0 ? 1 : -1) + s * 1.256;
      const rx = coreR * (1.35 + s * 0.36);
      const ry = coreR * (0.56 + (s % 3) * 0.24);
      const span = 0.32 + (s % 2) * 0.24;
      ctx.save();
      ctx.rotate(ang * 0.35 + s * 0.72);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, ang, ang + span);
      ctx.strokeStyle = s % 2 === 0 ? pal.accent : pal.accent2;
      ctx.globalAlpha = 0.68 + energy * 0.25;
      ctx.lineWidth = 2.0 - s * 0.22;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Floating shard tip
      const tx = Math.cos(ang + span) * rx;
      const ty = Math.sin(ang + span) * ry;
      ctx.fillStyle = pal.ink;
      ctx.beginPath();
      ctx.arc(tx, ty, 2.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 5. Event-Horizon Obsidian Void + Chromatic Accretion Rim
    ctx.globalAlpha = 1;
    const rim = ctx.createRadialGradient(0, 0, coreR * 0.42, 0, 0, coreR * 0.98);
    rim.addColorStop(0, pal.voidCore);
    rim.addColorStop(0.62, pal.voidCore);
    rim.addColorStop(0.76, pal.accent);
    rim.addColorStop(0.88, `${pal.accent2}88`);
    rim.addColorStop(1, 'transparent');
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.arc(0, 0, coreR * 0.98, 0, Math.PI * 2);
    ctx.fill();

    // Inner writhing plasma eye slit (asymmetric alien iris)
    ctx.beginPath();
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const ir = coreR * (0.34 + 0.14 * Math.sin(3 * a + this.t * 1.8) + 0.08 * Math.cos(5 * a - this.t * 2.4));
      const px = Math.cos(a) * ir;
      const py = Math.sin(a) * ir * 0.72;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.strokeStyle = pal.accent;
    ctx.globalAlpha = 0.75;
    ctx.lineWidth = 1.1;
    ctx.stroke();

    ctx.restore();

    // 6. Global Exciter Warped Radial Shockwaves
    if (shock > 0.015) {
      for (let k = 0; k < 2; k++) {
        const rr = (1 - shock) * scale * (1.05 + k * 0.28) + coreR;
        ctx.beginPath();
        for (let s = 0; s <= 64; s++) {
          const a = (s / 64) * Math.PI * 2;
          const wobble = 1 + 0.06 * Math.sin(5 * a + this.t * 6 + k);
          const x = cx + Math.cos(a) * rr * wobble;
          const y = cy + Math.sin(a) * rr * wobble;
          if (s === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.strokeStyle = k === 0 ? pal.accent : pal.accent2;
        ctx.globalAlpha = shock * (k === 0 ? 0.78 : 0.45);
        ctx.lineWidth = k === 0 ? 2.2 : 1.3;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  draw(points, metrics) {
    this.t += 0.016;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = this.canvas.clientWidth || 360;
    const h = this.canvas.clientHeight || 260;
    if (this.canvas.width !== Math.floor(w * dpr) || this.canvas.height !== Math.floor(h * dpr)) {
      this.canvas.width = Math.floor(w * dpr);
      this.canvas.height = Math.floor(h * dpr);
    }

    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const pal = readPalette();
    const cx = w * 0.5;
    const cy = h * 0.5;
    const scale = Math.min(w, h) * 0.44;
    const editZones = this.isZoneEditMode();

    // Central Exotic Gravitational Singularity
    this.drawCentralSingularity(ctx, cx, cy, scale, pal, metrics);

    // Organic Curved Gravitational Plasma Tendrils reaching toward moving bodies
    ctx.save();
    for (let i = 0; i < Math.min(12, points.length); i++) {
      const pt = points[i];
      const px = cx + pt.x * scale;
      const py = cy + pt.y * scale;
      const dist = Math.hypot(pt.x, pt.y);
      const col = pal.colors[i % pal.colors.length];
      const midX = (cx + px) * 0.5 + Math.sin(this.t * 1.9 + i * 2.1) * 28;
      const midY = (cy + py) * 0.5 + Math.cos(this.t * 1.5 + i * 1.7) * 28;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.quadraticCurveTo(midX, midY, px, py);
      ctx.strokeStyle = col;
      ctx.globalAlpha = Math.max(0.06, 0.28 - dist * 0.16);
      ctx.lineWidth = 0.95;
      ctx.stroke();
    }
    ctx.restore();

    // v2.0 Placeable Force Fields (Attractor / Repulsor / Vortex)
    if (Array.isArray(this.engine.forceFields)) {
      for (const ff of this.engine.forceFields) {
        const fx = cx + ff.x * scale;
        const fy = cy + ff.y * scale;
        const fr = ff.r * scale * 0.52;
        const col = ff.type === 'attractor' ? pal.accent : ff.type === 'repulsor' ? '#e07a5f' : pal.accent2;
        ctx.save();
        ctx.translate(fx, fy);
        ctx.rotate(this.t * (ff.type === 'vortex' ? 1.8 : ff.type === 'attractor' ? -0.7 : 0.7));
        const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, fr);
        grad.addColorStop(0, col + '55');
        grad.addColorStop(1, 'transparent');
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.arc(0, 0, fr, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.4;
        for (let arm = 0; arm < 3; arm++) {
          const a0 = (arm / 3) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(0, 0, fr * 0.65, a0, a0 + 1.1);
          ctx.stroke();
        }
        ctx.fillStyle = pal.ink;
        ctx.font = '700 9px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(ff.type === 'attractor' ? '◉' : ff.type === 'repulsor' ? '✺' : '◎', 0, 0);
        ctx.restore();
      }
    }

    // Harmonic Trigger Zones (Engraved Portals)
    for (const z of this.engine.zones) {
      const zx = cx + z.x * scale;
      const zy = cy + z.y * scale;
      const zr = z.r * scale;

      ctx.save();
      ctx.beginPath();
      ctx.arc(zx, zy, zr, 0, Math.PI * 2);
      ctx.fillStyle = z.active ? pal.accent : pal.zoneIdle;
      if (z.active) ctx.globalAlpha = 0.26;
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.strokeStyle = z.active ? pal.accent : editZones ? pal.accent2 : pal.brassHair;
      ctx.lineWidth = z.active || editZones ? 2.1 : 1.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(zx, zy, zr * 0.82, 0, Math.PI * 2);
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = z.active ? pal.ink : pal.ring;
      ctx.globalAlpha = z.active ? 0.65 : 0.45;
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.globalAlpha = 1;
      ctx.fillStyle = pal.ink;
      ctx.font = '600 9.5px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`+${z.noteOffset}`, zx, zy + 3.5);
      ctx.restore();
    }

    // Luminous Comet Trails across ALL active layers
    this.engine.trails.forEach((trail, idx) => {
      if (trail.length < 2) return;
      const col = pal.colors[idx % pal.colors.length];
      for (let i = 1; i < trail.length; i++) {
        const frac = i / trail.length;
        ctx.beginPath();
        ctx.moveTo(cx + trail[i - 1].x * scale, cy + trail[i - 1].y * scale);
        ctx.lineTo(cx + trail[i].x * scale, cy + trail[i].y * scale);
        ctx.strokeStyle = col;
        ctx.globalAlpha = frac * 0.62;
        ctx.lineWidth = 1.0 + frac * 2.5;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    });

    // Layer 1: Articulated Multi-Link Pendulum Chains
    if (this.engine.activeLayers?.pendulum) {
      const chains = this.engine.getPendulumChains();
      chains.forEach((chain, pIdx) => {
        const col = pal.colors[pIdx % pal.colors.length];
        ctx.save();
        ctx.beginPath();
        chain.forEach((n, i) => {
          const px = cx + n.x * scale;
          const py = cy + n.y * scale;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.strokeStyle = pal.arm;
        ctx.lineWidth = 2.0;
        ctx.stroke();

        const pv = chain[0];
        ctx.fillStyle = pal.accent;
        this.drawDiamond(ctx, cx + pv.x * scale, cy + pv.y * scale, 5.2, 0);

        for (let i = 1; i < chain.length; i++) {
          const n = chain[i];
          const isTip = i === chain.length - 1;
          const px = cx + n.x * scale;
          const py = cy + n.y * scale;
          const r = isTip ? 8.8 : 5.4;
          ctx.beginPath();
          ctx.arc(px, py, r + 3.5, 0, Math.PI * 2);
          ctx.strokeStyle = col;
          ctx.globalAlpha = 0.35;
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.globalAlpha = 1;
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fillStyle = col;
          ctx.fill();
          ctx.beginPath();
          ctx.arc(px, py, r * 0.36, 0, Math.PI * 2);
          ctx.fillStyle = pal.ink;
          ctx.fill();
        }
        ctx.restore();
      });
    }

    // Layer 2: Orbiting Celestial Bodies
    if (this.engine.activeLayers?.orbit) {
      this.engine.bodies.forEach((b, idx) => {
        const col = pal.colors[(idx + 1) % pal.colors.length];
        const px = cx + b.x * scale;
        const py = cy + b.y * scale;
        const rad = 7.6;
        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, rad + 4, 0, Math.PI * 2);
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.38;
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = col;
        this.drawDiamond(ctx, px, py, rad * 1.15, this.t * 1.2 + idx);
        ctx.beginPath();
        ctx.arc(px, py, rad * 0.34, 0, Math.PI * 2);
        ctx.fillStyle = pal.ink;
        ctx.fill();
        ctx.restore();
      });
    }

    // Layer 3: Colliding Kinetic Particles
    if (this.engine.activeLayers?.particles) {
      this.engine.particles.forEach((pt, idx) => {
        const col = pal.colors[(idx + 3) % pal.colors.length];
        const px = cx + pt.x * scale;
        const py = cy + pt.y * scale;
        const rad = Math.max(4.8, pt.r * scale * 0.85);
        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, rad + 2.5, 0, Math.PI * 2);
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.32;
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(px, py, rad, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px, py, rad * 0.32, 0, Math.PI * 2);
        ctx.fillStyle = pal.ink;
        ctx.fill();
        ctx.restore();
      });
    }
  }
}
