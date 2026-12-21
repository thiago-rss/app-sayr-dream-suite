/**
 * sayr-tape-processor.js (v2.0.0) — Até 8 órbitas assíncronas independentes em AudioWorklet.
 * - Crossfade de emenda (splice) de 20 ms
 * - Loop In / Loop Out editáveis por rolo (micro-loop slicing)
 * - Tape Stop físico com inércia de capstan
 * - v2.0: Acoplamento Magnético Entre Órbitas (crosstalk + FM nos cruzamentos)
 * - v2.0: Cabeçote Duplo em Cânone (dualHeadOffset com leitura Hermite estéreo-cruzada)
 * - v2.0: Oxidação Alquímica progressiva (envelhecimento espectral vivo no buffer)
 * - v2.0: Corte & Permuta de Fita (spliceReel) e exportação do rolo ativo para ponte inter-app
 */

const MAX_SECONDS = 30;
const NUM_REELS = 8;

function hermite4(xm1, x0, x1, x2, t) {
  const c0 = x0;
  const c1 = 0.5 * (x1 - xm1);
  const c2 = xm1 - 2.5 * x0 + 2.0 * x1 - 0.5 * x2;
  const c3 = 0.5 * (x2 - xm1) + 1.5 * (x0 - x1);
  return ((c3 * t + c2) * t + c1) * t + c0;
}

function warmTapeSaturate(x, drive) {
  const d = Math.max(0.5, drive);
  const bias = 0.06 * (d - 0.5);
  const v = x * d + bias;
  const s = v > 4 ? 1 : v < -4 ? -1 : Math.tanh(v);
  const b = Math.tanh(bias);
  return (s - b) / Math.max(0.75, Math.tanh(d * 0.85));
}

class SayrTapeProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.maxSamples = Math.floor(sampleRate * MAX_SECONDS);
    this.spliceSamples = Math.max(64, Math.floor(sampleRate * 0.02));
    this.reels = [];
    const defaultLens = [3.1, 5.3, 7.1, 11.3, 13.7, 17.3, 19.1, 23.3];
    const defaultPans = [-0.78, -0.52, -0.26, 0.0, 0.26, 0.52, 0.72, -0.15];
    const wowRates = [0.23, 0.31, 0.19, 0.29, 0.17, 0.37, 0.21, 0.27];
    const echoTimes = [0.18, 0.27, 0.34, 0.43, 0.51, 0.62, 0.24, 0.39];

    for (let i = 0; i < NUM_REELS; i++) {
      const echoLen = Math.max(128, Math.floor(echoTimes[i] * sampleRate));
      this.reels.push({
        buffer: new Float32Array(this.maxSamples),
        echoBuf: new Float32Array(echoLen),
        echoPtr: 0,
        lengthSamples: Math.min(this.maxSamples, Math.floor(defaultLens[i] * sampleRate)),
        loopStart: 0.0,
        loopEnd: 1.0,
        playhead: 0,
        speed: 1.0,
        gain: 0.78,
        feedback: 0.45,
        drift: 1.0,
        pan: defaultPans[i],
        muted: false,
        solo: false,
        lpState: 0,
        playLpState: 0,
        oxLpState: 0,
        hystState: 0,
        preEmphPrev: 0,
        wowPhase: i * 1.47,
        wowRate: wowRates[i],
        flutterPhase: i * 2.13,
        rmsAcc: 0,
        lastOut: 0
      });
    }

    this.activeReel = 0;
    this.activeCount = 4;
    this.overdub = false;
    this.freeze = false;
    this.tapeStop = false;
    this.motorFactor = 1.0;
    this.cascade = 0;
    this.crosstalk = 0;
    this.dualHeadOffset = 0;
    this.oxidize = 0;
    this.toneHz = 14000;
    this.toneL = 0;
    this.toneR = 0;
    this.saturation = 1.35;
    this.wear = 0.28;
    this.hysteresis = 0.25;
    this.wowDepth = 0.0025;
    this.inputMonitor = 0.35;
    this.noiseSeed = 2463534242;

    this.isBouncing = false;
    this.bounceTargetFrames = Math.floor(sampleRate * 60);
    this.bounceL = [];
    this.bounceR = [];
    this.bounceFrames = 0;

    this.masterPeak = 0;
    this.telemetryCounter = 0;
    this.telemetryInterval = Math.max(1, Math.floor(sampleRate / 30 / 128));

    this.port.onmessage = (event) => this.handleMessage(event.data);
  }

  nextNoise() {
    let x = this.noiseSeed | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.noiseSeed = x;
    return ((x >>> 0) / 4294967296) * 2 - 1;
  }

  applySpliceCrossfade(buf, len) {
    const fade = Math.min(this.spliceSamples, Math.floor(len * 0.2));
    for (let i = 0; i < fade; i++) {
      const w = 0.5 * (1 - Math.cos((Math.PI * i) / fade));
      buf[i] *= w;
      buf[len - 1 - i] *= w;
    }
  }

  spliceAndPermuteReel(reelIdx, slices = 6) {
    const reel = this.reels[reelIdx];
    if (!reel) return;
    const len = reel.lengthSamples;
    const count = Math.max(3, Math.min(12, slices));
    const sliceLen = Math.floor(len / count);
    if (sliceLen < 256) return;

    const order = [];
    for (let i = 0; i < count; i++) order.push(i);
    // Deterministic-feeling Fisher-Yates using processor noise PRNG
    for (let i = count - 1; i > 0; i--) {
      const j = Math.floor(((this.nextNoise() + 1) * 0.5) * (i + 1));
      const tmp = order[i];
      order[i] = order[j];
      order[j] = tmp;
    }

    const temp = new Float32Array(len);
    const fade = Math.min(Math.floor(sampleRate * 0.01), Math.floor(sliceLen * 0.15));
    for (let i = 0; i < count; i++) {
      const srcOff = order[i] * sliceLen;
      const dstOff = i * sliceLen;
      const reverseSlice = (i % 3 === 1);
      for (let k = 0; k < sliceLen && dstOff + k < len; k++) {
        const sIdx = reverseSlice ? srcOff + (sliceLen - 1 - k) : srcOff + k;
        let w = 1.0;
        if (k < fade) w = 0.5 * (1 - Math.cos((Math.PI * k) / fade));
        else if (k > sliceLen - fade) w = 0.5 * (1 - Math.cos((Math.PI * (sliceLen - k)) / fade));
        temp[dstOff + k] = reel.buffer[sIdx] * w;
      }
    }
    reel.buffer.set(temp, 0);
    this.applySpliceCrossfade(reel.buffer, len);
    const preview = reel.buffer.slice(0, len);
    this.port.postMessage({ type: 'reelBufferUpdated', reel: reelIdx, samples: preview }, [preview.buffer]);
  }

  handleMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    switch (msg.type) {
      case 'ping':
        this.port.postMessage({ type: 'pong', sampleRate });
        break;
      case 'seekReel': {
        const reel = this.reels[msg.reel];
        if (reel && typeof msg.phase === 'number') {
          const p = ((msg.phase % 1) + 1) % 1;
          reel.playhead = p * reel.lengthSamples;
        }
        break;
      }
      case 'spliceReel': {
        this.spliceAndPermuteReel(msg.reel ?? this.activeReel, msg.slices || 6);
        break;
      }
      case 'requestActiveBuffer': {
        const reel = this.reels[msg.reel ?? this.activeReel];
        if (reel) {
          const copy = reel.buffer.slice(0, reel.lengthSamples);
          this.port.postMessage(
            { type: 'activeBufferExport', reel: msg.reel ?? this.activeReel, sampleRate, samples: copy },
            [copy.buffer]
          );
        }
        break;
      }
      case 'setReelParam': {
        const reel = this.reels[msg.reel];
        if (!reel) break;
        if (typeof msg.lengthSec === 'number') {
          const clamped = Math.max(0.25, Math.min(MAX_SECONDS, msg.lengthSec));
          reel.lengthSamples = Math.min(this.maxSamples, Math.floor(clamped * sampleRate));
          reel.playhead = reel.playhead % reel.lengthSamples;
        }
        if (typeof msg.loopStart === 'number') {
          reel.loopStart = Math.max(0, Math.min(0.92, msg.loopStart));
          if (reel.loopEnd < reel.loopStart + 0.05) reel.loopEnd = Math.min(1, reel.loopStart + 0.05);
        }
        if (typeof msg.loopEnd === 'number') {
          reel.loopEnd = Math.max(0.08, Math.min(1, msg.loopEnd));
          if (reel.loopStart > reel.loopEnd - 0.05) reel.loopStart = Math.max(0, reel.loopEnd - 0.05);
        }
        if (typeof msg.speed === 'number') reel.speed = Math.max(-2, Math.min(2, msg.speed));
        if (typeof msg.gain === 'number') reel.gain = Math.max(0, Math.min(1.2, msg.gain));
        if (typeof msg.feedback === 'number') reel.feedback = Math.max(0, Math.min(0.99, msg.feedback));
        if (typeof msg.drift === 'number') reel.drift = Math.max(0, Math.min(2.5, msg.drift));
        if (typeof msg.pan === 'number') reel.pan = Math.max(-1, Math.min(1, msg.pan));
        if (typeof msg.muted === 'boolean') reel.muted = msg.muted;
        if (typeof msg.solo === 'boolean') reel.solo = msg.solo;
        break;
      }
      case 'setGlobal':
        if (typeof msg.activeCount === 'number') {
          this.activeCount = Math.max(1, Math.min(NUM_REELS, Math.round(msg.activeCount)));
          if (this.activeReel >= this.activeCount) this.activeReel = this.activeCount - 1;
        }
        if (typeof msg.activeReel === 'number') {
          this.activeReel = Math.max(0, Math.min(this.activeCount - 1, msg.activeReel));
        }
        if (typeof msg.overdub === 'boolean') {
          if (this.overdub && !msg.overdub) {
            const r = this.reels[this.activeReel];
            if (r) this.applySpliceCrossfade(r.buffer, r.lengthSamples);
          }
          this.overdub = msg.overdub;
        }
        if (typeof msg.freeze === 'boolean') this.freeze = msg.freeze;
        if (typeof msg.tapeStop === 'boolean') this.tapeStop = msg.tapeStop;
        if (typeof msg.cascade === 'number') this.cascade = Math.max(0, Math.min(0.65, msg.cascade));
        if (typeof msg.crosstalk === 'number') this.crosstalk = Math.max(0, Math.min(1, msg.crosstalk));
        if (typeof msg.dualHeadOffset === 'number') this.dualHeadOffset = Math.max(0, Math.min(0.5, msg.dualHeadOffset));
        if (typeof msg.oxidize === 'number') this.oxidize = Math.max(0, Math.min(1, msg.oxidize));
        if (typeof msg.toneHz === 'number') this.toneHz = Math.max(600, Math.min(16000, msg.toneHz));
        if (typeof msg.saturation === 'number') this.saturation = Math.max(0.5, Math.min(4.0, msg.saturation));
        if (typeof msg.wear === 'number') this.wear = Math.max(0, Math.min(0.95, msg.wear));
        if (typeof msg.hysteresis === 'number') this.hysteresis = Math.max(0, Math.min(0.85, msg.hysteresis));
        if (typeof msg.wowDepth === 'number') this.wowDepth = Math.max(0, Math.min(0.025, msg.wowDepth));
        if (typeof msg.inputMonitor === 'number') this.inputMonitor = Math.max(0, Math.min(1, msg.inputMonitor));
        break;
      case 'syncHeads': {
        for (let i = 0; i < NUM_REELS; i++) {
          this.reels[i].playhead = this.reels[i].loopStart * this.reels[i].lengthSamples;
        }
        break;
      }
      case 'clearReel': {
        const reel = this.reels[msg.reel ?? this.activeReel];
        if (reel) {
          reel.buffer.fill(0);
          reel.echoBuf.fill(0);
          reel.lpState = 0;
          reel.playLpState = 0;
          reel.oxLpState = 0;
          reel.hystState = 0;
        }
        break;
      }
      case 'loadBuffer': {
        const reel = this.reels[msg.reel ?? this.activeReel];
        if (reel && msg.samples && (ArrayBuffer.isView(msg.samples) || Array.isArray(msg.samples))) {
          reel.buffer.fill(0);
          reel.echoBuf.fill(0);
          const count = Math.min(this.maxSamples, msg.samples.length);
          reel.buffer.set(msg.samples.subarray(0, count), 0);
          reel.lengthSamples = Math.max(Math.floor(0.25 * sampleRate), count);
          this.applySpliceCrossfade(reel.buffer, reel.lengthSamples);
          reel.playhead = reel.loopStart * reel.lengthSamples;
          reel.lpState = 0;
          reel.playLpState = 0;
          reel.oxLpState = 0;
          reel.hystState = 0;
        }
        break;
      }
      case 'exportStems': {
        const stems = this.reels.slice(0, this.activeCount || 4).map((r) => r.buffer.slice(0, r.lengthSamples));
        this.port.postMessage(
          { type: 'stemsComplete', sampleRate, stems },
          stems.map((s) => s.buffer)
        );
        break;
      }
      case 'startBounce': {
        this.isBouncing = true;
        this.bounceL = [];
        this.bounceR = [];
        this.bounceFrames = 0;
        const sec = typeof msg.durationSec === 'number' && msg.durationSec > 0
          ? Math.min(60, msg.durationSec)
          : 60;
        this.bounceTargetFrames = Math.floor(sampleRate * sec);
        break;
      }
      case 'stopBounce':
        this.finishBounce();
        break;
      default:
        break;
    }
  }

  finishBounce() {
    if (!this.isBouncing) return;
    this.isBouncing = false;
    const total = this.bounceFrames;
    const outL = new Float32Array(total);
    const outR = new Float32Array(total);
    let offset = 0;
    for (let i = 0; i < this.bounceL.length; i++) {
      outL.set(this.bounceL[i], offset);
      outR.set(this.bounceR[i], offset);
      offset += this.bounceL[i].length;
    }
    this.bounceL = [];
    this.bounceR = [];
    this.bounceFrames = 0;
    this.port.postMessage(
      { type: 'bounceComplete', sampleRate, left: outL, right: outR },
      [outL.buffer, outR.buffer]
    );
  }

  process(inputs, outputs) {
    const input = inputs[0];
    const output = outputs[0];
    if (!output || output.length === 0) return true;

    const outL = output[0];
    const outR = output[1] || outL;
    const blockLen = outL.length;
    const inL = input?.[0];
    const inR = input?.[1] || inL;

    const wearCutoff = 1200 + Math.pow(1 - this.wear, 2.2) * 16800;
    const playLpAlpha = Math.min(1.0, 1 - Math.exp((-2 * Math.PI * wearCutoff) / sampleRate));
    const lpAlpha = 0.08 + (1 - this.wear) * 0.85;
    const toneAlpha = this.toneHz >= 15500 ? 1.0 : Math.min(1.0, 1 - Math.exp((-2 * Math.PI * this.toneHz) / sampleRate));
    const hissLevel = (this.wear * this.wear * 0.008) + (this.oxidize * 0.004);
    const twoPiOverSr = (2 * Math.PI) / sampleRate;
    const activeCount = this.activeCount || 4;
    const anySolo = this.reels.slice(0, activeCount).some((r) => r.solo);
    const motorTarget = this.tapeStop ? 0.0 : 1.0;
    const motorRate = this.tapeStop ? 1 / (sampleRate * 0.55) : 1 / (sampleRate * 0.25);

    for (let i = 0; i < blockLen; i++) {
      if (this.motorFactor < motorTarget) this.motorFactor = Math.min(motorTarget, this.motorFactor + motorRate);
      else if (this.motorFactor > motorTarget) this.motorFactor = Math.max(motorTarget, this.motorFactor - motorRate);

      const dry = inL ? 0.5 * (inL[i] + (inR ? inR[i] : inL[i])) : 0;
      let mixL = dry * this.inputMonitor;
      let mixR = dry * this.inputMonitor;
      let prevReelOut = 0;

      for (let rIdx = 0; rIdx < activeCount; rIdx++) {
        const reel = this.reels[rIdx];
        const len = reel.lengthSamples;
        const winStart = Math.floor(reel.loopStart * len);
        const winEnd = Math.max(winStart + 128, Math.floor(reel.loopEnd * len));
        const winLen = winEnd - winStart;
        const buf = reel.buffer;

        // Magnetic cross-orbit coupling (crosstalk + subtle FM when neighbor head is near)
        let crossBleed = 0;
        let crossFm = 0;
        if (this.crosstalk > 0.005 && activeCount > 1) {
          const neighbor = this.reels[(rIdx + 1) % activeCount];
          const pA = reel.playhead / len;
          const pB = neighbor.playhead / neighbor.lengthSamples;
          let dPhase = Math.abs(pA - pB);
          if (dPhase > 0.5) dPhase = 1 - dPhase;
          if (dPhase < 0.08) {
            const prox = 1 - dPhase / 0.08;
            crossBleed = neighbor.lastOut * this.crosstalk * 0.32 * prox;
            crossFm = neighbor.lastOut * this.crosstalk * 0.045 * prox;
          }
        }

        reel.wowPhase += reel.wowRate * twoPiOverSr;
        if (reel.wowPhase > 6.28318530718) reel.wowPhase -= 6.28318530718;
        reel.flutterPhase += 6.7 * twoPiOverSr;
        if (reel.flutterPhase > 6.28318530718) reel.flutterPhase -= 6.28318530718;

        const oxDrift = 1 + this.oxidize * 0.006 * Math.sin(reel.wowPhase * 0.37);
        const mod = (1 + this.wowDepth * reel.drift * (Math.sin(reel.wowPhase) + 0.35 * Math.sin(reel.flutterPhase)) + crossFm) * oxDrift * this.motorFactor;

        const pos = reel.playhead;
        const i0 = Math.floor(pos);
        const frac = pos - i0;
        const im1 = (i0 - 1 + len) % len;
        const i1 = (i0 + 1) % len;
        const i2 = (i0 + 2) % len;

        let winEnv = 1.0;
        const edgeFade = Math.min(256, Math.floor(winLen * 0.1));
        const rel = i0 - winStart;
        if (rel >= 0 && rel < edgeFade) winEnv = rel / edgeFade;
        else if (rel > winLen - edgeFade && rel <= winLen) winEnv = Math.max(0, (winLen - rel) / edgeFade);

        const readSample = hermite4(buf[im1], buf[i0], buf[i1], buf[i2], frac) * winEnv * (this.motorFactor > 0.01 ? 1 : this.motorFactor * 100);

        // Dual-Head Canon secondary read
        let canonSample = 0;
        if (this.dualHeadOffset > 0.005) {
          const offSamples = this.dualHeadOffset * winLen;
          let pos2 = pos + offSamples;
          if (pos2 >= winEnd) pos2 = winStart + (pos2 - winEnd);
          const j0 = Math.floor(pos2);
          const jFrac = pos2 - j0;
          const jm1 = (j0 - 1 + len) % len;
          const j1 = (j0 + 1) % len;
          const j2 = (j0 + 2) % len;
          canonSample = hermite4(buf[jm1], buf[j0], buf[j1], buf[j2], jFrac) * winEnv * 0.62;
        }

        // Progressive Alchemical Tape Oxidation (live gentle HF softening & micro-saturation in-place)
        if (this.oxidize > 0.01 && !this.freeze && this.motorFactor > 0.1) {
          reel.oxLpState += 0.18 * (buf[i0] - reel.oxLpState);
          const oxRate = this.oxidize * 0.00018;
          const aged = warmTapeSaturate(reel.oxLpState * 1.04, 1.0 + this.oxidize * 0.8);
          buf[i0] = buf[i0] * (1 - oxRate) + aged * oxRate;
        }

        if (this.cascade > 0.001 && !this.freeze && prevReelOut !== 0) {
          buf[i0] = warmTapeSaturate(buf[i0] * (1 - this.cascade * 0.25) + prevReelOut * this.cascade * 0.35, this.saturation);
        }
        if (this.overdub && !this.freeze && rIdx === this.activeReel && this.motorFactor > 0.1) {
          const preEmph = dry - 0.35 * reel.preEmphPrev;
          reel.preEmphPrev = dry;
          reel.lpState += lpAlpha * (readSample - reel.lpState);
          const magIn = reel.lpState * reel.feedback + preEmph;
          reel.hystState = reel.hystState * this.hysteresis + warmTapeSaturate(magIn, this.saturation) * (1 - this.hysteresis);
          buf[i0] = reel.hystState * winEnv;
        }

        const echoSample = reel.echoBuf[reel.echoPtr];
        const fbEcho = this.freeze ? 0 : Math.min(0.72, reel.feedback * 0.62);
        const colored = readSample + crossBleed + echoSample * fbEcho * 0.45;
        reel.playLpState += playLpAlpha * (colored - reel.playLpState);
        reel.echoBuf[reel.echoPtr] = warmTapeSaturate(reel.playLpState, 1.0 + this.wear * 0.6);
        reel.echoPtr = (reel.echoPtr + 1) % reel.echoBuf.length;

        const audible = anySolo ? reel.solo : !reel.muted;
        const satOut = warmTapeSaturate(reel.playLpState + (hissLevel > 0 && this.motorFactor > 0.05 ? this.nextNoise() * hissLevel : 0), this.saturation);
        const outSample = audible ? satOut * reel.gain : 0;
        const canonOut = audible ? warmTapeSaturate(canonSample, this.saturation) * reel.gain : 0;
        reel.lastOut = outSample;
        prevReelOut = outSample;
        reel.rmsAcc += outSample * outSample;

        const panAngle = (reel.pan * 0.5 + 0.5) * 1.57079632679;
        mixL += outSample * Math.cos(panAngle) + canonOut * Math.sin(panAngle);
        mixR += outSample * Math.sin(panAngle) + canonOut * Math.cos(panAngle);

        let nextPos = pos + reel.speed * mod;
        if (nextPos >= winEnd) nextPos = winStart + (nextPos - winEnd);
        else if (nextPos < winStart) nextPos = winEnd - (winStart - nextPos);
        if (nextPos < winStart || nextPos >= winEnd) nextPos = winStart;
        reel.playhead = nextPos;
      }

      this.toneL += toneAlpha * (warmTapeSaturate(mixL, 1.0) - this.toneL);
      this.toneR += toneAlpha * (warmTapeSaturate(mixR, 1.0) - this.toneR);
      const finalL = this.toneL;
      const finalR = this.toneR;
      outL[i] = finalL;
      outR[i] = finalR;
      const pk = Math.max(Math.abs(finalL), Math.abs(finalR));
      if (pk > this.masterPeak) this.masterPeak = pk;
    }

    if (this.isBouncing) {
      this.bounceL.push(new Float32Array(outL));
      this.bounceR.push(new Float32Array(outR));
      this.bounceFrames += blockLen;
      if (this.bounceFrames >= this.bounceTargetFrames) this.finishBounce();
    }

    this.telemetryCounter += 1;
    if (this.telemetryCounter >= this.telemetryInterval) {
      this.telemetryCounter = 0;
      const denom = blockLen * this.telemetryInterval;
      const phases = [];
      const levels = [];
      for (let r = 0; r < activeCount; r++) {
        const reel = this.reels[r];
        phases.push(reel.playhead / reel.lengthSamples);
        levels.push(Math.sqrt(reel.rmsAcc / denom));
        reel.rmsAcc = 0;
      }
      this.port.postMessage({
        type: 'telemetry',
        phases,
        levels,
        peak: this.masterPeak,
        bounceSec: this.isBouncing ? this.bounceFrames / sampleRate : 0
      });
      this.masterPeak *= 0.65;
    }

    return true;
  }
}

registerProcessor('sayr-tape-processor', SayrTapeProcessor);
