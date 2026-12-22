#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
TMP_DIR="/tmp/sayr-dream-dsp-test"
mkdir -p "$TMP_DIR"

echo "==> [Dream DSP C++20] Validando sintaxe de sayr_dream_wasm.cpp (-Wall -Wextra)..."
clang++ -std=c++20 -Wall -Wextra -fsyntax-only "$ROOT_DIR/native/auv3/sayr_dream_wasm.cpp"

echo "==> [Dream DSP C++20 v4.0] Compilando e executando testes determinísticos (Tape v2, Body v2, Optic v2, Kinetix v2 + Fuzz NaN/Inf)..."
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

    // 1. TapeEngine v2: 4 reels Hermite + Host/Iqa' Sync + Feedback HPF + Hiss + -1.0 dBTP ceiling
    sayr_dream_tape_set_params(h, 1.0f, 0.65f, 0.30f, 0.35f, 0.25f, 0.70f, 0);
    sayr_dream_tape_set_extended(h, 110.0f, 0.15f);
    sayr_dream_tape_set_host_sync(h, 1, 116.0, 8);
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
    require(sayr_dream_tape_get_peak(h) > 0.01f, "TapeEngine peak telemetry missing");

    // 2. BodyEngine v2: 4 geometries + Modal Pitch Lock + Split Gains + Impulse + Deterministic 2048-tap IR
    for (int g = 0; g < 4; ++g) {
        sayr_dream_body_reset(h);
        sayr_dream_body_set_params(h, g, 1.0f, 0.30f, 0.55f, 0.80f, 1.0f, 0);
        sayr_dream_body_set_split_gains(h, 0.85f, 0.35f);
        sayr_dream_body_set_pitch_lock(h, (g == 0) ? 1 : 0, 0, 0);
        sayr_dream_body_excite_impulse(h, 0.90f);
        sayr_dream_body_process(h, inL.data(), inR.data(), outL.data(), outR.data(), 4096);
        double energy = 0.0;
        for (int i = 0; i < 4096; ++i) {
            require(std::isfinite(outL[i]) && std::isfinite(outR[i]), "BodyEngine non-finite sample");
            require(std::fabs(outL[i]) <= 0.895f && std::fabs(outR[i]) <= 0.895f, "BodyEngine breached -1.0 dBTP");
            energy += double(outL[i]) * outL[i] + double(outR[i]) * outR[i];
        }
        require(energy > 0.01, "BodyEngine produced silence");
    }
    std::vector<float> irBuf(2048, 0.0f);
    require(sayr_dream_body_render_ir(h, irBuf.data(), 2048) == 2048, "BodyEngine IR render failed");

    // 3. OpticEngine v2: 6 palettes + Scala 128 + Per-Voice MPE + ADSR + ZDF SVF
    double customScala[128];
    for (int m = 0; m < 128; ++m) customScala[m] = 432.0 * std::pow(2.0, (m - 69) / 12.0);
    sayr_dream_set_tuning_128(h, customScala);
    require(std::fabs(sayr_dream_get_freq_for_midi(h, 69) - 432.0) < 0.01, "Scala tuning lookup mismatch");

    for (int pal = 0; pal < 6; ++pal) {
        sayr_dream_optic_panic(h);
        sayr_dream_optic_set_params(h, pal, 0.65f, 0.25f, 10.0f, 220.0f);
        sayr_dream_optic_set_adsr(h, 10.0f, 160.0f, 0.74f, 220.0f);
        sayr_dream_optic_set_filter(h, 6800.0f, 0.30f);
        sayr_dream_optic_mpe_note_on(h, 2, 60, 0.90f);
        sayr_dream_optic_mpe_pitch_bend(h, 2, 50.0);
        sayr_dream_optic_mpe_slide(h, 2, 0.72f);
        sayr_dream_optic_mpe_pressure(h, 2, 0.55f);
        sayr_dream_optic_render(h, outL.data(), outR.data(), 4096);
        double energy = 0.0;
        for (int i = 0; i < 4096; ++i) {
            require(std::isfinite(outL[i]) && std::isfinite(outR[i]), "OpticEngine non-finite sample");
            require(std::fabs(outL[i]) <= 0.895f && std::fabs(outR[i]) <= 0.895f, "OpticEngine breached -1.0 dBTP");
            energy += double(outL[i]) * outL[i];
        }
        require(energy > 0.02, "OpticEngine produced silence");
        sayr_dream_optic_mpe_note_off(h, 2, 60);
    }

    // 4. KinetixEngine v2: Multi-particle (3) + Gate Note-Off + Quantize + Continuous CC74/CC1/CC11
    sayr_dream_kinetix_reset(h);
    sayr_dream_kinetix_set_params(h, 1, 0.65f, 0.90f, 0, 0);
    sayr_dream_kinetix_set_extended(h, 3, 0.14f, 48.0f, 0);
    sayr_dream_kinetix_set_transport(h, 1, 1, 120.0, 2);
    int noteOns = 0, noteOffs = 0;
    SayrDreamKinetixEventV2 evs[16]{};
    SayrDreamKinetixModFrame mod{};
    for (int s = 0; s < 300; ++s) {
        int32_t n = sayr_dream_kinetix_step_v2(h, 1.0 / 60.0, evs, 16, &mod);
        for (int i = 0; i < n; ++i) {
            require(evs[i].midiNote >= 24 && evs[i].midiNote <= 108, "Kinetix MIDI note out of range");
            require(evs[i].mpeChannel >= 1 && evs[i].mpeChannel <= 14, "Kinetix MPE channel out of Lower Zone 1..14");
            if (evs[i].isNoteOn) noteOns++;
            else noteOffs++;
        }
    }
    require(noteOns >= 3 && noteOffs >= 1, "KinetixEngine v2 expected >= 3 Note-On and >= 1 Gate Note-Off events");
    require(mod.cc74 <= 127 && mod.cc1 <= 127 && mod.cc11 <= 127, "KinetixEngine v2 CC mod values out of range");

    // 5. NaN/Inf Security Fuzzing
    const float nanF = std::numeric_limits<float>::quiet_NaN();
    const float infF = std::numeric_limits<float>::infinity();
    sayr_dream_tape_set_params(h, nanF, infF, nanF, infF, nanF, infF, 0);
    sayr_dream_tape_set_extended(h, nanF, infF);
    sayr_dream_body_set_params(h, 99, nanF, infF, nanF, infF, nanF, 0);
    sayr_dream_body_set_split_gains(h, nanF, infF);
    sayr_dream_optic_set_params(h, 99, nanF, infF, nanF, infF);
    sayr_dream_optic_set_adsr(h, nanF, infF, nanF, infF);
    sayr_dream_optic_set_filter(h, nanF, infF);
    sayr_dream_tape_process(h, inL.data(), inR.data(), outL.data(), outR.data(), 512);
    sayr_dream_body_process(h, inL.data(), inR.data(), outL.data(), outR.data(), 512);
    sayr_dream_optic_render(h, outL.data(), outR.data(), 512);
    for (int i = 0; i < 512; ++i) {
        require(std::isfinite(outL[i]) && std::isfinite(outR[i]), "Non-finite output after NaN/Inf fuzz");
    }

    sayr_dream_destroy(h);
    std::printf("PASS [Dream DSP C++20 v4.0]: Tape v2 + Body v2 (PitchLock/IR) + Optic v2 (6 Palettes/MPE/SVF) + Kinetix v2 (%d On/%d Off + CC Mod) + NaN/Inf fuzz verified.\n", noteOns, noteOffs);
    return 0;
}
EOF

clang++ -O2 -std=c++20 -Wall -Wextra \
  -I"$ROOT_DIR/native/auv3" \
  "$ROOT_DIR/native/auv3/SayrDreamDSPKernel.cpp" \
  "$TMP_DIR/dream_dsp_tests.cpp" \
  -o "$TMP_DIR/dream_dsp_tests"

"$TMP_DIR/dream_dsp_tests"
