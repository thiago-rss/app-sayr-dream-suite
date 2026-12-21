/**
 * RingBuffer com interpolação cúbica de Hermite (4 pontos) para linhas de atraso
 * fracionárias e loops de fita com varispeed limpo (-2x a +2x).
 */

export function hermite4(xm1, x0, x1, x2, t) {
  const c0 = x0;
  const c1 = 0.5 * (x1 - xm1);
  const c2 = xm1 - 2.5 * x0 + 2.0 * x1 - 0.5 * x2;
  const c3 = 0.5 * (x2 - xm1) + 1.5 * (x0 - x1);
  return ((c3 * t + c2) * t + c1) * t + c0;
}

export function softClipTanh(x, drive = 1.0) {
  const driven = x * drive;
  if (driven > 4) return 1;
  if (driven < -4) return -1;
  return Math.tanh(driven);
}

export class HermiteRingBuffer {
  constructor(capacitySamples) {
    this.capacity = Math.max(8, Math.floor(capacitySamples));
    this.buffer = new Float32Array(this.capacity);
    this.writeIndex = 0;
  }

  clear() {
    this.buffer.fill(0);
    this.writeIndex = 0;
  }

  write(sample) {
    this.buffer[this.writeIndex] = Number.isFinite(sample) ? sample : 0;
    this.writeIndex = (this.writeIndex + 1) % this.capacity;
  }

  readAt(fractionalIndex, loopLength = this.capacity) {
    const len = Math.max(4, Math.min(this.capacity, Math.floor(loopLength)));
    let pos = fractionalIndex % len;
    if (pos < 0) pos += len;

    const i0 = Math.floor(pos);
    const frac = pos - i0;
    const im1 = (i0 - 1 + len) % len;
    const i1 = (i0 + 1) % len;
    const i2 = (i0 + 2) % len;

    return hermite4(
      this.buffer[im1],
      this.buffer[i0],
      this.buffer[i1],
      this.buffer[i2],
      frac
    );
  }
}
