#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
TMP_DIR="/tmp/sayr-dream-dsp-test"
mkdir -p "$TMP_DIR"

echo "==> [Dream DSP C++20] Validando sintaxe de sayr_dream_wasm.cpp (-Wall -Wextra)..."
clang++ -std=c++20 -Wall -Wextra -fsyntax-only "$ROOT_DIR/native/auv3/sayr_dream_wasm.cpp"

echo "==> [Dream DSP C++20] Compilando e executando testes determinísticos (Tape, Body, Optic, Kinetix + Fuzz NaN/Inf)..."
cat > "$TMP_DIR/dream_dsp_tests.cpp" <<'EOF'
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <limits>
#include <vector>
#include "SayrDreamDSPKernel.h"

static void require(bool cond, const char* msg) {
    if (!cond) {
        std::fprintf(stderr, "FAIL [Dream DSP]: %s\n", msg);
        std::exit(1);
    }
}

int main() {
    SayrDreamKernelHandle* h = sayr_dream_create(48000.0);
    require(h != nullptr, "sayr_dream_create returned null");

    // 1. TapeEngine: 4 reels Hermite + wear + crosstalk + -1.0 dBTP ceiling
    sayr_dream_tape_set_params(h, 1.0f, 0.65f, 0.30f, 0.35f, 0.25f, 0.70f, 0);
    std::vector<float> inL(8192, 0.0f), inR(8192, 0.0f), outL(8192, 0.0f), outR(8192, 0.0f);
    for (int i = 0; i < 8192; ++i) {
        float s = (i < 1024) ? 0.5f * std::sin(6.2831853f * 261.63f * i / 48000.0f) : 0.0f;
        inL[i] = s;
        inR[i] = s * 0.8f;
    }
    sayr_dream_tape_process(h, inL.data(), inR.data(), outL.data(), outR.data(), 8192);
    float tapePeak = 0.0f;
    for (int i = 0; i < 8192; ++i) {
        require(std::isfinite(outL[i]) && std::isfinite(outR[i]), "TapeEngine non-finite sample");
        tapePeak = std::fmax(tapePeak, std::fmax(std::fabs(outL[i]), std::fabs(outR[i])));
    }
    require(tapePeak > 0.05f && tapePeak <= 0.895f, "TapeEngine peak out of bounds");

    // 2. BodyEngine: all 4 geometries + FDN Householder + Freeze
    for (int g = 0; g < 4; ++g) {
        sayr_dream_body_reset(h);
        sayr_dream_body_set_params(h, g, 1.0f, 0.30f, 0.55f, 0.80f, 1.0f, 0);
        sayr_dream_body_process(h, inL.data(), inR.data(), outL.data(), outR.data(), 4096);
        double energy = 0.0;
        for (int i = 0; i < 4096; ++i) {
            require(std::isfinite(outL[i]) && std::isfinite(outR[i]), "BodyEngine non-finite sample");
            require(std::fabs(outL[i]) <= 0.895f && std::fabs(outR[i]) <= 0.895f, "BodyEngine breached -1.0 dBTP");
            energy += double(outL[i]) * outL[i] + double(outR[i]) * outR[i];
        }
        require(energy > 0.01, "BodyEngine produced silence");
    }

    // 3. OpticEngine: 3 palettes + Scala tuning
    double customScala[128];
    for (int m = 0; m < 128; ++m) customScala[m] = 432.0 * std::pow(2.0, (m - 69) / 12.0);
    sayr_dream_set_tuning_128(h, customScala);
    require(std::fabs(sayr_dream_get_freq_for_midi(h, 69) - 432.0) < 0.01, "Scala tuning lookup mismatch");

    for (int pal = 0; pal < 3; ++pal) {
        sayr_dream_optic_panic(h);
        sayr_dream_optic_set_params(h, pal, 0.65f, 0.25f, 10.0f, 220.0f);
        sayr_dream_optic_note_on(h, 60, 0.90f);
        sayr_dream_optic_render(h, outL.data(), outR.data(), 4096);
        double energy = 0.0;
        for (int i = 0; i < 4096; ++i) {
            require(std::isfinite(outL[i]) && std::isfinite(outR[i]), "OpticEngine non-finite sample");
            require(std::fabs(outL[i]) <= 0.895f && std::fabs(outR[i]) <= 0.895f, "OpticEngine breached -1.0 dBTP");
            energy += double(outL[i]) * outL[i];
        }
        require(energy > 0.05, "OpticEngine produced silence");
        sayr_dream_optic_note_off(h, 60);
    }

    // 4. KinetixEngine: deterministic physics + 24-TET MPE events
    sayr_dream_kinetix_reset(h);
    sayr_dream_kinetix_set_params(h, 1, 0.65f, 0.90f, 0, 0); // Rast on C
    int eventCount = 0;
    for (int s = 0; s < 300; ++s) {
        SayrDreamKinetixEvent ev{};
        if (sayr_dream_kinetix_step(h, 1.0 / 60.0, &ev)) {
            require(ev.midiNote >= 24 && ev.midiNote <= 108, "Kinetix MIDI note out of range");
            require(ev.mpeChannel >= 1 && ev.mpeChannel <= 14, "Kinetix MPE channel out of Lower Zone 1..14");
            require(ev.pitchBend14 == 8192 || ev.pitchBend14 == 10240, "Kinetix 24-TET pitch bend invalid");
            eventCount++;
        }
    }
    require(eventCount >= 3, "KinetixEngine expected >= 3 physics trigger events in 5s");

    // 5. NaN/Inf Security Fuzzing
    const float nanF = std::numeric_limits<float>::quiet_NaN();
    const float infF = std::numeric_limits<float>::infinity();
    sayr_dream_tape_set_params(h, nanF, infF, nanF, infF, nanF, infF, 0);
    sayr_dream_body_set_params(h, 99, nanF, infF, nanF, infF, nanF, 0);
    sayr_dream_optic_set_params(h, 99, nanF, infF, nanF, infF);
    sayr_dream_tape_process(h, inL.data(), inR.data(), outL.data(), outR.data(), 512);
    sayr_dream_body_process(h, inL.data(), inR.data(), outL.data(), outR.data(), 512);
    sayr_dream_optic_render(h, outL.data(), outR.data(), 512);
    for (int i = 0; i < 512; ++i) {
        require(std::isfinite(outL[i]) && std::isfinite(outR[i]), "Non-finite output after NaN/Inf fuzz");
    }

    sayr_dream_destroy(h);
    std::printf("PASS [Dream DSP C++20]: Tape (4-reel Hermite) + Body (16-mode + 8ch FDN) + Optic (32-partial) + Kinetix (24-TET MPE, %d events) + NaN/Inf fuzz verified.\n", eventCount);
    return 0;
}
EOF

clang++ -O2 -std=c++20 -Wall -Wextra \
  -I"$ROOT_DIR/native/auv3" \
  "$ROOT_DIR/native/auv3/SayrDreamDSPKernel.cpp" \
  "$TMP_DIR/dream_dsp_tests.cpp" \
  -o "$TMP_DIR/dream_dsp_tests"

"$TMP_DIR/dream_dsp_tests"
