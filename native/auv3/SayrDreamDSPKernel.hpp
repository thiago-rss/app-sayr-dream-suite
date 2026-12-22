#pragma once
/**
 * SayrDreamDSPKernel.hpp — C++20 Lock-Free DSP Kernel Unificado (v4.0.0 / ADR-003 Fase A)
 * Núcleo compartilhado entre Sayr Dream Suite (WASM / Tauri FFI) e Sayr Audio Plugins (4 AUv3s):
 *  1. TapeEngine         — 4 rolos magnéticos assíncronos (Hermite cúbica, varispeed, Host/Iqa' sync,
 *                          feedback HPF, splice crossfade, tape hiss, smoothing per-sample, True-Peak)
 *  2. ModalResonatorBank — 16 modos biquad + Modal Pitch Lock (Scala/Maqam 24-TET) + FDN Householder 8ch
 *                          + split Body/FDN + MIDI impulse exciter + render determinístico de IR (.wav)
 *  3. OpticEngine        — 32 parciais aditivos contínuos, 6 paletas espectrais, 8 vozes com Per-Voice MPE
 *                          (Pitch Bend/Slide CC74/Pressure), ADSR completo + filtro ZDF SVF por voz
 *  4. KinetixEngine      — Física determinística 1..4 partículas (dt=1/120), Host Transport/Quantize,
 *                          Gate Length com Note-Off temporizado, Scala/Maqam + Bend Range e CC contínuo (CC74/CC1/CC11)
 *
 * Regras RT-Safe:
 *  - Zero alocações dinâmicas em process/render após prepare().
 *  - Sanitização NaN/Inf e teto de saída <= -1.0 dBTP (0.891f).
 */

#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <vector>

namespace sayr::dream {

constexpr std::size_t kMidiNotes = 128;
constexpr std::size_t kModalCount = 16;
constexpr std::size_t kTapeReels = 4;
constexpr std::size_t kFdnChannels = 8;
constexpr std::size_t kOpticPartials = 32;
constexpr std::size_t kOpticVoices = 8;
constexpr std::size_t kKinetixMaxParticles = 4;
constexpr double kTwoPi = 6.28318530717958647692;
constexpr float kTruePeakCeiling = 0.891f;  // -1.0 dBTP

inline double sanitizeDouble(double v, double fallback = 0.0) noexcept {
  return std::isfinite(v) ? v : fallback;
}

inline float clampPeak(float x) noexcept {
  if (!std::isfinite(x)) return 0.0f;
  const float shaped = std::tanh(x * 1.12f) * kTruePeakCeiling;
  return std::clamp(shaped, -kTruePeakCeiling, kTruePeakCeiling);
}

// ============================================================================
// Utilitário RT-Safe: One-Pole Smoother (elimina zipper noise em automação DAW)
// ============================================================================
class OnePoleSmoother {
 public:
  void prepare(double sampleRate, double timeMs = 12.0, double initial = 0.0) noexcept {
    const double sr = std::clamp(sanitizeDouble(sampleRate, 48000.0), 8000.0, 192000.0);
    const double tau = std::max(0.001, timeMs * 0.001);
    coeff_ = 1.0 - std::exp(-1.0 / (tau * sr));
    current_ = sanitizeDouble(initial, 0.0);
    target_ = current_;
  }

  void reset(double value) noexcept {
    current_ = sanitizeDouble(value, 0.0);
    target_ = current_;
  }

  void setTarget(double target) noexcept {
    target_ = sanitizeDouble(target, target_);
  }

  [[nodiscard]] double next() noexcept {
    current_ += coeff_ * (target_ - current_);
    return current_;
  }

  [[nodiscard]] double current() const noexcept { return current_; }

 private:
  double coeff_{0.002};
  double current_{0.0};
  double target_{0.0};
};

struct DreamMacroState {
  std::atomic<float> macroX{0.5f};
  std::atomic<float> macroY{0.5f};
  std::atomic<float> binauralAzimuthDeg{0.0f};
  std::atomic<float> binauralElevationDeg{12.0f};
  std::atomic<float> bpm{112.0f};
  std::atomic<bool> freeze{false};
};

// ============================================================================
// 0. Tabela Microtonal 128 Notas (MTS-ESP / Scala .scl + .kbm)
// ============================================================================
class MicrotonalTuningTable {
 public:
  MicrotonalTuningTable() { reset12TET(440.0); }

  void reset12TET(double refHz = 440.0) noexcept {
    const double safeRef = std::clamp(sanitizeDouble(refHz, 440.0), 220.0, 880.0);
    for (std::size_t m = 0; m < kMidiNotes; ++m) {
      const double freq = safeRef * std::pow(2.0, (static_cast<double>(m) - 69.0) / 12.0);
      tableHz_[m].store(freq, std::memory_order_relaxed);
    }
    customLoaded_.store(false, std::memory_order_relaxed);
  }

  void loadScalaTable(const std::array<double, kMidiNotes>& freqs) noexcept {
    for (std::size_t m = 0; m < kMidiNotes; ++m) {
      const double clamped = std::clamp(sanitizeDouble(freqs[m], 440.0), 16.0, 20000.0);
      tableHz_[m].store(clamped, std::memory_order_relaxed);
    }
    customLoaded_.store(true, std::memory_order_relaxed);
  }

  [[nodiscard]] double frequencyForMidi(uint8_t midiNote) const noexcept {
    return tableHz_[midiNote & 0x7F].load(std::memory_order_relaxed);
  }

  [[nodiscard]] bool hasCustomScala() const noexcept {
    return customLoaded_.load(std::memory_order_relaxed);
  }

 private:
  std::array<std::atomic<double>, kMidiNotes> tableHz_{};
  std::atomic<bool> customLoaded_{false};
};

// ============================================================================
// 1. Sayr Tape Engine v2 — 4 Rolos Assíncronos + Host/Iqa' Sync + HPF + Hiss + Splice
// ============================================================================
class TapeEngine {
 public:
  void prepare(double sampleRate) {
    sr_ = std::clamp(sanitizeDouble(sampleRate, 48000.0), 8000.0, 192000.0);
    // Máximo 6.0 segundos por rolo (pré-alocado uma única vez fora do thread de áudio)
    maxLen_ = static_cast<std::size_t>(sr_ * 6.0) + 16;
    static constexpr std::array<double, kTapeReels> kDefaultSec{0.62, 1.06, 1.42, 2.26};
    for (std::size_t r = 0; r < kTapeReels; ++r) {
      bufL_[r].assign(maxLen_, 0.0f);
      bufR_[r].assign(maxLen_, 0.0f);
      reelLen_[r] = std::max<std::size_t>(256, static_cast<std::size_t>(sr_ * kDefaultSec[r]));
      writePos_[r] = 0;
      readPos_[r] = 0.0;
      lpL_[r] = 0.0;
      lpR_[r] = 0.0;
      hpStateL_[r] = 0.0;
      hpStateR_[r] = 0.0;
      lfoPhase_[r] = static_cast<double>(r) * 1.37;
      reelPhaseNorm_[r].store(0.0f, std::memory_order_relaxed);
    }
    smSpeed_.prepare(sr_, 16.0, 1.0);
    smFeedback_.prepare(sr_, 14.0, 0.58);
    smWear_.prepare(sr_, 18.0, 0.32);
    smCrosstalk_.prepare(sr_, 16.0, 0.18);
    smMix_.prepare(sr_, 12.0, 0.50);
    smHpfHz_.prepare(sr_, 18.0, 65.0);
    smHiss_.prepare(sr_, 18.0, 0.08);
    peakLevel_.store(0.0f, std::memory_order_relaxed);
  }

  void reset() noexcept {
    for (std::size_t r = 0; r < kTapeReels; ++r) {
      std::fill(bufL_[r].begin(), bufL_[r].end(), 0.0f);
      std::fill(bufR_[r].begin(), bufR_[r].end(), 0.0f);
      writePos_[r] = 0;
      readPos_[r] = 0.0;
      lpL_[r] = 0.0;
      lpR_[r] = 0.0;
      hpStateL_[r] = 0.0;
      hpStateR_[r] = 0.0;
      reelPhaseNorm_[r].store(0.0f, std::memory_order_relaxed);
    }
    peakLevel_.store(0.0f, std::memory_order_relaxed);
  }

  void setParameters(float speed, float feedback, float wowDepth, float wear, float crosstalk, float mix) noexcept {
    speed_.store(std::clamp(static_cast<float>(sanitizeDouble(speed, 1.0)), -2.0f, 2.0f), std::memory_order_relaxed);
    feedback_.store(std::clamp(static_cast<float>(sanitizeDouble(feedback, 0.58)), 0.0f, 0.94f), std::memory_order_relaxed);
    wowDepth_.store(std::clamp(static_cast<float>(sanitizeDouble(wowDepth, 0.22)), 0.0f, 1.0f), std::memory_order_relaxed);
    wear_.store(std::clamp(static_cast<float>(sanitizeDouble(wear, 0.32)), 0.0f, 1.0f), std::memory_order_relaxed);
    crosstalk_.store(std::clamp(static_cast<float>(sanitizeDouble(crosstalk, 0.18)), 0.0f, 0.85f), std::memory_order_relaxed);
    mix_.store(std::clamp(static_cast<float>(sanitizeDouble(mix, 0.50)), 0.0f, 1.0f), std::memory_order_relaxed);
  }

  void setExtendedParameters(float hpfHz, float hissAmount) noexcept {
    hpfHz_.store(std::clamp(static_cast<float>(sanitizeDouble(hpfHz, 65.0)), 20.0f, 650.0f), std::memory_order_relaxed);
    hissAmount_.store(std::clamp(static_cast<float>(sanitizeDouble(hissAmount, 0.08)), 0.0f, 1.0f), std::memory_order_relaxed);
  }

  void setHostSync(bool enabled, double bpm, int beatsPerCycle) noexcept {
    hostSync_.store(enabled, std::memory_order_relaxed);
    hostBpm_.store(std::clamp(sanitizeDouble(bpm, 112.0), 30.0, 280.0), std::memory_order_relaxed);
    beatsPerCycle_.store(std::clamp(beatsPerCycle, 2, 16), std::memory_order_relaxed);
  }

  /// v4.1 (Ciclo 3): Loops polimétricos em Iqa' (0=Livre, 1=Sama'i 10/8, 2=Aksak 9/8, 3=Dawr Hindi 7/8, 4=Jurjina 10/16, 5=Maqsum 4/4) + Varispeed quantizado 24-TET.
  void setIqaPolymetricMode(int iqaPreset, bool quantizeVarispeed24TET) noexcept {
    const int p = std::clamp(iqaPreset, 0, 5);
    iqaPreset_.store(p, std::memory_order_relaxed);
    quantizeVarispeed24_.store(quantizeVarispeed24TET, std::memory_order_relaxed);
    if (p == 1) { hostSync_.store(true, std::memory_order_relaxed); beatsPerCycle_.store(10, std::memory_order_relaxed); }
    else if (p == 2) { hostSync_.store(true, std::memory_order_relaxed); beatsPerCycle_.store(9, std::memory_order_relaxed); }
    else if (p == 3) { hostSync_.store(true, std::memory_order_relaxed); beatsPerCycle_.store(7, std::memory_order_relaxed); }
    else if (p == 4) { hostSync_.store(true, std::memory_order_relaxed); beatsPerCycle_.store(5, std::memory_order_relaxed); }
    else if (p == 5) { hostSync_.store(true, std::memory_order_relaxed); beatsPerCycle_.store(4, std::memory_order_relaxed); }
  }

  void setFreeze(bool enabled) noexcept {
    freeze_.store(enabled, std::memory_order_relaxed);
  }

  [[nodiscard]] float getPeakLevel() const noexcept {
    return peakLevel_.load(std::memory_order_relaxed);
  }

  [[nodiscard]] float getReelPhase(int reelIdx) const noexcept {
    if (reelIdx < 0 || reelIdx >= static_cast<int>(kTapeReels)) return 0.0f;
    return reelPhaseNorm_[static_cast<std::size_t>(reelIdx)].load(std::memory_order_relaxed);
  }

  void processBlock(const float* inL, const float* inR, float* outL, float* outR, int frameCount) noexcept {
    if (!outL || !outR || frameCount <= 0) return;

    double targetSpeed = static_cast<double>(speed_.load(std::memory_order_relaxed));
    if (quantizeVarispeed24_.load(std::memory_order_relaxed) && std::abs(targetSpeed) > 0.08) {
      const double sign = targetSpeed < 0.0 ? -1.0 : 1.0;
      const double qSteps = std::round(24.0 * std::log2(std::abs(targetSpeed)));
      targetSpeed = sign * std::clamp(std::pow(2.0, qSteps / 24.0), 0.25, 2.0);
    }
    smSpeed_.setTarget(targetSpeed);
    smFeedback_.setTarget(static_cast<double>(feedback_.load(std::memory_order_relaxed)));
    smWear_.setTarget(static_cast<double>(wear_.load(std::memory_order_relaxed)));
    smCrosstalk_.setTarget(static_cast<double>(crosstalk_.load(std::memory_order_relaxed)));
    smMix_.setTarget(static_cast<double>(mix_.load(std::memory_order_relaxed)));
    smHpfHz_.setTarget(static_cast<double>(hpfHz_.load(std::memory_order_relaxed)));
    smHiss_.setTarget(static_cast<double>(hissAmount_.load(std::memory_order_relaxed)));

    const double wow = static_cast<double>(wowDepth_.load(std::memory_order_relaxed));
    const bool frozen = freeze_.load(std::memory_order_relaxed);

    // Sincronização de comprimento de rolo ao ciclo BPM/Iqa' do host (RT-safe, sem realocação)
    static constexpr std::array<double, kTapeReels> kDefaultSec{0.62, 1.06, 1.42, 2.26};
    static constexpr std::array<std::array<double, kTapeReels>, 6> kIqaMultipliers{{
        {0.25, 0.50, 0.75, 1.00},
        {0.30, 0.50, 0.70, 1.00},
        {0.222, 0.444, 0.667, 1.00},
        {0.428, 0.714, 0.857, 1.00},
        {0.30, 0.60, 0.80, 1.00},
        {0.25, 0.50, 0.75, 1.00}
    }};
    const bool syncOn = hostSync_.load(std::memory_order_relaxed);
    const int iqaP = iqaPreset_.load(std::memory_order_relaxed);
    const double bpm = hostBpm_.load(std::memory_order_relaxed);
    const int bpc = beatsPerCycle_.load(std::memory_order_relaxed);
    const double cycleSec = (60.0 / std::max(30.0, bpm)) * static_cast<double>(bpc);
    const std::size_t cap = (maxLen_ > 32) ? (maxLen_ - 16) : 256;

    for (std::size_t r = 0; r < kTapeReels; ++r) {
      const double targetSec = syncOn ? (cycleSec * kIqaMultipliers[static_cast<std::size_t>(iqaP)][r]) : kDefaultSec[r];
      const std::size_t targetLen = std::clamp<std::size_t>(
          static_cast<std::size_t>(sr_ * targetSec), 256, cap);
      reelLen_[r] = targetLen;
      if (writePos_[r] >= targetLen) writePos_[r] %= targetLen;
      if (readPos_[r] >= static_cast<double>(targetLen)) {
        readPos_[r] = std::fmod(readPos_[r], static_cast<double>(targetLen));
      }
    }

    static constexpr std::array<double, kTapeReels> kWowRates{0.31, 0.47, 0.71, 1.13};
    static constexpr std::array<double, kTapeReels> kReelPans{-0.65, -0.22, 0.22, 0.65};
    static constexpr std::array<double, kTapeReels> kSpeedRatios{1.0, 0.75, 1.25, 0.5};

    float blockPeak = 0.0f;

    for (int i = 0; i < frameCount; ++i) {
      const double baseSpeed = smSpeed_.next();
      const double fb = smFeedback_.next();
      const double wear = smWear_.next();
      const double xtalk = smCrosstalk_.next();
      const double wet = smMix_.next();
      const double dry = 1.0 - wet;
      const double hpfHz = smHpfHz_.next();
      const double hiss = smHiss_.next();

      const double cutoffHz = 12000.0 * std::pow(0.12, wear);
      const double lpCoeff = 1.0 - std::exp(-kTwoPi * cutoffHz / sr_);
      const double hpCoeff = 1.0 - std::exp(-kTwoPi * hpfHz / sr_);

      const double xL = inL ? sanitizeDouble(inL[i]) : 0.0;
      const double xR = inR ? sanitizeDouble(inR[i]) : xL;

      std::array<double, kTapeReels> tapL{};
      std::array<double, kTapeReels> tapR{};

      for (std::size_t r = 0; r < kTapeReels; ++r) {
        const std::size_t len = reelLen_[r];
        if (len < 128 || bufL_[r].size() < len) continue;

        lfoPhase_[r] += kTwoPi * kWowRates[r] / sr_;
        if (lfoPhase_[r] >= kTwoPi) lfoPhase_[r] -= kTwoPi;
        const double wowMod = 1.0 + wow * 0.018 * std::sin(lfoPhase_[r]);
        const double effSpeed = (std::abs(baseSpeed) < 0.02 ? 0.02 : baseSpeed) * kSpeedRatios[r] * wowMod;

        readPos_[r] += effSpeed;
        while (readPos_[r] >= static_cast<double>(len)) readPos_[r] -= static_cast<double>(len);
        while (readPos_[r] < 0.0) readPos_[r] += static_cast<double>(len);

        double sL = hermiteRead(bufL_[r], len, readPos_[r]);
        double sR = hermiteRead(bufR_[r], len, readPos_[r]);

        // Crossfade de emenda (splice click-free) nos 64 samples próximos à costura da fita
        constexpr double kSpliceLen = 64.0;
        const double distFromStart = readPos_[r];
        const double distFromEnd = static_cast<double>(len) - readPos_[r];
        double spliceGain = 1.0;
        if (distFromStart < kSpliceLen) {
          spliceGain = 0.5 - 0.5 * std::cos((distFromStart / kSpliceLen) * (kTwoPi * 0.5));
        } else if (distFromEnd < kSpliceLen) {
          spliceGain = 0.5 - 0.5 * std::cos((distFromEnd / kSpliceLen) * (kTwoPi * 0.5));
        }
        tapL[r] = sL * (0.25 + 0.75 * spliceGain);
        tapR[r] = sR * (0.25 + 0.75 * spliceGain);
      }

      // Hiss analógico determinístico (xorshift32) escalado pelo desgaste
      const double noiseL = nextWhiteNoise() * hiss * 0.0085 * (0.4 + 0.6 * wear);
      const double noiseR = nextWhiteNoise() * hiss * 0.0085 * (0.4 + 0.6 * wear);

      double sumL = 0.0;
      double sumR = 0.0;
      for (std::size_t r = 0; r < kTapeReels; ++r) {
        const std::size_t len = reelLen_[r];
        if (len < 128 || bufL_[r].size() < len) continue;
        const std::size_t neighbor = (r + 1) % kTapeReels;
        const double crossL = tapL[r] + xtalk * 0.35 * tapL[neighbor];
        const double crossR = tapR[r] + xtalk * 0.35 * tapR[neighbor];

        // Desgaste LP + HPF no laço de feedback (limpa graves em Oud/Baixo) + saturação magnética
        lpL_[r] += lpCoeff * (crossL - lpL_[r]);
        lpR_[r] += lpCoeff * (crossR - lpR_[r]);
        hpStateL_[r] += hpCoeff * (lpL_[r] - hpStateL_[r]);
        hpStateR_[r] += hpCoeff * (lpR_[r] - hpStateR_[r]);
        const double cleanL = lpL_[r] - hpStateL_[r];
        const double cleanR = lpR_[r] - hpStateR_[r];

        const double satL = std::tanh(cleanL * (1.0 + wear * 0.85));
        const double satR = std::tanh(cleanR * (1.0 + wear * 0.85));

        if (!frozen) {
          const double wrL = std::tanh(xL * 0.65 + satL * fb);
          const double wrR = std::tanh(xR * 0.65 + satR * fb);
          bufL_[r][writePos_[r]] = static_cast<float>(wrL);
          bufR_[r][writePos_[r]] = static_cast<float>(wrR);
          writePos_[r] = (writePos_[r] + 1) % len;
        }

        const double pan = kReelPans[r];
        const double gL = 0.5 * (1.0 - pan * 0.55);
        const double gR = 0.5 * (1.0 + pan * 0.55);
        sumL += satL * gL;
        sumR += satR * gR;
      }

      const float yL = clampPeak(static_cast<float>(xL * dry + (sumL * 0.62 + noiseL) * wet));
      const float yR = clampPeak(static_cast<float>(xR * dry + (sumR * 0.62 + noiseR) * wet));
      outL[i] = yL;
      outR[i] = yR;
      blockPeak = std::fmax(blockPeak, std::fmax(std::fabs(yL), std::fabs(yR)));
    }

    for (std::size_t r = 0; r < kTapeReels; ++r) {
      const double denom = std::max(1.0, static_cast<double>(reelLen_[r]));
      reelPhaseNorm_[r].store(static_cast<float>(readPos_[r] / denom), std::memory_order_relaxed);
    }
    const float prevPeak = peakLevel_.load(std::memory_order_relaxed);
    peakLevel_.store(std::fmax(blockPeak, prevPeak * 0.86f), std::memory_order_relaxed);
  }

 private:
  static double hermiteRead(const std::vector<float>& buf, std::size_t len, double pos) noexcept {
    const std::size_t idx1 = static_cast<std::size_t>(pos) % len;
    const std::size_t idx0 = (idx1 + len - 1) % len;
    const std::size_t idx2 = (idx1 + 1) % len;
    const std::size_t idx3 = (idx1 + 2) % len;
    const double frac = pos - std::floor(pos);
    const double y0 = static_cast<double>(buf[idx0]);
    const double y1 = static_cast<double>(buf[idx1]);
    const double y2 = static_cast<double>(buf[idx2]);
    const double y3 = static_cast<double>(buf[idx3]);
    const double c0 = y1;
    const double c1 = 0.5 * (y2 - y0);
    const double c2 = y0 - 2.5 * y1 + 2.0 * y2 - 0.5 * y3;
    const double c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
    return ((c3 * frac + c2) * frac + c1) * frac + c0;
  }

  double nextWhiteNoise() noexcept {
    rngState_ ^= rngState_ << 13;
    rngState_ ^= rngState_ >> 17;
    rngState_ ^= rngState_ << 5;
    return (static_cast<double>(rngState_) / 2147483648.0) - 1.0;
  }

  double sr_{48000.0};
  std::size_t maxLen_{288016};
  std::array<std::vector<float>, kTapeReels> bufL_{};
  std::array<std::vector<float>, kTapeReels> bufR_{};
  std::array<std::size_t, kTapeReels> reelLen_{};
  std::array<std::size_t, kTapeReels> writePos_{};
  std::array<double, kTapeReels> readPos_{};
  std::array<double, kTapeReels> lpL_{};
  std::array<double, kTapeReels> lpR_{};
  std::array<double, kTapeReels> hpStateL_{};
  std::array<double, kTapeReels> hpStateR_{};
  std::array<double, kTapeReels> lfoPhase_{};
  uint32_t rngState_{0x5A7B9C1Du};

  OnePoleSmoother smSpeed_{};
  OnePoleSmoother smFeedback_{};
  OnePoleSmoother smWear_{};
  OnePoleSmoother smCrosstalk_{};
  OnePoleSmoother smMix_{};
  OnePoleSmoother smHpfHz_{};
  OnePoleSmoother smHiss_{};

  std::atomic<float> speed_{1.0f};
  std::atomic<float> feedback_{0.58f};
  std::atomic<float> wowDepth_{0.22f};
  std::atomic<float> wear_{0.32f};
  std::atomic<float> crosstalk_{0.18f};
  std::atomic<float> mix_{0.50f};
  std::atomic<float> hpfHz_{65.0f};
  std::atomic<float> hissAmount_{0.08f};
  std::atomic<bool> hostSync_{false};
  std::atomic<double> hostBpm_{112.0};
  std::atomic<int> beatsPerCycle_{8};
  std::atomic<int> iqaPreset_{0};
  std::atomic<bool> quantizeVarispeed24_{false};
  std::atomic<bool> freeze_{false};
  std::atomic<float> peakLevel_{0.0f};
  std::array<std::atomic<float>, kTapeReels> reelPhaseNorm_{};
};

// ============================================================================
// 2. Sayr Body Engine v2 — 16 Modos + Pitch Lock (Scala/Maqam) + FDN 8ch + IR Export
// ============================================================================
class ModalResonatorBank {
 public:
  void prepare(double sampleRate) {
    sr_ = std::clamp(sanitizeDouble(sampleRate, 48000.0), 8000.0, 192000.0);
    static constexpr std::array<std::size_t, kFdnChannels> kPrimeDelays{317, 461, 619, 787, 967, 1153, 1361, 1597};
    const double srScale = sr_ / 48000.0;
    for (std::size_t c = 0; c < kFdnChannels; ++c) {
      const std::size_t dLen = std::max<std::size_t>(64, static_cast<std::size_t>(kPrimeDelays[c] * srScale));
      fdnBuf_[c].assign(dLen, 0.0f);
      fdnPos_[c] = 0;
      fdnLp_[c] = 0.0;
    }
    smWet_.prepare(sr_, 12.0, 0.55);
    smExcite_.prepare(sr_, 12.0, 1.0);
    smBodyGain_.prepare(sr_, 12.0, 0.65);
    smFdnGain_.prepare(sr_, 12.0, 0.30);
    reset();
    configureGeometry(0, 1.0, 0.35, 0.45);
  }

  void reset() noexcept {
    y1_.fill(0.0);
    y2_.fill(0.0);
    for (std::size_t c = 0; c < kFdnChannels; ++c) {
      std::fill(fdnBuf_[c].begin(), fdnBuf_[c].end(), 0.0f);
      fdnPos_[c] = 0;
      fdnLp_[c] = 0.0;
    }
    pendingImpulse_.store(0.0f, std::memory_order_relaxed);
    peakLevel_.store(0.0f, std::memory_order_relaxed);
    for (auto& e : modeEnergy_) e.store(0.0f, std::memory_order_relaxed);
  }

  /// geometry: 0=Cavidade 3D (Oud/Madeira), 1=Placa Retangular, 2=Membrana Circular, 3=Tubo Ressonante
  void configureGeometry(int geometry, double sizeScale, double damping, double fdnFeedback) noexcept {
    const double scale = std::clamp(sanitizeDouble(sizeScale, 1.0), 0.35, 2.8);
    const double damp = std::clamp(sanitizeDouble(damping, 0.35), 0.02, 0.98);
    geometry_.store(std::clamp(geometry, 0, 3), std::memory_order_relaxed);
    sizeScale_.store(static_cast<float>(scale), std::memory_order_relaxed);
    fdnFeedback_.store(std::clamp(static_cast<float>(sanitizeDouble(fdnFeedback, 0.45)), 0.0f, 0.92f), std::memory_order_relaxed);
    damping_.store(static_cast<float>(damp), std::memory_order_relaxed);

    if (pitchLockEnabled_.load(std::memory_order_relaxed)) {
      applyPitchLockedModes(damp);
      return;
    }

    static constexpr std::array<double, kModalCount> kCavityRatios{
        1.0, 1.498, 2.0, 2.519, 2.996, 3.56, 4.02, 4.68, 5.19, 5.87, 6.45, 7.12, 7.91, 8.64, 9.48, 10.35};
    static constexpr std::array<double, kModalCount> kPlateRatios{
        1.0, 1.73, 2.24, 2.83, 3.31, 3.87, 4.47, 5.10, 5.74, 6.32, 7.07, 7.81, 8.54, 9.38, 10.2, 11.1};
    static constexpr std::array<double, kModalCount> kMembraneRatios{
        1.0, 1.593, 2.135, 2.295, 2.653, 2.917, 3.155, 3.50, 3.60, 3.89, 4.06, 4.41, 4.78, 5.13, 5.52, 5.95};
    static constexpr std::array<double, kModalCount> kTubeRatios{
        1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 9.0, 10.0, 11.0, 12.0, 13.0, 14.0, 15.0, 16.0};

    const auto& ratios = (geometry == 1) ? kPlateRatios : (geometry == 2 ? kMembraneRatios : (geometry == 3 ? kTubeRatios : kCavityRatios));
    const double baseHz = 118.0 / scale;
    std::array<double, kModalCount> freqs{};
    for (std::size_t i = 0; i < kModalCount; ++i) {
      freqs[i] = baseHz * ratios[i];
    }
    setModalFrequencies(freqs, 1.0, damp);
  }

  /// Trava os 16 modos nas frequências do Maqam 24-TET ou tabela Scala 128 ativa (ressonador simpático microtonal).
  void setModalPitchLock(bool enabled, int rootPc, int maqamIdx, const MicrotonalTuningTable* tuning = nullptr) noexcept {
    pitchLockEnabled_.store(enabled, std::memory_order_relaxed);
    pitchLockRootPc_.store(((rootPc % 12) + 12) % 12, std::memory_order_relaxed);
    pitchLockMaqam_.store(std::clamp(maqamIdx, 0, 4), std::memory_order_relaxed);
    tuningRef_ = tuning;
    if (enabled) {
      applyPitchLockedModes(static_cast<double>(damping_.load(std::memory_order_relaxed)));
    } else {
      configureGeometry(
          geometry_.load(std::memory_order_relaxed),
          static_cast<double>(sizeScale_.load(std::memory_order_relaxed)),
          static_cast<double>(damping_.load(std::memory_order_relaxed)),
          static_cast<double>(fdnFeedback_.load(std::memory_order_relaxed)));
    }
  }

  /// Separação direta entre ganho do Corpo Acústico (De-Piezo) e cauda espacial FDN 8 canais.
  void setBodyFdnSplit(float bodyGain, float fdnGain) noexcept {
    bodyGain_.store(std::clamp(static_cast<float>(sanitizeDouble(bodyGain, 0.65)), 0.0f, 1.8f), std::memory_order_relaxed);
    fdnGain_.store(std::clamp(static_cast<float>(sanitizeDouble(fdnGain, 0.30)), 0.0f, 1.8f), std::memory_order_relaxed);
  }

  /// Excita o corpo modal por impulso (MIDI Note-On ou trigger de percussão/madeira).
  void exciteImpulse(float velocity) noexcept {
    const float v = std::clamp(static_cast<float>(sanitizeDouble(velocity, 0.85)), 0.05f, 1.5f);
    pendingImpulse_.store(v, std::memory_order_relaxed);
  }

  void setModalFrequencies(const std::array<double, kModalCount>& freqs, double qScale, double damping) noexcept {
    const double safeQ = std::max(0.25, sanitizeDouble(qScale, 1.0));
    const double safeDamp = std::clamp(sanitizeDouble(damping, 0.35), 0.01, 0.98);
    const double baseR = std::clamp(0.9993 - safeDamp * 0.0085, 0.955, 0.99975);
    for (std::size_t i = 0; i < kModalCount; ++i) {
      const double f = std::clamp(sanitizeDouble(freqs[i], 220.0), 30.0, sr_ * 0.42);
      const double omega = kTwoPi * f / sr_;
      const double r = std::pow(baseR, 1.0 / safeQ);
      lastFreqs_[i] = f;
      a1_[i] = -2.0 * r * std::cos(omega);
      a2_[i] = r * r;
      gain_[i] = (1.0 - r) * (1.0 / (1.0 + static_cast<double>(i) * 0.14));
    }
  }

  void setFreeze(bool enabled) noexcept {
    freeze_.store(enabled, std::memory_order_relaxed);
  }

  [[nodiscard]] float getPeakLevel() const noexcept {
    return peakLevel_.load(std::memory_order_relaxed);
  }

  void copyModeEnergies(float* out16) const noexcept {
    if (!out16) return;
    for (std::size_t i = 0; i < kModalCount; ++i) {
      out16[i] = modeEnergy_[i].load(std::memory_order_relaxed);
    }
  }

  /// Renderiza uma resposta ao impulso (IR) mono determinística da geometria modal atual (sem alterar o estado RT).
  int32_t renderImpulseResponse(float* outMono, int32_t taps) const noexcept {
    if (!outMono || taps <= 0) return 0;
    const int32_t count = std::min<int32_t>(taps, 8192);
    std::array<double, kModalCount> ty1{};
    std::array<double, kModalCount> ty2{};
    float maxAbs = 1e-6f;

    for (int32_t n = 0; n < count; ++n) {
      const double excit = (n == 0) ? 1.0 : 0.0;
      double acc = 0.0;
      for (std::size_t i = 0; i < kModalCount; ++i) {
        const double y = excit * gain_[i] - a1_[i] * ty1[i] - a2_[i] * ty2[i];
        ty2[i] = ty1[i];
        ty1[i] = std::isfinite(y) ? std::clamp(y, -4.0, 4.0) : 0.0;
        acc += ty1[i];
      }
      // Envoltória suave de decaimento nos últimos 10% para zero-click na convolução
      double env = 1.0;
      const int32_t fadeStart = static_cast<int32_t>(count * 0.90);
      if (n >= fadeStart) {
        env = static_cast<double>(count - n) / static_cast<double>(std::max(1, count - fadeStart));
      }
      const float sample = static_cast<float>(acc * env);
      outMono[n] = sample;
      maxAbs = std::fmax(maxAbs, std::fabs(sample));
    }
    const float norm = kTruePeakCeiling / maxAbs;
    for (int32_t n = 0; n < count; ++n) {
      outMono[n] = std::clamp(outMono[n] * norm, -kTruePeakCeiling, kTruePeakCeiling);
    }
    return count;
  }

  [[nodiscard]] double processSample(double input) noexcept {
    double acc = 0.0;
    const bool frozen = freeze_.load(std::memory_order_relaxed);
    const double excit = frozen ? 0.0 : sanitizeDouble(input);
    for (std::size_t i = 0; i < kModalCount; ++i) {
      const double a2Eff = frozen ? 0.99985 : a2_[i];
      const double y = excit * gain_[i] - a1_[i] * y1_[i] - a2Eff * y2_[i];
      y2_[i] = y1_[i];
      y1_[i] = std::isfinite(y) ? std::clamp(y, -4.0, 4.0) : 0.0;
      acc += y1_[i];
    }
    return std::tanh(acc * 0.62);
  }

  void processBlock(const float* inL, const float* inR, float* outL, float* outR, int frameCount, float wetMix, float exciteGain) noexcept {
    if (!outL || !outR || frameCount <= 0) return;
    smWet_.setTarget(std::clamp(sanitizeDouble(wetMix, 0.5), 0.0, 1.0));
    smExcite_.setTarget(std::clamp(sanitizeDouble(exciteGain, 1.0), 0.1, 2.5));
    smBodyGain_.setTarget(static_cast<double>(bodyGain_.load(std::memory_order_relaxed)));
    smFdnGain_.setTarget(static_cast<double>(fdnGain_.load(std::memory_order_relaxed)));

    const bool frozen = freeze_.load(std::memory_order_relaxed);
    const double fb = frozen ? 0.992 : static_cast<double>(fdnFeedback_.load(std::memory_order_relaxed));
    const double damp = static_cast<double>(damping_.load(std::memory_order_relaxed));
    const double lpCoeff = 1.0 - std::exp(-kTwoPi * (14000.0 * std::pow(0.14, damp)) / sr_);

    const float impulse = pendingImpulse_.exchange(0.0f, std::memory_order_relaxed);
    float blockPeak = 0.0f;

    for (int i = 0; i < frameCount; ++i) {
      const double wet = smWet_.next();
      const double dry = 1.0 - wet;
      const double exc = smExcite_.next();
      const double bGain = smBodyGain_.next();
      const double fGain = smFdnGain_.next();

      const double xL = inL ? sanitizeDouble(inL[i]) : 0.0;
      const double xR = inR ? sanitizeDouble(inR[i]) : xL;
      const double impSample = (i == 0) ? static_cast<double>(impulse) : 0.0;
      const double mono = 0.5 * (xL + xR) + impSample;
      const double modalOut = processSample(mono * exc);

      // FDN 8 canais com matriz ortogonal de Householder: H = I - (2/N) 1 1^T
      std::array<double, kFdnChannels> read{};
      double mean = 0.0;
      for (std::size_t c = 0; c < kFdnChannels; ++c) {
        const std::size_t len = fdnBuf_[c].size();
        if (len == 0) continue;
        const double raw = static_cast<double>(fdnBuf_[c][fdnPos_[c]]);
        fdnLp_[c] += lpCoeff * (raw - fdnLp_[c]);
        read[c] = fdnLp_[c];
        mean += read[c];
      }
      mean *= (2.0 / static_cast<double>(kFdnChannels));

      double fdnL = 0.0;
      double fdnR = 0.0;
      for (std::size_t c = 0; c < kFdnChannels; ++c) {
        const std::size_t len = fdnBuf_[c].size();
        if (len == 0) continue;
        const double mixed = read[c] - mean;
        const double inject = frozen ? 0.0 : modalOut * 0.35;
        fdnBuf_[c][fdnPos_[c]] = static_cast<float>(std::tanh(inject + mixed * fb));
        fdnPos_[c] = (fdnPos_[c] + 1) % len;
        if ((c & 1) == 0) fdnL += read[c];
        else fdnR += read[c];
      }

      const double bodyL = modalOut * bGain + fdnL * fGain;
      const double bodyR = modalOut * bGain + fdnR * fGain;
      const float yL = clampPeak(static_cast<float>(xL * dry + bodyL * wet));
      const float yR = clampPeak(static_cast<float>(xR * dry + bodyR * wet));
      outL[i] = yL;
      outR[i] = yR;
      blockPeak = std::fmax(blockPeak, std::fmax(std::fabs(yL), std::fabs(yR)));
    }

    for (std::size_t i = 0; i < kModalCount; ++i) {
      const float cur = std::min(1.0f, static_cast<float>(std::fabs(y1_[i]) * 1.8));
      const float prev = modeEnergy_[i].load(std::memory_order_relaxed);
      modeEnergy_[i].store(std::fmax(cur, prev * 0.85f), std::memory_order_relaxed);
    }
    const float prevPeak = peakLevel_.load(std::memory_order_relaxed);
    peakLevel_.store(std::fmax(blockPeak, prevPeak * 0.86f), std::memory_order_relaxed);
  }

 private:
  void applyPitchLockedModes(double damping) noexcept {
    static constexpr std::array<std::array<int, 7>, 5> kMaqamQ{{
        {0, 4, 7, 10, 14, 18, 21},  // Rast
        {0, 3, 6, 10, 14, 16, 20},  // Bayati
        {0, 2, 8, 10, 14, 16, 20},  // Hijaz
        {0, 3, 6, 8, 12, 16, 20},   // Saba
        {0, 4, 6, 10, 14, 16, 22}   // Nahawand
    }};
    const int rootPc = pitchLockRootPc_.load(std::memory_order_relaxed);
    const int mq = pitchLockMaqam_.load(std::memory_order_relaxed);
    const double scale = static_cast<double>(sizeScale_.load(std::memory_order_relaxed));
    const double octShift = 1.0 / std::clamp(scale, 0.5, 2.0);
    std::array<double, kModalCount> freqs{};

    if (tuningRef_ && tuningRef_->hasCustomScala()) {
      for (std::size_t i = 0; i < kModalCount; ++i) {
        const uint8_t midi = static_cast<uint8_t>(std::clamp<int>(48 + rootPc + static_cast<int>(i * 2), 24, 108));
        freqs[i] = tuningRef_->frequencyForMidi(midi) * octShift;
      }
    } else {
      const double rootHz = 130.81278265 * std::pow(2.0, static_cast<double>(rootPc) / 12.0) * octShift;
      for (std::size_t i = 0; i < kModalCount; ++i) {
        const std::size_t oct = i / 7;
        const std::size_t deg = i % 7;
        const int q = kMaqamQ[static_cast<std::size_t>(mq)][deg] + static_cast<int>(oct) * 24;
        freqs[i] = rootHz * std::pow(2.0, static_cast<double>(q) / 24.0);
      }
    }
    setModalFrequencies(freqs, 1.45, damping);
  }

  double sr_{48000.0};
  std::array<double, kModalCount> lastFreqs_{};
  std::array<double, kModalCount> a1_{};
  std::array<double, kModalCount> a2_{};
  std::array<double, kModalCount> gain_{};
  std::array<double, kModalCount> y1_{};
  std::array<double, kModalCount> y2_{};

  std::array<std::vector<float>, kFdnChannels> fdnBuf_{};
  std::array<std::size_t, kFdnChannels> fdnPos_{};
  std::array<double, kFdnChannels> fdnLp_{};

  OnePoleSmoother smWet_{};
  OnePoleSmoother smExcite_{};
  OnePoleSmoother smBodyGain_{};
  OnePoleSmoother smFdnGain_{};

  std::atomic<int> geometry_{0};
  std::atomic<float> sizeScale_{1.0f};
  std::atomic<float> fdnFeedback_{0.45f};
  std::atomic<float> damping_{0.35f};
  std::atomic<float> bodyGain_{0.65f};
  std::atomic<float> fdnGain_{0.30f};
  std::atomic<bool> pitchLockEnabled_{false};
  std::atomic<int> pitchLockRootPc_{0};
  std::atomic<int> pitchLockMaqam_{0};
  const MicrotonalTuningTable* tuningRef_{nullptr};
  std::atomic<float> pendingImpulse_{0.0f};
  std::atomic<bool> freeze_{false};
  std::atomic<float> peakLevel_{0.0f};
  std::array<std::atomic<float>, kModalCount> modeEnergy_{};
};

// ============================================================================
// 3. Sayr Optic Engine v2 — Aditivo Espectral 6 Paletas + Per-Voice MPE + ADSR + ZDF SVF
// ============================================================================
class OpticEngine {
 public:
  void prepare(double sampleRate) noexcept {
    sr_ = std::clamp(sanitizeDouble(sampleRate, 48000.0), 8000.0, 192000.0);
    smBright_.prepare(sr_, 14.0, 0.55);
    smCutoff_.prepare(sr_, 14.0, 7200.0);
    smReso_.prepare(sr_, 14.0, 0.25);
    panic();
  }

  void panic() noexcept {
    for (auto& v : voices_) {
      v.active = false;
      v.stage = EnvStage::Idle;
      v.env = 0.0;
      v.svfIc1L = 0.0;
      v.svfIc2L = 0.0;
      v.svfIc1R = 0.0;
      v.svfIc2R = 0.0;
    }
    peakLevel_.store(0.0f, std::memory_order_relaxed);
    activeVoiceCount_.store(0, std::memory_order_relaxed);
  }

  /// palette: 0=Senoide Pura, 1=Harmônicos Ímpares, 2=Banda Prismática, 3=Formante Vocal, 4=Sinos Inarmônicos, 5=Corda 24-TET
  void setParameters(int palette, float brightness, float organicDrift, float attackMs, float releaseMs) noexcept {
    palette_.store(std::clamp(palette, 0, 5), std::memory_order_relaxed);
    brightness_.store(std::clamp(static_cast<float>(sanitizeDouble(brightness, 0.55)), 0.05f, 1.0f), std::memory_order_relaxed);
    organicDrift_.store(std::clamp(static_cast<float>(sanitizeDouble(organicDrift, 0.20)), 0.0f, 1.0f), std::memory_order_relaxed);
    attackSec_.store(std::clamp(static_cast<float>(sanitizeDouble(attackMs, 25.0)) * 0.001f, 0.002f, 2.0f), std::memory_order_relaxed);
    releaseSec_.store(std::clamp(static_cast<float>(sanitizeDouble(releaseMs, 420.0)) * 0.001f, 0.01f, 5.0f), std::memory_order_relaxed);
  }

  void setAdsr(float attackMs, float decayMs, float sustainLevel, float releaseMs) noexcept {
    attackSec_.store(std::clamp(static_cast<float>(sanitizeDouble(attackMs, 25.0)) * 0.001f, 0.002f, 2.5f), std::memory_order_relaxed);
    decaySec_.store(std::clamp(static_cast<float>(sanitizeDouble(decayMs, 180.0)) * 0.001f, 0.01f, 4.0f), std::memory_order_relaxed);
    sustainLevel_.store(std::clamp(static_cast<float>(sanitizeDouble(sustainLevel, 0.78)), 0.05f, 1.0f), std::memory_order_relaxed);
    releaseSec_.store(std::clamp(static_cast<float>(sanitizeDouble(releaseMs, 420.0)) * 0.001f, 0.01f, 6.0f), std::memory_order_relaxed);
  }

  void setFilter(float cutoffHz, float resonance) noexcept {
    filterCutoffHz_.store(std::clamp(static_cast<float>(sanitizeDouble(cutoffHz, 7200.0)), 140.0f, 16000.0f), std::memory_order_relaxed);
    filterResonance_.store(std::clamp(static_cast<float>(sanitizeDouble(resonance, 0.25)), 0.0f, 0.92f), std::memory_order_relaxed);
  }

  void noteOn(uint8_t midiNote, double freqHz, float velocity) noexcept {
    mpeNoteOn(0, midiNote, freqHz, velocity);
  }

  void noteOff(uint8_t midiNote) noexcept {
    for (auto& v : voices_) {
      if (v.active && v.midiNote == midiNote && v.stage != EnvStage::Release) {
        v.stage = EnvStage::Release;
      }
    }
  }

  void mpeNoteOn(uint8_t mpeChannel, uint8_t midiNote, double freqHz, float velocity) noexcept {
    std::size_t slot = 0;
    double lowestEnv = 1e9;
    for (std::size_t i = 0; i < kOpticVoices; ++i) {
      if (!voices_[i].active) { slot = i; break; }
      if (voices_[i].env < lowestEnv) { lowestEnv = voices_[i].env; slot = i; }
    }
    auto& v = voices_[slot];
    v.active = true;
    v.stage = EnvStage::Attack;
    v.mpeChannel = mpeChannel & 0x0F;
    v.midiNote = midiNote;
    v.baseHz = std::clamp(sanitizeDouble(freqHz, 261.63), 24.0, 7040.0);
    v.velocity = std::clamp(static_cast<double>(sanitizeDouble(velocity, 0.85)), 0.05, 1.0);
    v.env = 0.0;
    v.pitchBendCents = 0.0;
    v.slideNorm = 0.5;
    v.pressureNorm = 0.0;
    v.phases.fill(0.0);
    v.svfIc1L = 0.0;
    v.svfIc2L = 0.0;
    v.svfIc1R = 0.0;
    v.svfIc2R = 0.0;
    v.driftPhase = static_cast<double>(slot) * 0.91;
  }

  void mpeNoteOff(uint8_t mpeChannel, uint8_t midiNote) noexcept {
    const uint8_t ch = mpeChannel & 0x0F;
    for (auto& v : voices_) {
      if (v.active && v.midiNote == midiNote && (ch == 0 || v.mpeChannel == ch)) {
        v.stage = EnvStage::Release;
      }
    }
  }

  void mpeSetPitchBend(uint8_t mpeChannel, double centsOffset) noexcept {
    const uint8_t ch = mpeChannel & 0x0F;
    const double safeCents = std::clamp(sanitizeDouble(centsOffset, 0.0), -4800.0, 4800.0);
    for (auto& v : voices_) {
      if (v.active && (ch == 0 || v.mpeChannel == ch)) {
        v.pitchBendCents = safeCents;
      }
    }
  }

  void mpeSetSlide(uint8_t mpeChannel, float cc74Norm) noexcept {
    const uint8_t ch = mpeChannel & 0x0F;
    const double safe = std::clamp(sanitizeDouble(cc74Norm, 0.5), 0.0, 1.0);
    for (auto& v : voices_) {
      if (v.active && (ch == 0 || v.mpeChannel == ch)) {
        v.slideNorm = safe;
      }
    }
  }

  void mpeSetPressure(uint8_t mpeChannel, float pressureNorm) noexcept {
    const uint8_t ch = mpeChannel & 0x0F;
    const double safe = std::clamp(sanitizeDouble(pressureNorm, 0.0), 0.0, 1.0);
    for (auto& v : voices_) {
      if (v.active && (ch == 0 || v.mpeChannel == ch)) {
        v.pressureNorm = safe;
      }
    }
  }

  /// v4.1 (Ciclo 3): Sidechain Spectral Filter — filtra áudio real (Oud/guitarra) por 16 bandas 24-TET/Scala.
  void setSidechainSpectral(float sidechainMix, int rootPitchClass, int maqamIndex) noexcept {
    sidechainMix_.store(std::clamp(static_cast<float>(sanitizeDouble(sidechainMix, 0.0)), 0.0f, 1.0f), std::memory_order_relaxed);
    scRootPc_.store(((rootPitchClass % 12) + 12) % 12, std::memory_order_relaxed);
    scMaqamIdx_.store(std::clamp(maqamIndex, 0, 4), std::memory_order_relaxed);
  }

  void processSidechain(const float* inL, const float* inR, float* outL, float* outR, int frameCount, const MicrotonalTuningTable* tuning) noexcept {
    if (!outL || !outR || frameCount <= 0) return;
    render(outL, outR, frameCount);
    const double scMix = static_cast<double>(sidechainMix_.load(std::memory_order_relaxed));
    if (!inL || scMix <= 0.002) return;

    static constexpr std::array<std::array<int, 7>, 5> kMaqamQ{{
        {0, 4, 7, 10, 14, 18, 21},
        {0, 3, 6, 10, 14, 16, 20},
        {0, 2, 8, 10, 14, 16, 20},
        {0, 3, 6, 8, 12, 16, 20},
        {0, 4, 6, 10, 14, 16, 22}
    }};
    const int rootPc = scRootPc_.load(std::memory_order_relaxed);
    const int mq = scMaqamIdx_.load(std::memory_order_relaxed);
    const double bright = static_cast<double>(brightness_.load(std::memory_order_relaxed));
    const double baseHz = 130.81278265 * std::pow(2.0, static_cast<double>(rootPc) / 12.0);
    const double r = 0.986;
    std::array<double, 16> a1{};
    std::array<double, 16> a2{};
    std::array<double, 16> wBand{};
    for (std::size_t b = 0; b < 16; ++b) {
      double f = 220.0;
      if (tuning && tuning->hasCustomScala()) {
        const uint8_t midi = static_cast<uint8_t>(std::clamp<int>(48 + rootPc + static_cast<int>(b * 2), 24, 108));
        f = tuning->frequencyForMidi(midi);
      } else {
        const int q = kMaqamQ[static_cast<std::size_t>(mq)][b % 7] + static_cast<int>(b / 7) * 24;
        f = baseHz * std::pow(2.0, static_cast<double>(q) / 24.0);
      }
      f = std::clamp(f, 55.0, sr_ * 0.42);
      const double w = kTwoPi * f / sr_;
      a1[b] = -2.0 * r * std::cos(w);
      a2[b] = r * r;
      wBand[b] = (1.0 - r) * std::pow(1.0 / (1.0 + static_cast<double>(b) * 0.25), 1.3 - 0.7 * bright);
    }

    float blkPeak = peakLevel_.load(std::memory_order_relaxed);
    for (int i = 0; i < frameCount; ++i) {
      const double xL = sanitizeDouble(inL[i]);
      const double xR = inR ? sanitizeDouble(inR[i]) : xL;
      const double mono = 0.5 * (xL + xR);
      double specL = 0.0;
      double specR = 0.0;
      for (std::size_t b = 0; b < 16; ++b) {
        const double y = mono * wBand[b] - a1[b] * scY1_[b] - a2[b] * scY2_[b];
        scY2_[b] = scY1_[b];
        scY1_[b] = std::isfinite(y) ? std::clamp(y, -4.0, 4.0) : 0.0;
        if ((b & 1) == 0) { specL += scY1_[b] * 0.68; specR += scY1_[b] * 0.32; }
        else { specL += scY1_[b] * 0.32; specR += scY1_[b] * 0.68; }
      }
      const float yL = clampPeak(static_cast<float>(outL[i] + specL * scMix * 1.45));
      const float yR = clampPeak(static_cast<float>(outR[i] + specR * scMix * 1.45));
      outL[i] = yL;
      outR[i] = yR;
      blkPeak = std::fmax(blkPeak, std::fmax(std::fabs(yL), std::fabs(yR)));
    }
    peakLevel_.store(blkPeak, std::memory_order_relaxed);
  }

  [[nodiscard]] float getPeakLevel() const noexcept {
    return peakLevel_.load(std::memory_order_relaxed);
  }

  [[nodiscard]] int getActiveVoiceCount() const noexcept {
    return activeVoiceCount_.load(std::memory_order_relaxed);
  }

  void render(float* outL, float* outR, int frameCount) noexcept {
    if (!outL || !outR || frameCount <= 0) return;
    const int pal = palette_.load(std::memory_order_relaxed);
    smBright_.setTarget(static_cast<double>(brightness_.load(std::memory_order_relaxed)));
    smCutoff_.setTarget(static_cast<double>(filterCutoffHz_.load(std::memory_order_relaxed)));
    smReso_.setTarget(static_cast<double>(filterResonance_.load(std::memory_order_relaxed)));

    const double drift = static_cast<double>(organicDrift_.load(std::memory_order_relaxed));
    const double atkStep = 1.0 / std::max(1.0, static_cast<double>(attackSec_.load(std::memory_order_relaxed)) * sr_);
    const double decMult = std::exp(-3.8 / std::max(1.0, static_cast<double>(decaySec_.load(std::memory_order_relaxed)) * sr_));
    const double susLvl = static_cast<double>(sustainLevel_.load(std::memory_order_relaxed));
    const double relMult = std::exp(-4.5 / std::max(1.0, static_cast<double>(releaseSec_.load(std::memory_order_relaxed)) * sr_));
    const double nyquist = sr_ * 0.44;
    const std::size_t activePartials = (pal == 0) ? 10 : kOpticPartials;

    static constexpr std::array<double, 12> kBellRatios{
        1.0, 2.0, 2.756, 3.0, 4.07, 5.404, 6.76, 8.15, 9.52, 11.02, 12.6, 14.1};

    float blockPeak = 0.0f;

    for (int i = 0; i < frameCount; ++i) {
      const double baseBright = smBright_.next();
      const double baseCutoff = smCutoff_.next();
      const double reso = smReso_.next();
      const double kDamp = 2.0 - 1.82 * reso;  // Cytomic SVF damping (2.0 = flat, ~0.18 = high Q)

      double accL = 0.0;
      double accR = 0.0;

      for (auto& v : voices_) {
        if (!v.active) continue;

        // Envelope ADSR completo
        switch (v.stage) {
          case EnvStage::Attack:
            v.env += atkStep;
            if (v.env >= 1.0) { v.env = 1.0; v.stage = EnvStage::Decay; }
            break;
          case EnvStage::Decay:
            v.env = susLvl + (v.env - susLvl) * decMult;
            if (std::abs(v.env - susLvl) < 1e-4) { v.env = susLvl; v.stage = EnvStage::Sustain; }
            break;
          case EnvStage::Sustain:
            v.env = susLvl;
            break;
          case EnvStage::Release:
            v.env *= relMult;
            if (v.env < 1e-4) { v.active = false; v.stage = EnvStage::Idle; continue; }
            break;
          case EnvStage::Idle:
            v.active = false;
            continue;
        }

        v.driftPhase += kTwoPi * (0.65 + v.pressureNorm * 2.2) / sr_;
        if (v.driftPhase >= kTwoPi) v.driftPhase -= kTwoPi;
        const double driftMod = 1.0 + (drift * 0.004 + v.pressureNorm * 0.003) * std::sin(v.driftPhase);
        const double bendMult = std::pow(2.0, v.pitchBendCents / 1200.0);
        const double voiceBaseHz = v.baseHz * bendMult * driftMod;
        const double bright = std::clamp(baseBright + (v.slideNorm - 0.5) * 0.55 + v.pressureNorm * 0.25, 0.05, 1.0);

        double voiceL = 0.0;
        double voiceR = 0.0;
        const std::size_t pLimit = (pal == 4) ? kBellRatios.size() : activePartials;

        for (std::size_t p = 0; p < pLimit; ++p) {
          double harmonicRatio = static_cast<double>(p + 1);
          if (pal == 1) harmonicRatio = static_cast<double>(2 * p + 1);
          else if (pal == 4) harmonicRatio = kBellRatios[p];
          else if (pal == 5) harmonicRatio = static_cast<double>(p + 1) * std::sqrt(1.0 + 0.00028 * static_cast<double>(p * p));

          const double f = voiceBaseHz * harmonicRatio;
          if (f >= nyquist) break;

          double weight = std::pow(1.0 / std::max(1.0, harmonicRatio), 1.65 - bright * 0.95);
          if (pal == 2) {
            const double center = 4.0 + bright * 14.0;
            const double dist = harmonicRatio - center;
            weight *= std::exp(-(dist * dist) / 14.0) * 2.2;
          } else if (pal == 3) {
            // 3 picos formânticos vocais (F1 ~ 620Hz, F2 ~ 1450Hz, F3 ~ 2650Hz) deslocados por brightness
            const double shift = 0.72 + bright * 0.65;
            const double f1 = 620.0 * shift;
            const double f2 = 1450.0 * shift;
            const double f3 = 2650.0 * shift;
            const double g1 = std::exp(-((f - f1) * (f - f1)) / (2.0 * 180.0 * 180.0));
            const double g2 = std::exp(-((f - f2) * (f - f2)) / (2.0 * 320.0 * 320.0)) * 0.85;
            const double g3 = std::exp(-((f - f3) * (f - f3)) / (2.0 * 480.0 * 480.0)) * 0.55;
            weight *= (0.18 + 2.4 * (g1 + g2 + g3));
          } else if (pal == 4) {
            weight = std::pow(0.76, static_cast<double>(p)) * (0.55 + 0.65 * bright);
          } else if (pal == 5) {
            weight = std::pow(1.0 / harmonicRatio, 1.25 - bright * 0.55);
          }

          v.phases[p] += kTwoPi * f / sr_;
          if (v.phases[p] >= kTwoPi) v.phases[p] -= kTwoPi;
          const double s = std::sin(v.phases[p]) * weight;
          if ((p & 1) == 0) { voiceL += s * 0.62; voiceR += s * 0.38; }
          else { voiceL += s * 0.38; voiceR += s * 0.62; }
        }

        // Cytomic ZDF SVF Lowpass por voz modulado por MPE Slide (CC74) + Pressure
        const double effCutoff = std::clamp(
            baseCutoff * std::pow(2.0, (v.slideNorm - 0.5) * 2.2 + v.pressureNorm * 1.1),
            120.0, sr_ * 0.42);
        const double g = std::tan(3.14159265358979323846 * effCutoff / sr_);
        const double a1 = 1.0 / (1.0 + g * (g + kDamp));
        const double a2 = g * a1;
        const double a3 = g * a2;

        const double v3L = voiceL - v.svfIc2L;
        const double v1L = a1 * v.svfIc1L + a2 * v3L;
        const double v2L = v.svfIc2L + a2 * v.svfIc1L + a3 * v3L;
        v.svfIc1L = 2.0 * v1L - v.svfIc1L;
        v.svfIc2L = 2.0 * v2L - v.svfIc2L;

        const double v3R = voiceR - v.svfIc2R;
        const double v1R = a1 * v.svfIc1R + a2 * v3R;
        const double v2R = v.svfIc2R + a2 * v.svfIc1R + a3 * v3R;
        v.svfIc1R = 2.0 * v1R - v.svfIc1R;
        v.svfIc2R = 2.0 * v2R - v.svfIc2R;

        const double gain = v.env * v.velocity * (0.28 + 0.14 * v.pressureNorm);
        accL += v2L * gain;
        accR += v2R * gain;
      }

      const float yL = clampPeak(static_cast<float>(accL));
      const float yR = clampPeak(static_cast<float>(accR));
      outL[i] = yL;
      outR[i] = yR;
      blockPeak = std::fmax(blockPeak, std::fmax(std::fabs(yL), std::fabs(yR)));
    }

    int count = 0;
    for (const auto& v : voices_) {
      if (v.active) ++count;
    }
    activeVoiceCount_.store(count, std::memory_order_relaxed);
    const float prevPeak = peakLevel_.load(std::memory_order_relaxed);
    peakLevel_.store(std::fmax(blockPeak, prevPeak * 0.86f), std::memory_order_relaxed);
  }

 private:
  enum class EnvStage : uint8_t { Idle = 0, Attack, Decay, Sustain, Release };

  struct Voice {
    bool active{false};
    EnvStage stage{EnvStage::Idle};
    uint8_t mpeChannel{0};
    uint8_t midiNote{60};
    double baseHz{261.63};
    double velocity{0.85};
    double env{0.0};
    double pitchBendCents{0.0};
    double slideNorm{0.5};
    double pressureNorm{0.0};
    double driftPhase{0.0};
    double svfIc1L{0.0};
    double svfIc2L{0.0};
    double svfIc1R{0.0};
    double svfIc2R{0.0};
    std::array<double, kOpticPartials> phases{};
  };

  double sr_{48000.0};
  std::array<Voice, kOpticVoices> voices_{};
  OnePoleSmoother smBright_{};
  OnePoleSmoother smCutoff_{};
  OnePoleSmoother smReso_{};

  std::atomic<int> palette_{0};
  std::atomic<float> brightness_{0.55f};
  std::atomic<float> organicDrift_{0.20f};
  std::atomic<float> attackSec_{0.025f};
  std::atomic<float> decaySec_{0.180f};
  std::atomic<float> sustainLevel_{0.78f};
  std::atomic<float> releaseSec_{0.42f};
  std::atomic<float> filterCutoffHz_{7200.0f};
  std::atomic<float> filterResonance_{0.25f};
  std::atomic<float> sidechainMix_{0.0f};
  std::atomic<int> scRootPc_{0};
  std::atomic<int> scMaqamIdx_{0};
  std::array<double, 16> scY1_{};
  std::array<double, 16> scY2_{};
  std::atomic<float> peakLevel_{0.0f};
  std::atomic<int> activeVoiceCount_{0};
};

// ============================================================================
// 4. Sayr Kinetix Engine v2 — Multi-Partícula (1..4) + Note-Off + Quantize + Modulador CC
// ============================================================================
struct KinetixMidiEvent {
  uint8_t midiNote;
  uint8_t velocity;
  uint16_t pitchBend14;  // 8192 = centro (0c)
  uint8_t slideCC74;
  uint8_t mpeChannel;    // 1..14 (Lower Zone)
};

struct KinetixMidiEventV2 {
  uint8_t isNoteOn;      // 1 = Note-On, 0 = Note-Off
  uint8_t midiNote;
  uint8_t velocity;
  uint16_t pitchBend14;
  uint8_t slideCC74;
  uint8_t mpeChannel;
  uint8_t particleIndex;
};

struct KinetixModulationFrame {
  uint8_t cc74;
  uint8_t cc1;
  uint8_t cc11;
  float normX;
  float normY;
  float speed;
  std::array<float, kKinetixMaxParticles> particleX;
  std::array<float, kKinetixMaxParticles> particleY;
};

class KinetixEngine {
 public:
  KinetixEngine() { reset(); }

  void reset() noexcept {
    static constexpr std::array<double, kKinetixMaxParticles> kInitX{0.45, -0.55, 0.25, -0.35};
    static constexpr std::array<double, kKinetixMaxParticles> kInitY{-0.25, 0.42, 0.65, -0.60};
    static constexpr std::array<double, kKinetixMaxParticles> kInitVx{0.82, -0.68, 0.54, -0.92};
    static constexpr std::array<double, kKinetixMaxParticles> kInitVy{0.61, 0.74, -0.83, -0.48};
    for (std::size_t p = 0; p < kKinetixMaxParticles; ++p) {
      particles_[p].x = kInitX[p];
      particles_[p].y = kInitY[p];
      particles_[p].vx = kInitVx[p];
      particles_[p].vy = kInitVy[p];
      particles_[p].cooldownSec = 0.0;
      particles_[p].pendingHit = false;
    }
    for (auto& slot : activeNotes_) {
      slot.active = false;
      slot.remainingSec = 0.0;
    }
    accumSec_ = 0.0;
    gridPhaseSec_ = 0.0;
    nextMpeChannel_ = 1;
  }

  /// scene: 0=Pêndulo, 1=Órbita Gravitacional, 2=Câmara de Partículas
  void setParameters(int scene, float gravity, float energy, int rootPitchClass, int maqamIndex) noexcept {
    scene_.store(std::clamp(scene, 0, 2), std::memory_order_relaxed);
    gravity_.store(std::clamp(static_cast<float>(sanitizeDouble(gravity, 0.55)), 0.05f, 1.5f), std::memory_order_relaxed);
    energy_.store(std::clamp(static_cast<float>(sanitizeDouble(energy, 0.70)), 0.1f, 1.5f), std::memory_order_relaxed);
    rootPc_.store(((rootPitchClass % 12) + 12) % 12, std::memory_order_relaxed);
    maqamIdx_.store(std::clamp(maqamIndex, 0, 4), std::memory_order_relaxed);
  }

  void setExtendedConfig(int particleCount, float gateLengthSec, float bendRangeSemitones, bool useScalaTable) noexcept {
    particleCount_.store(std::clamp(particleCount, 1, static_cast<int>(kKinetixMaxParticles)), std::memory_order_relaxed);
    gateLengthSec_.store(std::clamp(static_cast<float>(sanitizeDouble(gateLengthSec, 0.28)), 0.04f, 4.0f), std::memory_order_relaxed);
    bendRangeSemis_.store(std::clamp(static_cast<float>(sanitizeDouble(bendRangeSemitones, 2.0)), 1.0f, 48.0f), std::memory_order_relaxed);
    useScalaTable_.store(useScalaTable, std::memory_order_relaxed);
  }

  /// quantizeDiv: 0=Livre, 1=1/4, 2=1/8, 3=1/16, 4=1/8T
  void setTransport(bool syncToHost, bool isPlaying, double bpm, int quantizeDiv) noexcept {
    syncToHost_.store(syncToHost, std::memory_order_relaxed);
    hostPlaying_.store(isPlaying, std::memory_order_relaxed);
    hostBpm_.store(std::clamp(sanitizeDouble(bpm, 112.0), 30.0, 280.0), std::memory_order_relaxed);
    quantizeDiv_.store(std::clamp(quantizeDiv, 0, 4), std::memory_order_relaxed);
  }

  /// v4.1 (Ciclo 3): Audio-Driven Physics — ataques reais (risha/palheta) injetam impulso nas partículas.
  void setAudioTriggerConfig(float sensitivity, float thresholdDb) noexcept {
    audioSensitivity_.store(std::clamp(static_cast<float>(sanitizeDouble(sensitivity, 0.75)), 0.0f, 2.0f), std::memory_order_relaxed);
    audioThreshDb_.store(std::clamp(static_cast<float>(sanitizeDouble(thresholdDb, -34.0)), -60.0f, -6.0f), std::memory_order_relaxed);
  }

  int32_t feedAudioBlock(const float* inL, const float* inR, int frameCount, double sampleRate) noexcept {
    if (!inL || frameCount <= 0) return 0;
    const double sens = static_cast<double>(audioSensitivity_.load(std::memory_order_relaxed));
    if (sens <= 0.01) return 0;
    const double threshLin = std::pow(10.0, static_cast<double>(audioThreshDb_.load(std::memory_order_relaxed)) / 20.0);
    const double sr = std::clamp(sanitizeDouble(sampleRate, 48000.0), 8000.0, 192000.0);
    int32_t impulses = 0;
    for (int i = 0; i < frameCount; ++i) {
      const double sL = sanitizeDouble(inL[i]);
      const double sR = inR ? sanitizeDouble(inR[i]) : sL;
      const double absM = 0.5 * (std::fabs(sL) + std::fabs(sR));
      audioEnvFast_ = audioEnvFast_ * 0.94 + absM * 0.06;
      audioEnvSlow_ = audioEnvSlow_ * 0.996 + absM * 0.004;
      audioCooldownSec_ = std::max(0.0, audioCooldownSec_ - (1.0 / sr));
      if (audioCooldownSec_ <= 0.0 && audioEnvFast_ > threshLin && audioEnvFast_ > audioEnvSlow_ * 2.1 + threshLin * 0.5) {
        const double kick = std::clamp(audioEnvFast_ * 2.2 * sens, 0.25, 1.8);
        const int pCount = particleCount_.load(std::memory_order_relaxed);
        for (int p = 0; p < pCount; ++p) {
          auto& pt = particles_[static_cast<std::size_t>(p)];
          const double angle = 0.785398 + static_cast<double>(p) * 1.570796;
          pt.vx = std::clamp(pt.vx + std::cos(angle) * kick, -2.8, 2.8);
          pt.vy = std::clamp(pt.vy + std::sin(angle) * kick, -2.8, 2.8);
          pt.pendingHit = true;
          pt.pendingSpeed = std::hypot(pt.vx, pt.vy);
        }
        audioCooldownSec_ = 0.065;
        ++impulses;
      }
    }
    return impulses;
  }

  /// Compatibilidade v1: avança simulação e retorna até 1 evento Note-On MPE.
  bool step(double deltaSec, KinetixMidiEvent& outEvent) noexcept {
    KinetixMidiEventV2 evs[4]{};
    KinetixModulationFrame mod{};
    const int n = stepV2(deltaSec, nullptr, evs, 4, &mod);
    for (int i = 0; i < n; ++i) {
      if (evs[i].isNoteOn != 0) {
        outEvent.midiNote = evs[i].midiNote;
        outEvent.velocity = evs[i].velocity;
        outEvent.pitchBend14 = evs[i].pitchBend14;
        outEvent.slideCC74 = evs[i].slideCC74;
        outEvent.mpeChannel = evs[i].mpeChannel;
        return true;
      }
    }
    return false;
  }

  /// Avança simulação multi-partícula (dt=1/120), emite Note-On + Note-Off temporizados e frame de modulação CC contínua.
  int stepV2(double deltaSec, const MicrotonalTuningTable* tuning, KinetixMidiEventV2* outEvents, int maxEvents, KinetixModulationFrame* outMod) noexcept {
    const double safeDelta = std::clamp(sanitizeDouble(deltaSec, 0.0), 0.0, 0.1);
    int emitted = 0;

    // 1. Sempre processa expiração de gates (Note-Offs temporizados) para nunca prender notas
    for (auto& slot : activeNotes_) {
      if (!slot.active) continue;
      slot.remainingSec -= safeDelta;
      if (slot.remainingSec <= 0.0) {
        slot.active = false;
        if (outEvents && emitted < maxEvents) {
          outEvents[emitted++] = KinetixMidiEventV2{0, slot.midiNote, 0, 8192, 64, slot.mpeChannel, slot.particleIndex};
        }
      }
    }

    const bool syncOn = syncToHost_.load(std::memory_order_relaxed);
    const bool playing = hostPlaying_.load(std::memory_order_relaxed);
    if (syncOn && !playing) {
      fillModFrame(outMod);
      return emitted;
    }

    const double dt = 1.0 / 120.0;
    accumSec_ += safeDelta;
    const int sc = scene_.load(std::memory_order_relaxed);
    const double g = static_cast<double>(gravity_.load(std::memory_order_relaxed));
    const double en = static_cast<double>(energy_.load(std::memory_order_relaxed));
    const int pCount = particleCount_.load(std::memory_order_relaxed);
    const int qDiv = quantizeDiv_.load(std::memory_order_relaxed);
    const double bpm = hostBpm_.load(std::memory_order_relaxed);
    const double gateSec = static_cast<double>(gateLengthSec_.load(std::memory_order_relaxed));

    double gridStepSec = 0.0;
    if (qDiv == 1) gridStepSec = 60.0 / bpm;
    else if (qDiv == 2) gridStepSec = 30.0 / bpm;
    else if (qDiv == 3) gridStepSec = 15.0 / bpm;
    else if (qDiv == 4) gridStepSec = 20.0 / bpm;

    bool gridTick = (gridStepSec <= 0.0);
    if (gridStepSec > 0.0) {
      gridPhaseSec_ += safeDelta;
      if (gridPhaseSec_ >= gridStepSec) {
        gridPhaseSec_ = std::fmod(gridPhaseSec_, gridStepSec);
        gridTick = true;
      }
    }

    while (accumSec_ >= dt) {
      accumSec_ -= dt;
      for (int p = 0; p < pCount; ++p) {
        auto& pt = particles_[static_cast<std::size_t>(p)];
        pt.cooldownSec = std::max(0.0, pt.cooldownSec - dt);
        const double prevX = pt.x;
        const double prevY = pt.y;
        const double pScale = 1.0 + 0.12 * static_cast<double>(p);

        if (sc == 0) {
          const double ax = -5.2 * g * pScale * pt.x - 0.14 * pt.vx + 0.45 * en * std::sin(pt.y * 3.1 + p);
          const double ay = -3.8 * g * pt.y - 0.12 * pt.vy - 0.35 * en * std::cos(pt.x * 2.7 - p);
          pt.vx += ax * dt;
          pt.vy += ay * dt;
        } else if (sc == 1) {
          const double r2 = std::max(0.08, pt.x * pt.x + pt.y * pt.y);
          const double invR3 = 1.0 / (r2 * std::sqrt(r2));
          pt.vx += (-2.2 * g * pScale * pt.x * invR3) * dt;
          pt.vy += (-2.2 * g * pScale * pt.y * invR3) * dt;
        } else {
          pt.vy -= 1.8 * g * pScale * dt;
        }

        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;

        bool hit = false;
        if (pt.x > 1.0) { pt.x = 1.0; pt.vx = -std::abs(pt.vx) * (0.85 + 0.14 * en); hit = true; }
        else if (pt.x < -1.0) { pt.x = -1.0; pt.vx = std::abs(pt.vx) * (0.85 + 0.14 * en); hit = true; }
        if (pt.y > 1.0) { pt.y = 1.0; pt.vy = -std::abs(pt.vy) * (0.85 + 0.14 * en); hit = true; }
        else if (pt.y < -1.0) { pt.y = -1.0; pt.vy = std::abs(pt.vy) * (0.85 + 0.14 * en); hit = true; }
        if (sc != 2 && ((prevX < 0.0 && pt.x >= 0.0) || (prevX > 0.0 && pt.x <= 0.0) ||
                        (prevY < 0.0 && pt.y >= 0.0) || (prevY > 0.0 && pt.y <= 0.0))) {
          hit = true;
        }

        const double speed = std::hypot(pt.vx, pt.vy);
        const double targetMin = 0.45 * en;
        if (speed < targetMin && speed > 1e-6) {
          const double boost = targetMin / speed;
          pt.vx *= boost;
          pt.vy *= boost;
        } else if (speed > 2.8) {
          const double damp = 2.8 / speed;
          pt.vx *= damp;
          pt.vy *= damp;
        }

        if (hit && pt.cooldownSec <= 0.0) {
          pt.pendingHit = true;
          pt.pendingSpeed = speed;
          pt.cooldownSec = std::clamp(0.24 - 0.11 * en, 0.07, 0.28);
        }
      }
    }

    if (gridTick) {
      for (int p = 0; p < pCount; ++p) {
        auto& pt = particles_[static_cast<std::size_t>(p)];
        if (!pt.pendingHit) continue;
        pt.pendingHit = false;
        if (outEvents && emitted < maxEvents) {
          const auto ev = quantizeNote(pt.x, pt.y, pt.pendingSpeed, static_cast<uint8_t>(p), tuning);
          outEvents[emitted++] = ev;
          registerActiveNote(ev.midiNote, ev.mpeChannel, static_cast<uint8_t>(p), gateSec);
        }
      }
    }

    fillModFrame(outMod);
    return emitted;
  }

 private:
  struct Particle {
    double x{0.45};
    double y{-0.25};
    double vx{0.82};
    double vy{0.61};
    double cooldownSec{0.0};
    bool pendingHit{false};
    double pendingSpeed{0.8};
  };

  struct ActiveNote {
    bool active{false};
    uint8_t midiNote{60};
    uint8_t mpeChannel{1};
    uint8_t particleIndex{0};
    double remainingSec{0.0};
  };

  void registerActiveNote(uint8_t midiNote, uint8_t mpeChannel, uint8_t particleIndex, double gateSec) noexcept {
    for (auto& slot : activeNotes_) {
      if (!slot.active) {
        slot = ActiveNote{true, midiNote, mpeChannel, particleIndex, gateSec};
        return;
      }
    }
    activeNotes_[0] = ActiveNote{true, midiNote, mpeChannel, particleIndex, gateSec};
  }

  void fillModFrame(KinetixModulationFrame* outMod) const noexcept {
    if (!outMod) return;
    const auto& p0 = particles_[0];
    const double spd = std::hypot(p0.vx, p0.vy);
    outMod->normX = static_cast<float>(std::clamp(0.5 * (p0.x + 1.0), 0.0, 1.0));
    outMod->normY = static_cast<float>(std::clamp(0.5 * (p0.y + 1.0), 0.0, 1.0));
    outMod->speed = static_cast<float>(std::clamp(spd / 2.8, 0.0, 1.0));
    outMod->cc74 = static_cast<uint8_t>(std::clamp(outMod->normX * 127.0f, 0.0f, 127.0f));
    outMod->cc1 = static_cast<uint8_t>(std::clamp(outMod->normY * 127.0f, 0.0f, 127.0f));
    outMod->cc11 = static_cast<uint8_t>(std::clamp(outMod->speed * 127.0f, 0.0f, 127.0f));
    for (std::size_t i = 0; i < kKinetixMaxParticles; ++i) {
      outMod->particleX[i] = static_cast<float>(particles_[i].x);
      outMod->particleY[i] = static_cast<float>(particles_[i].y);
    }
  }

  KinetixMidiEventV2 quantizeNote(double x, double y, double speed, uint8_t particleIdx, const MicrotonalTuningTable* tuning) noexcept {
    static constexpr std::array<std::array<int, 7>, 5> kMaqamQ{{
        {0, 4, 7, 10, 14, 18, 21},  // Rast
        {0, 3, 6, 10, 14, 16, 20},  // Bayati
        {0, 2, 8, 10, 14, 16, 20},  // Hijaz
        {0, 3, 6, 8, 12, 16, 20},   // Saba
        {0, 4, 6, 10, 14, 16, 22}   // Nahawand
    }};
    const int mq = maqamIdx_.load(std::memory_order_relaxed);
    const int root = rootPc_.load(std::memory_order_relaxed);
    const double bendRangeCents = static_cast<double>(bendRangeSemis_.load(std::memory_order_relaxed)) * 100.0;
    const bool useScala = useScalaTable_.load(std::memory_order_relaxed) && tuning && tuning->hasCustomScala();

    const double normY = std::clamp(0.5 * (y + 1.0), 0.0, 0.999);
    int midi = 60;
    double centsOffset = 0.0;

    if (useScala) {
      const int totalNote = static_cast<int>(normY * 24.0);
      midi = std::clamp(48 + root + totalNote, 24, 108);
      const double targetHz = tuning->frequencyForMidi(static_cast<uint8_t>(midi));
      const double equalHz = 440.0 * std::pow(2.0, (static_cast<double>(midi) - 69.0) / 12.0);
      centsOffset = 1200.0 * std::log2(std::max(1e-6, targetHz / equalHz));
    } else {
      const int totalDegree = static_cast<int>(normY * 14.0);
      const int oct = totalDegree / 7;
      const int deg = totalDegree % 7;
      const int qOffset = kMaqamQ[static_cast<std::size_t>(mq)][static_cast<std::size_t>(deg)];
      const int semis = qOffset / 2;
      const int quarterRem = qOffset % 2;
      midi = std::clamp(48 + root + oct * 12 + semis, 24, 108);
      centsOffset = (quarterRem == 1) ? 50.0 : 0.0;
    }

    const double normBend = std::clamp(centsOffset / std::max(100.0, bendRangeCents), -1.0, 1.0);
    const uint16_t pb14 = static_cast<uint16_t>(std::clamp(std::lround(8192.0 + normBend * 8191.0), 0L, 16383L));
    const uint8_t vel = static_cast<uint8_t>(std::clamp(42.0 + speed * 42.0, 36.0, 127.0));
    const uint8_t cc74 = static_cast<uint8_t>(std::clamp(0.5 * (x + 1.0) * 127.0, 0.0, 127.0));
    const uint8_t ch = nextMpeChannel_;
    nextMpeChannel_ = static_cast<uint8_t>((nextMpeChannel_ % 14) + 1);
    return KinetixMidiEventV2{1, static_cast<uint8_t>(midi), vel, pb14, cc74, ch, particleIdx};
  }

  std::array<Particle, kKinetixMaxParticles> particles_{};
  std::array<ActiveNote, 16> activeNotes_{};
  double accumSec_{0.0};
  double gridPhaseSec_{0.0};
  uint8_t nextMpeChannel_{1};

  std::atomic<int> scene_{1};
  std::atomic<float> gravity_{0.55f};
  std::atomic<float> energy_{0.70f};
  std::atomic<int> rootPc_{0};
  std::atomic<int> maqamIdx_{0};
  std::atomic<int> particleCount_{1};
  std::atomic<float> gateLengthSec_{0.28f};
  std::atomic<float> bendRangeSemis_{2.0f};
  std::atomic<bool> useScalaTable_{false};
  std::atomic<bool> syncToHost_{false};
  std::atomic<bool> hostPlaying_{true};
  std::atomic<double> hostBpm_{112.0};
  std::atomic<int> quantizeDiv_{0};
  std::atomic<float> audioSensitivity_{0.75f};
  std::atomic<float> audioThreshDb_{-34.0f};
  double audioEnvFast_{0.0};
  double audioEnvSlow_{0.0};
  double audioCooldownSec_{0.0};
};

// ============================================================================
// 5. Kernel Unificado SayrDreamDSPKernel
// ============================================================================
class SayrDreamDSPKernel {
 public:
  void initialize(double sampleRate) {
    sr_ = std::clamp(sanitizeDouble(sampleRate, 48000.0), 8000.0, 192000.0);
    tape_.prepare(sr_);
    modal_.prepare(sr_);
    optic_.prepare(sr_);
    kinetix_.reset();
  }

  void processBlock(const float* inL, const float* inR, float* outL, float* outR, int frameCount) noexcept {
    const float mx = macros_.macroX.load(std::memory_order_relaxed);
    const float my = macros_.macroY.load(std::memory_order_relaxed);
    const float wet = std::clamp(0.25f + my * 0.65f, 0.0f, 1.0f);
    modal_.processBlock(inL, inR, outL, outR, frameCount, wet, 0.6f + mx * 0.8f);
  }

  MicrotonalTuningTable& tuning() noexcept { return tuning_; }
  DreamMacroState& macros() noexcept { return macros_; }
  TapeEngine& tape() noexcept { return tape_; }
  ModalResonatorBank& modal() noexcept { return modal_; }
  OpticEngine& optic() noexcept { return optic_; }
  KinetixEngine& kinetix() noexcept { return kinetix_; }

 private:
  double sr_{48000.0};
  MicrotonalTuningTable tuning_{};
  DreamMacroState macros_{};
  TapeEngine tape_{};
  ModalResonatorBank modal_{};
  OpticEngine optic_{};
  KinetixEngine kinetix_{};
};

}  // namespace sayr::dream
