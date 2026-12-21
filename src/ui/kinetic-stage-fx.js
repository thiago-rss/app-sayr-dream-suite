/**
 * kinetic-stage-fx.js — Motor de Reatividade Áudio-Visual 60fps e Superfícies Vivas (Fase D3).
 * Injeta telemetria suavizada em CSS vars (--audio-energy, --audio-peak, --beat-pulse, --standby-breath)
 * e renderiza o XY Pad "Lente de Cáustica" e o Radar 3D "Astrolábio Espectral".
 */

export const INSTRUMENT_PALETTES = {
  tape: { hex: '#ff9e4a', rgb: [1.0, 0.62, 0.29], label: 'Âmbar Fóssil' },
  kinetix: { hex: '#36f5e1', rgb: [0.21, 0.96, 0.88], label: 'Ciano Mercúrio' },
  body: { hex: '#b47cff', rgb: [0.71, 0.49, 1.0], label: 'Violeta Prismático' },
  optic: { hex: '#ff4f8b', rgb: [1.0, 0.31, 0.55], label: 'Coral Bioluminescente' }
};

export class KineticStageFX {
  constructor(rootEl = typeof document !== 'undefined' ? document.documentElement : null) {
    this.rootEl = rootEl;
    this.energy = 0;
    this.targetEnergy = 0;
    this.peak = 0;
    this.beatPulse = 0;
    this.limiterHit = 0;
    this.reducedMotion = typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  ingestMeter({ lufs = -60, truePeak = 0, limiterActive = false } = {}) {
    const normLufs = Math.max(0, Math.min(1, (lufs + 54) / 48));
    this.targetEnergy = Math.max(this.targetEnergy * 0.85, normLufs);
    this.peak = Math.max(this.peak * 0.78, Math.min(1, truePeak));
    if (limiterActive) this.limiterHit = 1;
  }

  pulseBeat(amount = 1) {
    this.beatPulse = Math.max(this.beatPulse, Math.max(0, Math.min(1, amount)));
  }

  step(nowSec = 0) {
    // Suavização exponencial (attack rápido, release orgânico)
    const coeff = this.targetEnergy > this.energy ? 0.32 : 0.08;
    this.energy += (this.targetEnergy - this.energy) * coeff;
    this.targetEnergy *= 0.94;
    this.beatPulse *= 0.86;
    this.limiterHit *= 0.84;

    const breath = this.reducedMotion ? 0.5 : (0.5 + 0.5 * Math.sin(nowSec * ((Math.PI * 2) / 9)));
    if (this.rootEl && this.rootEl.style) {
      this.rootEl.style.setProperty('--audio-energy', this.energy.toFixed(3));
      this.rootEl.style.setProperty('--audio-peak', this.peak.toFixed(3));
      this.rootEl.style.setProperty('--beat-pulse', this.beatPulse.toFixed(3));
      this.rootEl.style.setProperty('--standby-breath', breath.toFixed(3));
    }
    return {
      energy: this.energy,
      peak: this.peak,
      beatPulse: this.beatPulse,
      limiterHit: this.limiterHit,
      breath
    };
  }
}

/**
 * XY Pad "Lente de Cáustica": grade gravitacional que se curva em direção ao cursor,
 * rastro de cometa luminoso e anel de respiração em stand-by.
 */
export function drawCausticXyPad(ctx, canvas, {
  macroX = 0.5,
  macroY = 0.5,
  trail = [],
  gesturePoints = [],
  recording = false,
  accentHex = '#36f5e1',
  nowSec = 0,
  energy = 0,
  reducedMotion = false
} = {}) {
  if (!ctx || !canvas) return;
  const w = canvas.width;
  const h = canvas.height;
  const cx = macroX * w;
  const cy = (1 - macroY) * h;

  ctx.fillStyle = '#060812';
  ctx.fillRect(0, 0, w, h);

  // Grade gravitacional curvada em direção ao ponto (cx, cy)
  const cols = 8;
  const rows = 5;
  ctx.strokeStyle = 'rgba(180, 124, 255, 0.16)';
  ctx.lineWidth = 1;

  const warp = (px, py) => {
    const dx = cx - px;
    const dy = cy - py;
    const dist = Math.hypot(dx, dy) + 18;
    const pull = (16 + energy * 14) / (dist * 0.14 + 1);
    return [px + (dx / dist) * pull, py + (dy / dist) * pull];
  };

  for (let i = 1; i < cols; i++) {
    ctx.beginPath();
    for (let j = 0; j <= rows * 2; j++) {
      const [wx, wy] = warp((w * i) / cols, (h * j) / (rows * 2));
      if (j === 0) ctx.moveTo(wx, wy);
      else ctx.lineTo(wx, wy);
    }
    ctx.stroke();
  }
  for (let j = 1; j < rows; j++) {
    ctx.beginPath();
    for (let i = 0; i <= cols * 2; i++) {
      const [wx, wy] = warp((w * i) / (cols * 2), (h * j) / rows);
      if (i === 0) ctx.moveTo(wx, wy);
      else ctx.lineTo(wx, wy);
    }
    ctx.stroke();
  }

  // Loop de gesto gravado
  if (gesturePoints.length > 1) {
    ctx.strokeStyle = recording ? '#ff4f8b' : 'rgba(223, 184, 108, 0.72)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    gesturePoints.forEach((pt, idx) => {
      const px = pt.x * w;
      const py = (1 - pt.y) * h;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
  }

  // Cauda de cáustica (rastro com decaimento exponencial)
  for (let i = 0; i < trail.length; i++) {
    const pt = trail[i];
    const alpha = ((i + 1) / trail.length) * 0.55;
    const radius = 2 + ((i + 1) / trail.length) * 5;
    ctx.fillStyle = `rgba(54, 245, 225, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(pt.x * w, (1 - pt.y) * h, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // Anel de respiração em stand-by + aura dicroica
  const breathR = reducedMotion ? 18 : 16 + Math.sin(nowSec * 2.1) * 3.5 + energy * 12;
  const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, breathR + 12);
  grad.addColorStop(0, accentHex);
  grad.addColorStop(0.55, 'rgba(180, 124, 255, 0.35)');
  grad.addColorStop(1, 'rgba(6, 8, 18, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, breathR + 12, 0, Math.PI * 2);
  ctx.fill();

  // Anel Fio de Ouro Sayr
  ctx.strokeStyle = '#dfb86c';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(cx, cy, 7 + energy * 3, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Radar 3D "Astrolábio Espectral": anéis concêntricos com paralaxe de elevação,
 * varredura orbital suave e aura de fonte binaural.
 */
export function drawAstrolabeRadar(ctx, canvas, binaural, nowSec = 0, {
  energy = 0,
  reducedMotion = false
} = {}) {
  if (!ctx || !canvas) return;
  const w = canvas.width;
  const h = canvas.height;
  const cx = w / 2;
  const cy = h / 2;
  const maxR = Math.min(cx, cy) - 10;

  ctx.fillStyle = '#060812';
  ctx.fillRect(0, 0, w, h);

  // Órbitas com paralaxe sutil pela elevação
  const elevShift = (binaural.elevationDeg / 60) * 6;
  for (let i = 1; i <= 3; i++) {
    const r = (maxR * i) / 3;
    ctx.strokeStyle = i === 3 ? 'rgba(54, 245, 225, 0.28)' : 'rgba(180, 124, 255, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(cx, cy - elevShift * (i * 0.25), r, r * (1 - Math.abs(binaural.elevationDeg) / 260), 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Varredura astrolábica lenta
  if (!reducedMotion) {
    const sweep = (nowSec * (binaural.enabled ? 1.2 : 0.35)) % (Math.PI * 2);
    ctx.strokeStyle = 'rgba(223, 184, 108, 0.22)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(sweep) * maxR, cy + Math.sin(sweep) * maxR);
    ctx.stroke();
  }

  // Núcleo ouvinte (Fio de Ouro)
  ctx.strokeStyle = '#dfb86c';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(cx, cy, 6, 0, Math.PI * 2);
  ctx.stroke();

  const rad = (binaural.azimuthDeg * Math.PI) / 180;
  const normR = Math.max(0.14, Math.min(1, (binaural.distance - 0.6) / 4.4));
  const sx = cx + Math.sin(rad) * normR * maxR;
  const sy = cy - Math.cos(rad) * normR * maxR;

  ctx.strokeStyle = binaural.enabled ? 'rgba(54, 245, 225, 0.7)' : 'rgba(223, 184, 108, 0.48)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(sx, sy);
  ctx.stroke();

  const glow = ctx.createRadialGradient(sx, sy, 2, sx, sy, 14 + energy * 10);
  glow.addColorStop(0, binaural.enabled ? 'rgba(54, 245, 225, 0.95)' : 'rgba(223, 184, 108, 0.85)');
  glow.addColorStop(1, 'rgba(6, 8, 18, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(sx, sy, 14 + energy * 10, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(sx, sy, 3.5, 0, Math.PI * 2);
  ctx.fill();
}
