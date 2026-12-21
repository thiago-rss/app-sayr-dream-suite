/**
 * master-spectrum-gl.js — Renderizador Espectral Master WebGL2 (Fase D3) com paleta dicroica
 * dinâmica por instrumento, guias microtonais Scala e fallback automático Canvas 2D.
 */

const VERT_SRC = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FRAG_SRC = `#version 300 es
precision mediump float;
in vec2 v_uv;
uniform sampler2D u_spec;
uniform float u_time;
uniform vec3 u_accent;
uniform float u_energy;
uniform float u_degrees;
out vec4 outColor;
void main() {
  float amp = texture(u_spec, vec2(v_uv.x, 0.5)).r;
  float glow = smoothstep(amp + 0.10, amp - 0.02, v_uv.y);
  float crest = smoothstep(0.036, 0.0, abs(v_uv.y - amp));
  float gridX = fract(v_uv.x * u_degrees);
  float scalaLine = smoothstep(0.05, 0.0, min(gridX, 1.0 - gridX)) * 0.12;
  vec3 bg = vec3(0.024, 0.028, 0.055);
  vec3 violet = vec3(0.71, 0.49, 1.0);
  vec3 gold = vec3(0.87, 0.72, 0.42);
  vec3 dichroic = mix(u_accent, violet, v_uv.x * 0.72 + 0.14 * sin(u_time * 1.1));
  vec3 col = bg + gold * scalaLine + dichroic * glow * (0.58 + u_energy * 0.35) + mix(gold, vec3(1.0), 0.45) * crest * 0.92;
  outColor = vec4(col, 1.0);
}`;

export class MasterSpectrumRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.backend = 'none';
    this.gl = null;
    this.ctx2d = null;
    this.program = null;
    this.tex = null;
    this.uTime = null;
    this.uAccent = null;
    this.uEnergy = null;
    this.uDegrees = null;
    this.scaleDegrees = 24;
    this.accentRgb = [1.0, 0.62, 0.29];
    this.accentHex = '#ff9e4a';
    this.reducedMotion = typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this._init();
  }

  _init() {
    if (!this.canvas) return;
    try {
      const gl = this.canvas.getContext('webgl2', { antialias: true, alpha: false });
      if (gl && this._setupWebGL2(gl)) {
        this.gl = gl;
        this.backend = 'webgl2';
        return;
      }
    } catch { /* fallback to 2d */ }

    const ctx2d = this.canvas.getContext('2d');
    if (ctx2d) {
      this.ctx2d = ctx2d;
      this.backend = 'canvas2d';
    }
  }

  _compile(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  _setupWebGL2(gl) {
    const vs = this._compile(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = this._compile(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return false;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.program = prog;
    this.tex = tex;
    this.uTime = gl.getUniformLocation(prog, 'u_time');
    this.uAccent = gl.getUniformLocation(prog, 'u_accent');
    this.uEnergy = gl.getUniformLocation(prog, 'u_energy');
    this.uDegrees = gl.getUniformLocation(prog, 'u_degrees');
    return true;
  }

  setScaleDegrees(count) {
    this.scaleDegrees = Math.max(5, Math.min(48, Number(count) || 24));
  }

  setAccent(rgb, hex) {
    if (Array.isArray(rgb) && rgb.length === 3) this.accentRgb = rgb;
    if (typeof hex === 'string') this.accentHex = hex;
  }

  draw(bins, nowSec = 0, energy = 0) {
    if (!this.canvas || !bins || bins.length === 0) return;
    if (this.backend === 'webgl2' && this.gl && this.program) {
      const gl = this.gl;
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.useProgram(this.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, bins.length, 1, 0, gl.RED, gl.UNSIGNED_BYTE, bins);
      gl.uniform1f(this.uTime, this.reducedMotion ? 0 : nowSec);
      if (this.uAccent) gl.uniform3f(this.uAccent, this.accentRgb[0], this.accentRgb[1], this.accentRgb[2]);
      if (this.uEnergy) gl.uniform1f(this.uEnergy, Math.max(0, Math.min(1, energy)));
      if (this.uDegrees) gl.uniform1f(this.uDegrees, Math.min(24, this.scaleDegrees));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return;
    }

    if (this.backend === 'canvas2d' && this.ctx2d) {
      const ctx = this.ctx2d;
      const w = this.canvas.width;
      const h = this.canvas.height;
      ctx.fillStyle = '#060812';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(223, 184, 108, 0.14)';
      ctx.lineWidth = 1;
      const step = Math.min(24, this.scaleDegrees);
      for (let i = 1; i < step; i++) {
        const x = (w * i) / step;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }

      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, this.accentHex);
      grad.addColorStop(0.65, '#b47cff');
      grad.addColorStop(1, '#36f5e1');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      for (let i = 0; i < bins.length; i++) {
        const x = (i / (bins.length - 1)) * w;
        const y = h - (bins[i] / 255) * (h - 6) - 3;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
}
