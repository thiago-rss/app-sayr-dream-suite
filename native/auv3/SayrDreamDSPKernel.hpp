#pragma once
/**
 * SayrDreamDSPKernel.hpp — C++20 Lock-Free DSP Kernel Unificado (v3.8.0)
 * Núcleo compartilhado entre Sayr Dream Suite (WASM / Tauri FFI) e Sayr Audio Plugins (4 AUv3s):
 *  1. TapeEngine   — 4 rolos magnéticos assíncronos (Hermite cúbica, varispeed, wow/flutter, crosstalk, tanh)
 *  2. BodyEngine   — 16 modos biquad por geometria + FDN Householder 8 canais + Freeze espectral
 *  3. OpticEngine  — 32 parciais aditivos contínuos em fase + tabela microtonal 128 notas Scala + drift orgânico
 *  4. KinetixEngine — Integrador físico determinístico (Semi-Implicit Euler dt=1/120) + quantizador 24-TET/MPE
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
  }

  void loadScalaTable(const std::array<double, kMidiNotes>& freqs) noexcept {
    for (std::size_t m = 0; m < kMidiNotes; ++m) {
      const double clamped = std::clamp(sanitizeDouble(freqs[m], 440.0), 16.0, 20000.0);
      tableHz_[m].store(clamped, std::memory_order_relaxed);
    }
  }

  [[nodiscard]] double frequencyForMidi(uint8_t midiNote) const noexcept {
    return tableHz_[midiNote & 0x7F].load(std::memory_order_relaxed);
  }

 private:
  std::array<std::atomic<double>, kMidiNotes> tableHz_{};
};

// ============================================================================
// 1. Sayr Tape Engine — 4 Rolos Assíncronos + Hermite + Wow/Flutter + Crosstalk
// ============================================================================
class TapeEngine {
 public:
  void prepare(double sampleRate) {
    sr_ = std::clamp(sanitizeDouble(sampleRate, 48000.0), 8000.0, 192000.0);
    // Máximo 4.0 segundos por rolo (pré-alocado uma única vez fora do thread de áudio)
    const std::size_t maxLen = static_cast<std::size_t>(sr_ * 4.0) + 16;
    static constexpr std::array<double, kTapeReels> kDefaultSec{0.62, 1.06, 1.42, 2.26};
    for (std::size_t r = 0; r < kTapeReels; ++r) {
      bufL_[r].assign(maxLen, 0.0f);
      bufR_[r].assign(maxLen, 0.0f);
      reelLen_[r] = std::max<std::size_t>(256, static_cast<std::size_t>(sr_ * kDefaultSec[r]));
      writePos_[r] = 0;
      readPos_[r] = 0.0;
      lpL_[r] = 0.0;
      lpR_[r] = 0.0;
      lfoPhase_[r] = static_cast<double>(r) * 1.37;
    }
  }

  void reset() noexcept {
    for (std::size_t r = 0; r < kTapeReels; ++r) {
      std::fill(bufL_[r].begin(), bufL_[r].end(), 0.0f);
      std::fill(bufR_[r].begin(), bufR_[r].end(), 0.0f);
      writePos_[r] = 0;
      readPos_[r] = 0.0;
      lpL_[r] = 0.0;
      lpR_[r] = 0.0;
    }
  }

  void setParameters(float speed, float feedback, float wowDepth, float wear, float crosstalk, float mix) noexcept {
    speed_.store(std::clamp(static_cast<float>(sanitizeDouble(speed, 1.0)), -2.0f, 2.0f), std::memory_order_relaxed);
    feedback_.store(std::clamp(static_cast<float>(sanitizeDouble(feedback, 0.58)), 0.0f, 0.94f), std::memory_order_relaxed);
    wowDepth_.store(std::clamp(static_cast<float>(sanitizeDouble(wowDepth, 0.22)), 0.0f, 1.0f), std::memory_order_relaxed);
    wear_.store(std::clamp(static_cast<float>(sanitizeDouble(wear, 0.32)), 0.0f, 1.0f), std::memory_order_relaxed);
    crosstalk_.store(std::clamp(static_cast<float>(sanitizeDouble(crosstalk, 0.18)), 0.0f, 0.85f), std::memory_order_relaxed);
    mix_.store(std::clamp(static_cast<float>(sanitizeDouble(mix, 0.50)), 0.0f, 1.0f), std::memory_order_relaxed);
  }

  void setFreeze(bool enabled) noexcept {
    freeze_.store(enabled, std::memory_order_relaxed);
  }

  void processBlock(const float* inL, const float* inR, float* outL, float* outR, int frameCount) noexcept {
    if (!outL || !outR || frameCount <= 0) return;
    const double baseSpeed = static_cast<double>(speed_.load(std::memory_order_relaxed));
    const double fb = static_cast<double>(feedback_.load(std::memory_order_relaxed));
    const double wow = static_cast<double>(wowDepth_.load(std::memory_order_relaxed));
    const double wear = static_cast<double>(wear_.load(std::memory_order_relaxed));
    const double xtalk = static_cast<double>(crosstalk_.load(std::memory_order_relaxed));
    const double wet = static_cast<double>(mix_.load(std::memory_order_relaxed));
    const double dry = 1.0 - wet;
    const bool frozen = freeze_.load(std::memory_order_relaxed);

    // Filtro LP de desgaste (oxide wear): 12 kHz (limpo) até 1.4 kHz (oxidado)
    const double cutoffHz = 12000.0 * std::pow(0.12, wear);
    const double lpCoeff = 1.0 - std::exp(-kTwoPi * cutoffHz / sr_);
    static constexpr std::array<double, kTapeReels> kWowRates{0.31, 0.47, 0.71, 1.13};
    static constexpr std::array<double, kTapeReels> kReelPans{-0.65, -0.22, 0.22, 0.65};
    static constexpr std::array<double, kTapeReels> kSpeedRatios{1.0, 0.75, 1.25, 0.5};

    for (int i = 0; i < frameCount; ++i) {
      const double xL = inL ? sanitizeDouble(inL[i]) : 0.0;
      const double xR = inR ? sanitizeDouble(inR[i]) : xL;

      std::array<double, kTapeReels> tapL{};
      std::array<double, kTapeReels> tapR{};

      for (std::size_t r = 0; r < kTapeReels; ++r) {
        const std::size_t len = reelLen_[r];
        if (len < 8 || bufL_[r].size() < len) continue;

        lfoPhase_[r] += kTwoPi * kWowRates[r] / sr_;
        if (lfoPhase_[r] >= kTwoPi) lfoPhase_[r] -= kTwoPi;
        const double wowMod = 1.0 + wow * 0.018 * std::sin(lfoPhase_[r]);
        const double effSpeed = (std::abs(baseSpeed) < 0.02 ? 0.02 : baseSpeed) * kSpeedRatios[r] * wowMod;

        readPos_[r] += effSpeed;
        while (readPos_[r] >= static_cast<double>(len)) readPos_[r] -= static_cast<double>(len);
        while (readPos_[r] < 0.0) readPos_[r] += static_cast<double>(len);

        tapL[r] = hermiteRead(bufL_[r], len, readPos_[r]);
        tapR[r] = hermiteRead(bufR_[r], len, readPos_[r]);
      }

      double sumL = 0.0;
      double sumR = 0.0;
      for (std::size_t r = 0; r < kTapeReels; ++r) {
        const std::size_t len = reelLen_[r];
        if (len < 8 || bufL_[r].size() < len) continue;
        const std::size_t neighbor = (r + 1) % kTapeReels;
        const double crossL = tapL[r] + xtalk * 0.35 * tapL[neighbor];
        const double crossR = tapR[r] + xtalk * 0.35 * tapR[neighbor];

        // Desgaste LP + saturação magnética suave
        lpL_[r] += lpCoeff * (crossL - lpL_[r]);
        lpR_[r] += lpCoeff * (crossR - lpR_[r]);
        const double satL = std::tanh(lpL_[r] * (1.0 + wear * 0.85));
        const double satR = std::tanh(lpR_[r] * (1.0 + wear * 0.85));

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

      outL[i] = clampPeak(static_cast<float>(xL * dry + sumL * 0.62 * wet));
      outR[i] = clampPeak(static_cast<float>(xR * dry + sumR * 0.62 * wet));
    }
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

  double sr_{48000.0};
  std::array<std::vector<float>, kTapeReels> bufL_{};
  std::array<std::vector<float>, kTapeReels> bufR_{};
  std::array<std::size_t, kTapeReels> reelLen_{};
  std::array<std::size_t, kTapeReels> writePos_{};
  std::array<double, kTapeReels> readPos_{};
  std::array<double, kTapeReels> lpL_{};
  std::array<double, kTapeReels> lpR_{};
  std::array<double, kTapeReels> lfoPhase_{};

  std::atomic<float> speed_{1.0f};
  std::atomic<float> feedback_{0.58f};
  std::atomic<float> wowDepth_{0.22f};
  std::atomic<float> wear_{0.32f};
  std::atomic<float> crosstalk_{0.18f};
  std::atomic<float> mix_{0.50f};
  std::atomic<bool> freeze_{false};
};

// ============================================================================
// 2. Sayr Body Engine — Banco Modal 16 Modos + FDN Householder 8 Canais + Freeze
// ============================================================================
class ModalResonatorBank {
 public:
  void prepare(double sampleRate) {
    sr_ = std::clamp(sanitizeDouble(sampleRate, 48000.0), 8000.0, 192000.0);
    // Pré-aloca linhas de atraso primas para FDN de 8 canais
    static constexpr std::array<std::size_t, kFdnChannels> kPrimeDelays{317, 461, 619, 787, 967, 1153, 1361, 1597};
    const double srScale = sr_ / 48000.0;
    for (std::size_t c = 0; c < kFdnChannels; ++c) {
      const std::size_t dLen = std::max<std::size_t>(64, static_cast<std::size_t>(kPrimeDelays[c] * srScale));
      fdnBuf_[c].assign(dLen, 0.0f);
      fdnPos_[c] = 0;
      fdnLp_[c] = 0.0;
    }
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
  }

  /// geometry: 0=Cavidade 3D (Oud/Madeira), 1=Placa Retangular, 2=Membrana Circular, 3=Tubo Ressonante
  void configureGeometry(int geometry, double sizeScale, double damping, double fdnFeedback) noexcept {
    const double scale = std::clamp(sanitizeDouble(sizeScale, 1.0), 0.35, 2.8);
    const double damp = std::clamp(sanitizeDouble(damping, 0.35), 0.02, 0.98);
    fdnFeedback_.store(std::clamp(static_cast<float>(sanitizeDouble(fdnFeedback, 0.45)), 0.0f, 0.92f), std::memory_order_relaxed);
    damping_.store(static_cast<float>(damp), std::memory_order_relaxed);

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

  void setModalFrequencies(const std::array<double, kModalCount>& freqs, double qScale, double damping) noexcept {
    const double safeQ = std::max(0.25, sanitizeDouble(qScale, 1.0));
    const double safeDamp = std::clamp(sanitizeDouble(damping, 0.35), 0.01, 0.98);
    const double baseR = std::clamp(0.9993 - safeDamp * 0.0085, 0.955, 0.99975);
    for (std::size_t i = 0; i < kModalCount; ++i) {
      const double f = std::clamp(sanitizeDouble(freqs[i], 220.0), 30.0, sr_ * 0.42);
      const double omega = kTwoPi * f / sr_;
      const double r = std::pow(baseR, 1.0 / safeQ);
      a1_[i] = -2.0 * r * std::cos(omega);
      a2_[i] = r * r;
      gain_[i] = (1.0 - r) * (1.0 / (1.0 + static_cast<double>(i) * 0.14));
    }
  }

  void setFreeze(bool enabled) noexcept {
    freeze_.store(enabled, std::memory_order_relaxed);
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
    const double wet = std::clamp(sanitizeDouble(wetMix, 0.5), 0.0, 1.0);
    const double dry = 1.0 - wet;
    const double exc = std::clamp(sanitizeDouble(exciteGain, 1.0), 0.1, 2.5);
    const bool frozen = freeze_.load(std::memory_order_relaxed);
    const double fb = frozen ? 0.992 : static_cast<double>(fdnFeedback_.load(std::memory_order_relaxed));
    const double damp = static_cast<double>(damping_.load(std::memory_order_relaxed));
    const double lpCoeff = 1.0 - std::exp(-kTwoPi * (14000.0 * std::pow(0.14, damp)) / sr_);

    for (int i = 0; i < frameCount; ++i) {
      const double xL = inL ? sanitizeDouble(inL[i]) : 0.0;
      const double xR = inR ? sanitizeDouble(inR[i]) : xL;
      const double mono = 0.5 * (xL + xR);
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

      const double bodyL = modalOut * 0.58 + fdnL * 0.24;
      const double bodyR = modalOut * 0.58 + fdnR * 0.24;
      outL[i] = clampPeak(static_cast<float>(xL * dry + bodyL * wet));
      outR[i] = clampPeak(static_cast<float>(xR * dry + bodyR * wet));
    }
  }

 private:
  double sr_{48000.0};
  std::array<double, kModalCount> a1_{};
  std::array<double, kModalCount> a2_{};
  std::array<double, kModalCount> gain_{};
  std::array<double, kModalCount> y1_{};
  std::array<double, kModalCount> y2_{};

  std::array<std::vector<float>, kFdnChannels> fdnBuf_{};
  std::array<std::size_t, kFdnChannels> fdnPos_{};
  std::array<double, kFdnChannels> fdnLp_{};
  std::atomic<float> fdnFeedback_{0.45f};
  std::atomic<float> damping_{0.35f};
  std::atomic<bool> freeze_{false};
};

// ============================================================================
// 3. Sayr Optic Engine — Sintetizador Aditivo Espectral (32 Parciais, 8 Vozes)
// ============================================================================
class OpticEngine {
 public:
  void prepare(double sampleRate) noexcept {
    sr_ = std::clamp(sanitizeDouble(sampleRate, 48000.0), 8000.0, 192000.0);
    panic();
  }

  void panic() noexcept {
    for (auto& v : voices_) {
      v.active = false;
      v.env = 0.0;
      v.releasing = false;
    }
  }

  /// palette: 0=Senoide Pura, 1=Harmônicos Ímpares, 2=Banda Estreita Prismática
  void setParameters(int palette, float brightness, float organicDrift, float attackMs, float releaseMs) noexcept {
    palette_.store(std::clamp(palette, 0, 2), std::memory_order_relaxed);
    brightness_.store(std::clamp(static_cast<float>(sanitizeDouble(brightness, 0.55)), 0.05f, 1.0f), std::memory_order_relaxed);
    organicDrift_.store(std::clamp(static_cast<float>(sanitizeDouble(organicDrift, 0.20)), 0.0f, 1.0f), std::memory_order_relaxed);
    attackSec_.store(std::clamp(static_cast<float>(sanitizeDouble(attackMs, 25.0)) * 0.001f, 0.002f, 2.0f), std::memory_order_relaxed);
    releaseSec_.store(std::clamp(static_cast<float>(sanitizeDouble(releaseMs, 420.0)) * 0.001f, 0.01f, 5.0f), std::memory_order_relaxed);
  }

  void noteOn(uint8_t midiNote, double freqHz, float velocity) noexcept {
    std::size_t slot = 0;
    double lowestEnv = 1e9;
    for (std::size_t i = 0; i < kOpticVoices; ++i) {
      if (!voices_[i].active) { slot = i; break; }
      if (voices_[i].env < lowestEnv) { lowestEnv = voices_[i].env; slot = i; }
    }
    auto& v = voices_[slot];
    v.active = true;
    v.releasing = false;
    v.midiNote = midiNote;
    v.baseHz = std::clamp(sanitizeDouble(freqHz, 261.63), 24.0, 7040.0);
    v.velocity = std::clamp(static_cast<double>(sanitizeDouble(velocity, 0.85)), 0.05, 1.0);
    v.env = 0.0;
    v.phases.fill(0.0);
    v.driftPhase = static_cast<double>(slot) * 0.91;
  }

  void noteOff(uint8_t midiNote) noexcept {
    for (auto& v : voices_) {
      if (v.active && v.midiNote == midiNote) {
        v.releasing = true;
      }
    }
  }

  void render(float* outL, float* outR, int frameCount) noexcept {
    if (!outL || !outR || frameCount <= 0) return;
    const int pal = palette_.load(std::memory_order_relaxed);
    const double bright = static_cast<double>(brightness_.load(std::memory_order_relaxed));
    const double drift = static_cast<double>(organicDrift_.load(std::memory_order_relaxed));
    const double atkStep = 1.0 / std::max(1.0, static_cast<double>(attackSec_.load(std::memory_order_relaxed)) * sr_);
    const double relMult = std::exp(-4.5 / std::max(1.0, static_cast<double>(releaseSec_.load(std::memory_order_relaxed)) * sr_));
    const double nyquist = sr_ * 0.44;
    const std::size_t activePartials = (pal == 0) ? 8 : kOpticPartials;

    for (int i = 0; i < frameCount; ++i) {
      double accL = 0.0;
      double accR = 0.0;
      for (auto& v : voices_) {
        if (!v.active) continue;
        if (v.releasing) {
          v.env *= relMult;
          if (v.env < 1e-4) { v.active = false; continue; }
        } else {
          v.env = std::min(1.0, v.env + atkStep);
        }

        v.driftPhase += kTwoPi * 0.65 / sr_;
        if (v.driftPhase >= kTwoPi) v.driftPhase -= kTwoPi;
        const double driftMod = 1.0 + drift * 0.004 * std::sin(v.driftPhase);

        double voiceL = 0.0;
        double voiceR = 0.0;
        for (std::size_t p = 0; p < activePartials; ++p) {
          const int harmonic = (pal == 1) ? static_cast<int>(2 * p + 1) : static_cast<int>(p + 1);
          const double f = v.baseHz * static_cast<double>(harmonic) * driftMod;
          if (f >= nyquist) break;

          double weight = std::pow(1.0 / static_cast<double>(harmonic), 1.65 - bright * 0.95);
          if (pal == 2) {
            const double center = 4.0 + bright * 14.0;
            const double dist = static_cast<double>(harmonic) - center;
            weight *= std::exp(-(dist * dist) / 14.0) * 2.2;
          }
          v.phases[p] += kTwoPi * f / sr_;
          if (v.phases[p] >= kTwoPi) v.phases[p] -= kTwoPi;
          const double s = std::sin(v.phases[p]) * weight;
          if ((p & 1) == 0) { voiceL += s * 0.62; voiceR += s * 0.38; }
          else { voiceL += s * 0.38; voiceR += s * 0.62; }
        }
        const double gain = v.env * v.velocity * 0.28;
        accL += voiceL * gain;
        accR += voiceR * gain;
      }
      outL[i] = clampPeak(static_cast<float>(accL));
      outR[i] = clampPeak(static_cast<float>(accR));
    }
  }

 private:
  struct Voice {
    bool active{false};
    bool releasing{false};
    uint8_t midiNote{60};
    double baseHz{261.63};
    double velocity{0.85};
    double env{0.0};
    double driftPhase{0.0};
    std::array<double, kOpticPartials> phases{};
  };

  double sr_{48000.0};
  std::array<Voice, kOpticVoices> voices_{};
  std::atomic<int> palette_{0};
  std::atomic<float> brightness_{0.55f};
  std::atomic<float> organicDrift_{0.20f};
  std::atomic<float> attackSec_{0.025f};
  std::atomic<float> releaseSec_{0.42f};
};

// ============================================================================
// 4. Sayr Kinetix Engine — Física Determinística 24-TET + Eventos MPE
// ============================================================================
struct KinetixMidiEvent {
  uint8_t midiNote;
  uint8_t velocity;
  uint16_t pitchBend14;  // 8192 = centro (0c), ±2 semitons por padrão
  uint8_t slideCC74;
  uint8_t mpeChannel;    // 1..14 (Lower Zone)
};

class KinetixEngine {
 public:
  void reset() noexcept {
    x_ = 0.45;
    y_ = -0.25;
    vx_ = 0.82;
    vy_ = 0.61;
    accumSec_ = 0.0;
    cooldownSec_ = 0.0;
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

  /// Avança a simulação por deltaSec (com subpassos fixos dt=1/120s) e gera até 1 evento MPE 24-TET em colisões/cruzamentos.
  bool step(double deltaSec, KinetixMidiEvent& outEvent) noexcept {
    const double dt = 1.0 / 120.0;
    accumSec_ += std::clamp(sanitizeDouble(deltaSec, 0.0), 0.0, 0.1);
    cooldownSec_ = std::max(0.0, cooldownSec_ - deltaSec);
    const int sc = scene_.load(std::memory_order_relaxed);
    const double g = static_cast<double>(gravity_.load(std::memory_order_relaxed));
    const double en = static_cast<double>(energy_.load(std::memory_order_relaxed));
    bool triggered = false;

    while (accumSec_ >= dt) {
      accumSec_ -= dt;
      const double prevX = x_;
      const double prevY = y_;
      if (sc == 0) {
        // Pêndulo harmônico acoplado
        const double ax = -5.2 * g * x_ - 0.14 * vx_ + 0.45 * en * std::sin(y_ * 3.1);
        const double ay = -3.8 * g * y_ - 0.12 * vy_ - 0.35 * en * std::cos(x_ * 2.7);
        vx_ += ax * dt;
        vy_ += ay * dt;
      } else if (sc == 1) {
        // Órbita gravitacional central com poço suave
        const double r2 = std::max(0.08, x_ * x_ + y_ * y_);
        const double invR3 = 1.0 / (r2 * std::sqrt(r2));
        vx_ += (-2.2 * g * x_ * invR3) * dt;
        vy_ += (-2.2 * g * y_ * invR3) * dt;
      } else {
        // Câmara de partículas elásticas
        vy_ -= 1.8 * g * dt;
      }

      x_ += vx_ * dt;
      y_ += vy_ * dt;

      // Colisões elásticas nas paredes [-1, 1] ou cruzamento de meridianos X=0 / Y=0
      bool hit = false;
      if (x_ > 1.0) { x_ = 1.0; vx_ = -std::abs(vx_) * (0.85 + 0.14 * en); hit = true; }
      else if (x_ < -1.0) { x_ = -1.0; vx_ = std::abs(vx_) * (0.85 + 0.14 * en); hit = true; }
      if (y_ > 1.0) { y_ = 1.0; vy_ = -std::abs(vy_) * (0.85 + 0.14 * en); hit = true; }
      else if (y_ < -1.0) { y_ = -1.0; vy_ = std::abs(vy_) * (0.85 + 0.14 * en); hit = true; }
      if (sc != 2 && ((prevX < 0.0 && x_ >= 0.0) || (prevX > 0.0 && x_ <= 0.0) || (prevY < 0.0 && y_ >= 0.0) || (prevY > 0.0 && y_ <= 0.0))) {
        hit = true;
      }

      // Mantém energia cinética mínima viva
      const double speed = std::hypot(vx_, vy_);
      const double targetMin = 0.45 * en;
      if (speed < targetMin && speed > 1e-6) {
        const double boost = targetMin / speed;
        vx_ *= boost;
        vy_ *= boost;
      } else if (speed > 2.8) {
        const double damp = 2.8 / speed;
        vx_ *= damp;
        vy_ *= damp;
      }

      if (hit && cooldownSec_ <= 0.0 && !triggered) {
        cooldownSec_ = std::clamp(0.24 - 0.11 * en, 0.07, 0.28);
        outEvent = quantizeTo24TET(x_, y_, speed);
        triggered = true;
      }
    }
    return triggered;
  }

 private:
  KinetixMidiEvent quantizeTo24TET(double x, double y, double speed) noexcept {
    // 5 escalas 24-TET (em quartos de tom relativos à tônica): Rast, Bayati, Hijaz, Saba, Nahawand
    static constexpr std::array<std::array<int, 7>, 5> kMaqamQ{{
        {0, 4, 7, 10, 14, 18, 21},  // Rast
        {0, 3, 6, 10, 14, 16, 20},  // Bayati
        {0, 2, 8, 10, 14, 16, 20},  // Hijaz
        {0, 3, 6, 8, 12, 16, 20},   // Saba
        {0, 4, 6, 10, 14, 16, 22}   // Nahawand
    }};
    const int mq = maqamIdx_.load(std::memory_order_relaxed);
    const int root = rootPc_.load(std::memory_order_relaxed);
    const double normY = std::clamp(0.5 * (y + 1.0), 0.0, 0.999);
    const int totalDegree = static_cast<int>(normY * 14.0);  // 2 oitavas
    const int oct = totalDegree / 7;
    const int deg = totalDegree % 7;
    const int qOffset = kMaqamQ[static_cast<std::size_t>(mq)][static_cast<std::size_t>(deg)];
    const int semis = qOffset / 2;
    const int quarterRem = qOffset % 2;  // 0 ou +1 (+50c)

    const int midi = std::clamp(48 + root + oct * 12 + semis, 24, 108);
    // Pitch Bend 14-bit para ±2 semitons (±200c): +50c = +2048 acima de 8192
    const uint16_t pb14 = static_cast<uint16_t>(quarterRem == 1 ? 10240 : 8192);
    const uint8_t vel = static_cast<uint8_t>(std::clamp(42.0 + speed * 42.0, 36.0, 127.0));
    const uint8_t cc74 = static_cast<uint8_t>(std::clamp(0.5 * (x + 1.0) * 127.0, 0.0, 127.0));
    const uint8_t ch = nextMpeChannel_;
    nextMpeChannel_ = static_cast<uint8_t>((nextMpeChannel_ % 14) + 1);
    return KinetixMidiEvent{static_cast<uint8_t>(midi), vel, pb14, cc74, ch};
  }

  double x_{0.45};
  double y_{-0.25};
  double vx_{0.82};
  double vy_{0.61};
  double accumSec_{0.0};
  double cooldownSec_{0.0};
  uint8_t nextMpeChannel_{1};
  std::atomic<int> scene_{1};
  std::atomic<float> gravity_{0.55f};
  std::atomic<float> energy_{0.70f};
  std::atomic<int> rootPc_{0};
  std::atomic<int> maqamIdx_{0};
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
