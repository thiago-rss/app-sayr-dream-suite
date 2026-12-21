/**
 * physics-engine.js (v1.4.0) — Motor físico determinístico (dt = 1/120)
 * - Camadas combináveis simultaneamente: Pêndulos (1–4 × 2–5 elos) + Órbitas (1–8) + Partículas (2–24)
 * - Excitador global simultâneo (exciteAll) com onda de choque radial
 * - Zonas tonais customizáveis (0–12 zonas distribuídas em anel harmônico ou editáveis no palco)
 */

export const FIXED_DT = 1 / 120;
const ZONE_INTERVALS = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 19, 24];

export class KinetixPhysicsEngine {
  constructor() {
    this.scene = 'pendulum';
    this.activeLayers = { pendulum: true, orbit: false, particles: false };
    this.gravity = 1.0;
    this.damping = 0.9992;
    this.pendulumCount = 1;
    this.pendulumLinks = 2;
    this.orbitCount = 3;
    this.particleCount = 6;
    this.accumulator = 0;
    this.shockwave = 0;
    this.maxTrail = 68;
    this.trails = [];
    this.pendulumTrails = [];
    this.orbitTrails = [];
    this.particleTrails = [];
    this.zones = [
      { id: 'z1', x: -0.45, y: 0.2, r: 0.16, active: false, noteOffset: 0 },
      { id: 'z2', x: 0.45, y: -0.15, r: 0.16, active: false, noteOffset: 7 }
    ];
    this.nextZoneSeq = 3;
    this.forceFields = [];
    this.dragTarget = null;
    this.dragZone = null;
    this.initPendulums();
    this.initOrbits();
    this.initParticles();
    this.syncLegacyTrails();
  }

  initPendulums() {
    this.pendulums = [];
    const nP = this.pendulumCount;
    const nL = this.pendulumLinks;
    const segLen = Math.min(0.36, 0.72 / nL);
    for (let pIdx = 0; pIdx < nP; pIdx++) {
      const pivotX = nP === 1 ? 0 : ((pIdx / (nP - 1)) - 0.5) * 0.62;
      const pivotY = -0.18;
      const angles = [];
      const omegas = [];
      const lengths = [];
      for (let l = 0; l < nL; l++) {
        angles.push(Math.PI * (0.62 + pIdx * 0.14 + l * 0.22));
        omegas.push(0);
        lengths.push(segLen * (1 - l * 0.06));
      }
      this.pendulums.push({ pivotX, pivotY, angles, omegas, lengths });
    }
    this.p = {
      get a1() { return this._ref.angles[0]; },
      set a1(v) { this._ref.angles[0] = v; },
      get a2() { return this._ref.angles[1] ?? 0; },
      set a2(v) { if (this._ref.angles.length > 1) this._ref.angles[1] = v; },
      get w1() { return this._ref.omegas[0]; },
      set w1(v) { this._ref.omegas[0] = v; },
      get w2() { return this._ref.omegas[1] ?? 0; },
      set w2(v) { if (this._ref.omegas.length > 1) this._ref.omegas[1] = v; },
      _ref: this.pendulums[0]
    };
    this.pendulumTrails = Array.from({ length: nP }, () => []);
  }

  initOrbits() {
    this.bodies = [];
    const nO = this.orbitCount;
    for (let i = 0; i < nO; i++) {
      const ang = (i / nO) * Math.PI * 2 + 0.35;
      const rad = 0.28 + ((i % 4) / 3) * 0.42;
      const speed = Math.sqrt(0.46 / Math.max(0.18, rad));
      const dir = i % 2 === 0 ? 1 : -1;
      this.bodies.push({
        x: Math.cos(ang) * rad,
        y: Math.sin(ang) * rad,
        vx: -Math.sin(ang) * speed * dir,
        vy: Math.cos(ang) * speed * dir,
        m: 0.75 + (i % 3) * 0.18
      });
    }
    this.orbitTrails = Array.from({ length: nO }, () => []);
  }

  initParticles() {
    this.particles = [];
    const nPt = this.particleCount;
    const radSize = clamp(0.062 - nPt * 0.0012, 0.028, 0.058);
    for (let i = 0; i < nPt; i++) {
      const ang = (i / nPt) * Math.PI * 2;
      const ring = 0.24 + (i % 3) * 0.16;
      this.particles.push({
        x: Math.cos(ang) * ring,
        y: Math.sin(ang) * ring,
        vx: Math.cos(ang + 1.25) * (0.48 + (i % 5) * 0.08),
        vy: Math.sin(ang + 1.25) * (0.48 + (i % 5) * 0.08),
        r: radSize
      });
    }
    this.particleTrails = Array.from({ length: Math.min(8, nPt) }, () => []);
  }

  syncLegacyTrails() {
    this.trails = [
      ...(this.activeLayers.pendulum ? this.pendulumTrails : []),
      ...(this.activeLayers.orbit ? this.orbitTrails : []),
      ...(this.activeLayers.particles ? this.particleTrails : [])
    ];
  }

  setPopulation({ pendulumCount, pendulumLinks, orbitCount, particleCount } = {}) {
    if (typeof pendulumCount === 'number') {
      this.pendulumCount = clamp(Math.round(pendulumCount), 1, 4);
      this.initPendulums();
    }
    if (typeof pendulumLinks === 'number') {
      this.pendulumLinks = clamp(Math.round(pendulumLinks), 2, 5);
      this.initPendulums();
    }
    if (typeof orbitCount === 'number') {
      this.orbitCount = clamp(Math.round(orbitCount), 1, 8);
      this.initOrbits();
    }
    if (typeof particleCount === 'number') {
      this.particleCount = clamp(Math.round(particleCount), 2, 24);
      this.initParticles();
    }
    this.syncLegacyTrails();
  }

  toggleLayer(layerName, forceState) {
    if (!['pendulum', 'orbit', 'particles'].includes(layerName)) return this.activeLayers;
    const next = typeof forceState === 'boolean' ? forceState : !this.activeLayers[layerName];
    this.activeLayers[layerName] = next;
    // Always keep at least one layer active
    if (!this.activeLayers.pendulum && !this.activeLayers.orbit && !this.activeLayers.particles) {
      this.activeLayers[layerName] = true;
    }
    this.scene = this.activeLayers.pendulum ? 'pendulum' : this.activeLayers.orbit ? 'orbit' : 'particles';
    this.dragTarget = null;
    this.syncLegacyTrails();
    return this.activeLayers;
  }

  enableAllLayers() {
    this.activeLayers = { pendulum: true, orbit: true, particles: true };
    this.scene = 'pendulum';
    this.dragTarget = null;
    this.syncLegacyTrails();
  }

  setZoneCount(count) {
    const n = clamp(Math.round(count), 0, 12);
    if (n === 0) {
      this.zones = [];
      return this.zones;
    }
    const nextZones = [];
    const ringR = n <= 4 ? 0.48 : n <= 8 ? 0.56 : 0.62;
    const zRadius = clamp(0.175 - n * 0.006, 0.10, 0.17);
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 - Math.PI * 0.5;
      const radialMod = n >= 7 && i % 2 === 1 ? 0.72 : 1.0;
      nextZones.push({
        id: `z${i + 1}`,
        x: clamp(Math.cos(ang) * ringR * radialMod, -0.80, 0.80),
        y: clamp(Math.sin(ang) * ringR * radialMod, -0.80, 0.80),
        r: zRadius,
        active: false,
        noteOffset: ZONE_INTERVALS[i % ZONE_INTERVALS.length]
      });
    }
    this.zones = nextZones;
    this.nextZoneSeq = n + 1;
    return this.zones;
  }

  addZone(nx, ny, noteOffset = 0, r = 0.15) {
    const z = {
      id: `z${this.nextZoneSeq++}`,
      x: clamp(nx, -0.82, 0.82),
      y: clamp(ny, -0.82, 0.82),
      r: clamp(r, 0.08, 0.28),
      active: false,
      noteOffset
    };
    this.zones.push(z);
    return z;
  }

  removeZoneNear(nx, ny) {
    const idx = this.zones.findIndex((z) => Math.hypot(z.x - nx, z.y - ny) <= z.r);
    if (idx >= 0) return this.zones.splice(idx, 1)[0];
    return null;
  }

  beginZoneDrag(nx, ny) {
    this.dragZone = this.zones.find((z) => Math.hypot(z.x - nx, z.y - ny) <= z.r) || null;
    return this.dragZone;
  }

  moveZoneDrag(nx, ny) {
    if (!this.dragZone) return;
    this.dragZone.x = clamp(nx, -0.84, 0.84);
    this.dragZone.y = clamp(ny, -0.84, 0.84);
  }

  endZoneDrag() { this.dragZone = null; }

  addForceField(type = 'attractor', nx, ny) {
    if (this.forceFields.length >= 6) this.forceFields.shift();
    const ang = this.forceFields.length * 1.9 + 0.4;
    const x = typeof nx === 'number' ? clamp(nx, -0.75, 0.75) : Math.cos(ang) * 0.42;
    const y = typeof ny === 'number' ? clamp(ny, -0.75, 0.75) : Math.sin(ang) * 0.42;
    const f = { id: 'ff' + Date.now() + Math.random(), type, x, y, r: 0.28, strength: 0.85 };
    this.forceFields.push(f);
    return f;
  }

  clearForceFields() {
    this.forceFields = [];
  }

  resetScene(sceneName = this.scene) {
    this.scene = sceneName;
    this.activeLayers = {
      pendulum: sceneName === 'pendulum',
      orbit: sceneName === 'orbit',
      particles: sceneName === 'particles'
    };
    this.dragTarget = null;
    this.initPendulums();
    this.initOrbits();
    this.initParticles();
    this.syncLegacyTrails();
  }

  resetActiveLayers() {
    this.dragTarget = null;
    if (this.activeLayers.pendulum) this.initPendulums();
    if (this.activeLayers.orbit) this.initOrbits();
    if (this.activeLayers.particles) this.initParticles();
    this.syncLegacyTrails();
  }

  applyImpulse(strength = 0.8) {
    const s = clamp(Number(strength) || 0.8, 0.1, 1.5);
    if (this.activeLayers.pendulum) {
      for (let pIdx = 0; pIdx < this.pendulums.length; pIdx++) {
        const p = this.pendulums[pIdx];
        for (let l = 0; l < p.omegas.length; l++) {
          const sign = (l + pIdx) % 2 === 0 ? 1 : -1;
          p.omegas[l] = clamp(p.omegas[l] + sign * (3.0 + l * 0.8) * s, -14, 14);
        }
      }
    }
    if (this.activeLayers.orbit) {
      for (const b of this.bodies) {
        b.vx = clamp(b.vx * (1 + 0.32 * s) - b.y * 0.25 * s, -2.3, 2.3);
        b.vy = clamp(b.vy * (1 + 0.32 * s) + b.x * 0.25 * s, -2.3, 2.3);
      }
    }
    if (this.activeLayers.particles) {
      for (let i = 0; i < this.particles.length; i++) {
        const pt = this.particles[i];
        const ang = i * 1.15;
        pt.vx = clamp(pt.vx + Math.cos(ang) * 0.9 * s, -2.2, 2.2);
        pt.vy = clamp(pt.vy - 0.85 * s, -2.2, 2.2);
      }
    }
  }

  /**
   * Global simultaneous exciter: energizes ALL displayed objects across all active layers
   * with a radial kinetic burst + visual shockwave.
   */
  exciteAll(strength = 1.15) {
    const s = clamp(Number(strength) || 1.15, 0.2, 1.8);
    this.shockwave = 1.0;

    if (this.activeLayers.pendulum) {
      for (let pIdx = 0; pIdx < this.pendulums.length; pIdx++) {
        const p = this.pendulums[pIdx];
        for (let l = 0; l < p.omegas.length; l++) {
          const phaseDir = (pIdx + l) % 2 === 0 ? 1 : -1;
          p.omegas[l] = clamp(p.omegas[l] + phaseDir * (4.4 + l * 1.1) * s, -14, 14);
        }
      }
    }
    if (this.activeLayers.orbit) {
      for (let i = 0; i < this.bodies.length; i++) {
        const b = this.bodies[i];
        const rad = Math.max(0.08, Math.hypot(b.x, b.y));
        const tx = -b.y / rad;
        const ty = b.x / rad;
        const rx = b.x / rad;
        const ry = b.y / rad;
        const dir = i % 2 === 0 ? 1 : -1;
        b.vx = clamp(b.vx + (tx * 0.85 * dir + rx * 0.35) * s, -2.4, 2.4);
        b.vy = clamp(b.vy + (ty * 0.85 * dir + ry * 0.35) * s, -2.4, 2.4);
      }
    }
    if (this.activeLayers.particles) {
      for (let i = 0; i < this.particles.length; i++) {
        const pt = this.particles[i];
        const rad = Math.max(0.05, Math.hypot(pt.x, pt.y));
        const swirl = (i % 2 === 0 ? 1 : -1) * 0.65;
        pt.vx = clamp(pt.vx + ((pt.x / rad) * 0.9 - (pt.y / rad) * swirl) * s, -2.3, 2.3);
        pt.vy = clamp(pt.vy + ((pt.y / rad) * 0.9 + (pt.x / rad) * swirl - 0.35) * s, -2.3, 2.3);
      }
    }
  }

  getPendulumChains() {
    if (!this.activeLayers.pendulum) return [];
    return this.pendulums.map((p, pIdx) => {
      const nodes = [{ x: p.pivotX, y: p.pivotY, isPivot: true }];
      let x = p.pivotX;
      let y = p.pivotY;
      for (let l = 0; l < p.angles.length; l++) {
        x += Math.sin(p.angles[l]) * p.lengths[l];
        y += Math.cos(p.angles[l]) * p.lengths[l];
        nodes.push({ x, y, label: `P${pIdx + 1}.${l + 1}`, kind: 'pendulum', pIdx, linkIdx: l });
      }
      return nodes;
    });
  }

  getPoints() {
    const pts = [];
    if (this.activeLayers.pendulum) {
      for (const chain of this.getPendulumChains()) {
        for (let i = 1; i < chain.length; i++) pts.push(chain[i]);
      }
    }
    if (this.activeLayers.orbit) {
      this.bodies.forEach((b, i) => pts.push({ x: b.x, y: b.y, label: `B${i + 1}`, kind: 'orbit', idx: i }));
    }
    if (this.activeLayers.particles) {
      this.particles.forEach((pt, i) => pts.push({ x: pt.x, y: pt.y, label: `K${i + 1}`, kind: 'particles', idx: i, r: pt.r }));
    }
    return pts;
  }

  beginDrag(nx, ny) {
    const pts = this.getPoints();
    let best = null;
    let bestD = 0.16;
    for (const pt of pts) {
      const d = Math.hypot(pt.x - nx, pt.y - ny);
      if (d < bestD) { bestD = d; best = pt; }
    }
    this.dragTarget = best;
  }

  moveDrag(nx, ny) {
    if (!this.dragTarget) return;
    const cx = clamp(nx, -0.9, 0.9);
    const cy = clamp(ny, -0.9, 0.9);
    if (this.dragTarget.kind === 'pendulum') {
      const p = this.pendulums[this.dragTarget.pIdx];
      if (!p) return;
      let px = p.pivotX;
      let py = p.pivotY;
      for (let l = 0; l < this.dragTarget.linkIdx; l++) {
        px += Math.sin(p.angles[l]) * p.lengths[l];
        py += Math.cos(p.angles[l]) * p.lengths[l];
      }
      p.angles[this.dragTarget.linkIdx] = Math.atan2(cx - px, cy - py);
      p.omegas[this.dragTarget.linkIdx] = 0;
    } else if (this.dragTarget.kind === 'orbit') {
      const b = this.bodies[this.dragTarget.idx];
      if (b) { b.x = cx; b.y = cy; b.vx *= 0.5; b.vy *= 0.5; }
    } else if (this.dragTarget.kind === 'particles') {
      const pt = this.particles[this.dragTarget.idx];
      if (pt) { pt.vx = (cx - pt.x) * 8; pt.vy = (cy - pt.y) * 8; pt.x = cx; pt.y = cy; }
    }
  }

  endDrag() { this.dragTarget = null; }

  step(frameDtSec) {
    this.accumulator += Math.min(0.05, Math.max(0, frameDtSec));
    if (this.shockwave > 0.01) this.shockwave *= 0.91;
    else this.shockwave = 0;

    let collisionImpulse = 0;
    while (this.accumulator >= FIXED_DT) {
      collisionImpulse = Math.max(collisionImpulse, this.stepFixed(FIXED_DT));
      this.accumulator -= FIXED_DT;
    }

    if (this.activeLayers.pendulum) {
      const chains = this.getPendulumChains();
      chains.forEach((chain, idx) => {
        const tip = chain[chain.length - 1];
        if (!this.pendulumTrails[idx]) this.pendulumTrails[idx] = [];
        this.pendulumTrails[idx].push({ x: tip.x, y: tip.y });
        if (this.pendulumTrails[idx].length > this.maxTrail) this.pendulumTrails[idx].shift();
      });
    }
    if (this.activeLayers.orbit) {
      for (let i = 0; i < this.bodies.length; i++) {
        if (!this.orbitTrails[i]) this.orbitTrails[i] = [];
        this.orbitTrails[i].push({ x: this.bodies[i].x, y: this.bodies[i].y });
        if (this.orbitTrails[i].length > this.maxTrail) this.orbitTrails[i].shift();
      }
    }
    if (this.activeLayers.particles) {
      for (let i = 0; i < Math.min(this.particleTrails.length, this.particles.length); i++) {
        this.particleTrails[i].push({ x: this.particles[i].x, y: this.particles[i].y });
        if (this.particleTrails[i].length > this.maxTrail) this.particleTrails[i].shift();
      }
    }
    this.syncLegacyTrails();

    const pts = this.getPoints();
    const primary = pts[pts.length - 1] || { x: 0, y: 0 };
    const zoneEvents = [];
    for (const z of this.zones) {
      let inside = false;
      for (const pt of pts) {
        if (Math.hypot(pt.x - z.x, pt.y - z.y) <= z.r) { inside = true; break; }
      }
      if (inside && !z.active) zoneEvents.push({ type: 'enter', zone: z });
      else if (!inside && z.active) zoneEvents.push({ type: 'exit', zone: z });
      z.active = inside;
    }

    return { metrics: this.computeMetrics(primary, collisionImpulse), points: pts, zoneEvents };
  }

  stepFixed(dt) {
    let collision = 0;

    if (this.activeLayers.pendulum && this.dragTarget?.kind !== 'pendulum') {
      const g = 2.8 * this.gravity;
      for (const p of this.pendulums) {
        const n = p.angles.length;
        for (let l = 0; l < n; l++) {
          const gravTorque = -(g / Math.max(0.12, p.lengths[l])) * Math.sin(p.angles[l]);
          let couple = 0;
          if (l > 0) {
            const dPrev = p.angles[l - 1] - p.angles[l];
            couple += 1.65 * Math.sin(dPrev) * (p.omegas[l - 1] * p.omegas[l - 1] * 0.22 + 0.65);
          }
          if (l < n - 1) {
            const dNext = p.angles[l + 1] - p.angles[l];
            couple += 1.25 * Math.sin(dNext) * (p.omegas[l + 1] * p.omegas[l + 1] * 0.18 + 0.45);
          }
          p.omegas[l] = clamp((p.omegas[l] + (gravTorque + couple) * dt) * this.damping, -14, 14);
        }
        for (let l = 0; l < n; l++) p.angles[l] += p.omegas[l] * dt;
      }
    }

    if (this.activeLayers.orbit) {
      const G = 0.32 * this.gravity;
      const soft = 0.045;
      for (let i = 0; i < this.bodies.length; i++) {
        if (this.dragTarget?.kind === 'orbit' && this.dragTarget.idx === i) continue;
        const b = this.bodies[i];
        const r2c = b.x * b.x + b.y * b.y + soft;
        const invRc = 1 / Math.sqrt(r2c);
        let ax = (-G * 1.45 * b.x) * (invRc / r2c);
        let ay = (-G * 1.45 * b.y) * (invRc / r2c);
        for (let j = 0; j < this.bodies.length; j++) {
          if (i === j) continue;
          const o = this.bodies[j];
          const dx = o.x - b.x;
          const dy = o.y - b.y;
          const r2 = dx * dx + dy * dy + soft * 2;
          const f = (G * 0.18 * o.m) / (r2 * Math.sqrt(r2));
          ax += dx * f;
          ay += dy * f;
        }
        // v2.0 Force Fields on orbiting bodies
        for (const ff of this.forceFields) {
          const dx = ff.x - b.x;
          const dy = ff.y - b.y;
          const d2 = dx * dx + dy * dy + 0.03;
          const d = Math.sqrt(d2);
          if (d < ff.r * 2.2) {
            const mag = (ff.strength * 0.42) / d2;
            if (ff.type === 'attractor') { ax += (dx / d) * mag; ay += (dy / d) * mag; }
            else if (ff.type === 'repulsor') { ax -= (dx / d) * mag; ay -= (dy / d) * mag; }
            else if (ff.type === 'vortex') { ax += (-dy / d) * mag * 1.2; ay += (dx / d) * mag * 1.2; }
          }
        }
        b.vx = clamp((b.vx + ax * dt) * this.damping, -2.5, 2.5);
        b.vy = clamp((b.vy + ay * dt) * this.damping, -2.5, 2.5);
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        const rad = Math.hypot(b.x, b.y);
        if (rad > 0.92) {
          b.x *= 0.92 / rad; b.y *= 0.92 / rad;
          b.vx *= -0.75; b.vy *= -0.75;
          collision = Math.max(collision, 0.7);
        }
      }
    }

    if (this.activeLayers.particles) {
      for (let i = 0; i < this.particles.length; i++) {
        if (this.dragTarget?.kind === 'particles' && this.dragTarget.idx === i) continue;
        const pt = this.particles[i];
        pt.vy += 0.35 * this.gravity * dt;
        // v2.0 Force Fields on particles
        for (const ff of this.forceFields) {
          const dx = ff.x - pt.x;
          const dy = ff.y - pt.y;
          const d2 = dx * dx + dy * dy + 0.03;
          const d = Math.sqrt(d2);
          if (d < ff.r * 2.2) {
            const mag = (ff.strength * 0.35) / d2;
            if (ff.type === 'attractor') { pt.vx += (dx / d) * mag * dt; pt.vy += (dy / d) * mag * dt; }
            else if (ff.type === 'repulsor') { pt.vx -= (dx / d) * mag * dt; pt.vy -= (dy / d) * mag * dt; }
            else if (ff.type === 'vortex') { pt.vx += (-dy / d) * mag * 1.15 * dt; pt.vy += (dx / d) * mag * 1.15 * dt; }
          }
        }
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= 0.9995;
        pt.vy *= 0.9995;
        const bound = 0.88 - pt.r;
        if (pt.x > bound) { pt.x = bound; pt.vx = -Math.abs(pt.vx); collision = Math.max(collision, Math.min(1, Math.abs(pt.vx))); }
        if (pt.x < -bound) { pt.x = -bound; pt.vx = Math.abs(pt.vx); collision = Math.max(collision, Math.min(1, Math.abs(pt.vx))); }
        if (pt.y > bound) { pt.y = bound; pt.vy = -Math.abs(pt.vy); collision = Math.max(collision, Math.min(1, Math.abs(pt.vy))); }
        if (pt.y < -bound) { pt.y = -bound; pt.vy = Math.abs(pt.vy); collision = Math.max(collision, Math.min(1, Math.abs(pt.vy))); }
      }

      for (let i = 0; i < this.particles.length; i++) {
        for (let j = i + 1; j < this.particles.length; j++) {
          const a = this.particles[i];
          const b = this.particles[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy);
          const minDist = a.r + b.r;
          if (dist > 1e-5 && dist < minDist) {
            const nx = dx / dist;
            const ny = dy / dist;
            const overlap = (minDist - dist) * 0.5;
            a.x -= nx * overlap; a.y -= ny * overlap;
            b.x += nx * overlap; b.y += ny * overlap;
            const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
            if (rel > 0) {
              a.vx -= rel * nx; a.vy -= rel * ny;
              b.vx += rel * nx; b.vy += rel * ny;
              collision = Math.max(collision, Math.min(1, rel * 0.9));
            }
          }
        }
      }
    }

    // v2.0 Real Cross-Layer Elastic Collisions (Orbit <-> Particle, Pendulum Tip <-> Orbit/Particle)
    if (this.activeLayers.orbit && this.activeLayers.particles) {
      for (const b of this.bodies) {
        for (const pt of this.particles) {
          const dx = pt.x - b.x;
          const dy = pt.y - b.y;
          const dist = Math.hypot(dx, dy);
          const minD = pt.r + 0.065;
          if (dist > 1e-5 && dist < minD) {
            const nx = dx / dist;
            const ny = dy / dist;
            const rel = (b.vx - pt.vx) * nx + (b.vy - pt.vy) * ny;
            if (rel > 0) {
              b.vx -= rel * 0.45 * nx; b.vy -= rel * 0.45 * ny;
              pt.vx += rel * 0.85 * nx; pt.vy += rel * 0.85 * ny;
              collision = Math.max(collision, Math.min(1, rel * 0.95));
            }
          }
        }
      }
    }
    if (this.activeLayers.pendulum && (this.activeLayers.orbit || this.activeLayers.particles)) {
      const chains = this.getPendulumChains();
      for (let pIdx = 0; pIdx < chains.length; pIdx++) {
        const tip = chains[pIdx][chains[pIdx].length - 1];
        const pObj = this.pendulums[pIdx];
        if (!tip || !pObj) continue;
        const tipW = pObj.omegas[pObj.omegas.length - 1] || 0;
        if (this.activeLayers.particles) {
          for (const pt of this.particles) {
            const dx = pt.x - tip.x;
            const dy = pt.y - tip.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 1e-5 && dist < pt.r + 0.075) {
              const nx = dx / dist; const ny = dy / dist;
              pt.vx = clamp(pt.vx + nx * (0.55 + Math.abs(tipW) * 0.15), -2.3, 2.3);
              pt.vy = clamp(pt.vy + ny * (0.55 + Math.abs(tipW) * 0.15), -2.3, 2.3);
              pObj.omegas[pObj.omegas.length - 1] *= 0.88;
              collision = Math.max(collision, 0.72);
            }
          }
        }
        if (this.activeLayers.orbit) {
          for (const b of this.bodies) {
            const dx = b.x - tip.x;
            const dy = b.y - tip.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 1e-5 && dist < 0.09) {
              const nx = dx / dist; const ny = dy / dist;
              b.vx = clamp(b.vx + nx * 0.42, -2.4, 2.4);
              b.vy = clamp(b.vy + ny * 0.42, -2.4, 2.4);
              collision = Math.max(collision, 0.65);
            }
          }
        }
      }
    }

    return collision;
  }

  computeMetrics(primary, collision) {
    let speedAcc = 0;
    let count = 0;
    if (this.activeLayers.pendulum && this.pendulums[0]) {
      const p = this.pendulums[0];
      speedAcc += Math.min(1, p.omegas.reduce((acc, w) => acc + Math.abs(w), 0) / (6 * p.omegas.length));
      count++;
    }
    if (this.activeLayers.orbit && this.bodies[0]) {
      speedAcc += Math.min(1, Math.hypot(this.bodies[0].vx, this.bodies[0].vy) / 1.8);
      count++;
    }
    if (this.activeLayers.particles && this.particles[0]) {
      speedAcc += Math.min(1, Math.hypot(this.particles[0].vx, this.particles[0].vy) / 1.8);
      count++;
    }
    const speed = count > 0 ? speedAcc / count : 0;

    return {
      x: clamp(primary.x * 0.5 + 0.5, 0, 1),
      y: clamp(primary.y * 0.5 + 0.5, 0, 1),
      speed,
      distCenter: clamp(Math.hypot(primary.x, primary.y), 0, 1),
      kineticEnergy: clamp(speed * speed, 0, 1),
      collision: clamp(collision, 0, 1)
    };
  }
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
