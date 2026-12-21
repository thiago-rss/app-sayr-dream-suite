/**
 * sayr_dream_wasm.cpp — Exportações C ABI (Emscripten WASM / Rust FFI)
 * sobre o kernel C++20 lock-free SayrDreamDSPKernel.hpp.
 */

#include "SayrDreamDSPKernel.hpp"
#include <cstdint>

namespace {
sayr::dream::SayrDreamDSPKernel gKernel;
}

extern "C" {

void sayr_dream_init(double sampleRate) {
  gKernel.initialize(sampleRate);
}

void sayr_dream_set_macros(float macroX, float macroY, float bpm) {
  gKernel.macros().macroX.store(macroX, std::memory_order_relaxed);
  gKernel.macros().macroY.store(macroY, std::memory_order_relaxed);
  gKernel.macros().bpm.store(bpm, std::memory_order_relaxed);
}

void sayr_dream_load_tuning_128(const double* tableHz) {
  if (!tableHz) return;
  std::array<double, sayr::dream::kMidiNotes> arr{};
  for (std::size_t i = 0; i < sayr::dream::kMidiNotes; ++i) arr[i] = tableHz[i];
  gKernel.tuning().loadScalaTable(arr);
}

double sayr_dream_note_freq(uint8_t midiNote) {
  return gKernel.tuning().frequencyForMidi(midiNote);
}

void sayr_dream_process(const float* inL, const float* inR, float* outL, float* outR, int frameCount) {
  gKernel.processBlock(inL, inR, outL, outR, frameCount);
}

}  // extern "C"
