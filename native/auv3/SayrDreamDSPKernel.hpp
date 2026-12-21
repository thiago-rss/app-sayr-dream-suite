#pragma once
/**
 * SayrDreamDSPKernel.hpp — C++20 Lock-Free DSP Kernel para AUv3 (macOS/iOS)
 * Paridade arquitetural com SayrDSPKernel (sayr-studio-macos, aumu/sdrm/Sayr).
 *
 * Recursos:
 *  - Tabela microtonal 128 notas compatível com MTS-ESP e Scala (.scl / .kbm)
 *  - Banco modal 12-modos lock-free (Sayr Body)
 *  - Vozes aditivas/Karplus microtonais (Sayr Kinetix / Optic)
 *  - Zero alocações dinâmicas no thread de áudio (render real-time safe)
 */

#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <cstdint>

namespace sayr::dream {

constexpr std::size_t kMidiNotes = 128;
constexpr std::size_t kModalCount = 12;
constexpr double kTwoPi = 6.28318530717958647692;

struct DreamMacroState {
  std::atomic<float> macroX{0.5f};
  std::atomic<float> macroY{0.5f};
  std::atomic<float> binauralAzimuthDeg{0.0f};
  std::atomic<float> binauralElevationDeg{12.0f};
  std::atomic<float> bpm{112.0f};
  std::atomic<bool> freeze{false};
};

class MicrotonalTuningTable {
 public:
  MicrotonalTuningTable() { reset12TET(440.0); }

  void reset12TET(double refHz = 440.0) noexcept {
    for (std::size_t m = 0; m < kMidiNotes; ++m) {
      const double freq = refHz * std::pow(2.0, (static_cast<double>(m) - 69.0) / 12.0);
      tableHz_[m].store(freq, std::memory_order_relaxed);
    }
  }

  void loadScalaTable(const std::array<double, kMidiNotes>& freqs) noexcept {
    for (std::size_t m = 0; m < kMidiNotes; ++m) {
      const double clamped = std::clamp(freqs[m], 16.0, 20000.0);
      tableHz_[m].store(clamped, std::memory_order_relaxed);
    }
  }

  [[nodiscard]] double frequencyForMidi(uint8_t midiNote) const noexcept {
    return tableHz_[midiNote & 0x7F].load(std::memory_order_relaxed);
  }

 private:
  std::array<std::atomic<double>, kMidiNotes> tableHz_{};
};

class ModalResonatorBank {
 public:
  void prepare(double sampleRate) noexcept {
    sr_ = std::max(8000.0, sampleRate);
    reset();
  }

  void reset() noexcept {
    y1_.fill(0.0);
    y2_.fill(0.0);
  }

  void setModalFrequencies(const std::array<double, kModalCount>& freqs, double qScale, double damping) noexcept {
    const double baseR = std::clamp(0.9992 - damping * 0.0085, 0.96, 0.9997);
    for (std::size_t i = 0; i < kModalCount; ++i) {
      const double f = std::clamp(freqs[i], 30.0, sr_ * 0.42);
      const double omega = kTwoPi * f / sr_;
      const double r = std::pow(baseR, 1.0 / std::max(0.25, qScale));
      a1_[i] = -2.0 * r * std::cos(omega);
      a2_[i] = r * r;
      gain_[i] = (1.0 - r) * (1.0 / (1.0 + static_cast<double>(i) * 0.18));
    }
  }

  [[nodiscard]] double processSample(double input) noexcept {
    double acc = 0.0;
    for (std::size_t i = 0; i < kModalCount; ++i) {
      const double y = input * gain_[i] - a1_[i] * y1_[i] - a2_[i] * y2_[i];
      y2_[i] = y1_[i];
      y1_[i] = std::isfinite(y) ? y : 0.0;
      acc += y1_[i];
    }
    return std::tanh(acc * 0.65);
  }

 private:
  double sr_{48000.0};
  std::array<double, kModalCount> a1_{};
  std::array<double, kModalCount> a2_{};
  std::array<double, kModalCount> gain_{};
  std::array<double, kModalCount> y1_{};
  std::array<double, kModalCount> y2_{};
};

class SayrDreamDSPKernel {
 public:
  void initialize(double sampleRate) noexcept {
    sr_ = std::max(8000.0, sampleRate);
    modal_.prepare(sr_);
    std::array<double, kModalCount> defaultFreqs{
        146.83, 220.0, 293.66, 369.99, 440.0, 554.37,
        659.25, 783.99, 880.0, 1108.73, 1318.51, 1760.0};
    modal_.setModalFrequencies(defaultFreqs, 1.0, 0.35);
  }

  void processBlock(const float* inL, const float* inR, float* outL, float* outR, int frameCount) noexcept {
    const float mx = macros_.macroX.load(std::memory_order_relaxed);
    const float my = macros_.macroY.load(std::memory_order_relaxed);
    const float wet = std::clamp(0.25f + my * 0.65f, 0.0f, 1.0f);
    const float dry = 1.0f - wet;

    for (int i = 0; i < frameCount; ++i) {
      const double xL = inL ? static_cast<double>(inL[i]) : 0.0;
      const double xR = inR ? static_cast<double>(inR[i]) : xL;
      const double mono = 0.5 * (xL + xR);
      const double res = modal_.processSample(mono * (0.6 + static_cast<double>(mx) * 0.8));
      outL[i] = static_cast<float>(xL * dry + res * wet);
      outR[i] = static_cast<float>(xR * dry + res * wet);
    }
  }

  MicrotonalTuningTable& tuning() noexcept { return tuning_; }
  DreamMacroState& macros() noexcept { return macros_; }
  ModalResonatorBank& modal() noexcept { return modal_; }

 private:
  double sr_{48000.0};
  MicrotonalTuningTable tuning_{};
  DreamMacroState macros_{};
  ModalResonatorBank modal_{};
};

}  // namespace sayr::dream
