#include "SayrDreamDSPKernel.h"
#include "SayrDreamDSPKernel.hpp"

#include <array>

struct SayrDreamKernelHandle {
    sayr::dream::SayrDreamDSPKernel kernel;
    float bodyWet{0.55f};
    float bodyExcite{1.0f};
};

extern "C" {

SayrDreamKernelHandle* sayr_dream_create(double sampleRate) {
    auto* h = new SayrDreamKernelHandle();
    h->kernel.initialize(sampleRate);
    return h;
}

void sayr_dream_destroy(SayrDreamKernelHandle* handle) {
    delete handle;
}

void sayr_dream_set_tuning_128(SayrDreamKernelHandle* handle, const double* freqs128) {
    if (!handle || !freqs128) return;
    std::array<double, sayr::dream::kMidiNotes> arr{};
    for (std::size_t i = 0; i < sayr::dream::kMidiNotes; ++i) arr[i] = freqs128[i];
    handle->kernel.tuning().loadScalaTable(arr);
}

double sayr_dream_get_freq_for_midi(SayrDreamKernelHandle* handle, uint8_t midiNote) {
    if (!handle) return 440.0;
    return handle->kernel.tuning().frequencyForMidi(midiNote);
}

void sayr_dream_tape_set_params(SayrDreamKernelHandle* handle, float speed, float feedback, float wowDepth, float wear, float crosstalk, float mix, int32_t freeze) {
    if (!handle) return;
    handle->kernel.tape().setParameters(speed, feedback, wowDepth, wear, crosstalk, mix);
    handle->kernel.tape().setFreeze(freeze != 0);
}

void sayr_dream_tape_process(SayrDreamKernelHandle* handle, const float* inL, const float* inR, float* outL, float* outR, int32_t frameCount) {
    if (!handle) return;
    handle->kernel.tape().processBlock(inL, inR, outL, outR, frameCount);
}

void sayr_dream_tape_reset(SayrDreamKernelHandle* handle) {
    if (!handle) return;
    handle->kernel.tape().reset();
}

void sayr_dream_body_set_params(SayrDreamKernelHandle* handle, int32_t geometry, float sizeScale, float damping, float fdnFeedback, float wetMix, float exciteGain, int32_t freeze) {
    if (!handle) return;
    handle->kernel.modal().configureGeometry(geometry, static_cast<double>(sizeScale), static_cast<double>(damping), static_cast<double>(fdnFeedback));
    handle->kernel.modal().setFreeze(freeze != 0);
    handle->bodyWet = wetMix;
    handle->bodyExcite = exciteGain;
}

void sayr_dream_body_process(SayrDreamKernelHandle* handle, const float* inL, const float* inR, float* outL, float* outR, int32_t frameCount) {
    if (!handle) return;
    handle->kernel.modal().processBlock(inL, inR, outL, outR, frameCount, handle->bodyWet, handle->bodyExcite);
}

void sayr_dream_body_reset(SayrDreamKernelHandle* handle) {
    if (!handle) return;
    handle->kernel.modal().reset();
}

void sayr_dream_optic_set_params(SayrDreamKernelHandle* handle, int32_t palette, float brightness, float organicDrift, float attackMs, float releaseMs) {
    if (!handle) return;
    handle->kernel.optic().setParameters(palette, brightness, organicDrift, attackMs, releaseMs);
}

void sayr_dream_optic_note_on(SayrDreamKernelHandle* handle, uint8_t midiNote, float velocity) {
    if (!handle) return;
    const double hz = handle->kernel.tuning().frequencyForMidi(midiNote);
    handle->kernel.optic().noteOn(midiNote, hz, velocity);
}

void sayr_dream_optic_note_off(SayrDreamKernelHandle* handle, uint8_t midiNote) {
    if (!handle) return;
    handle->kernel.optic().noteOff(midiNote);
}

void sayr_dream_optic_render(SayrDreamKernelHandle* handle, float* outL, float* outR, int32_t frameCount) {
    if (!handle) return;
    handle->kernel.optic().render(outL, outR, frameCount);
}

void sayr_dream_optic_panic(SayrDreamKernelHandle* handle) {
    if (!handle) return;
    handle->kernel.optic().panic();
}

void sayr_dream_kinetix_set_params(SayrDreamKernelHandle* handle, int32_t scene, float gravity, float energy, int32_t rootPitchClass, int32_t maqamIndex) {
    if (!handle) return;
    handle->kernel.kinetix().setParameters(scene, gravity, energy, rootPitchClass, maqamIndex);
}

int32_t sayr_dream_kinetix_step(SayrDreamKernelHandle* handle, double deltaSec, SayrDreamKinetixEvent* outEvent) {
    if (!handle || !outEvent) return 0;
    sayr::dream::KinetixMidiEvent ev{};
    if (handle->kernel.kinetix().step(deltaSec, ev)) {
        outEvent->midiNote = ev.midiNote;
        outEvent->velocity = ev.velocity;
        outEvent->pitchBend14 = ev.pitchBend14;
        outEvent->slideCC74 = ev.slideCC74;
        outEvent->mpeChannel = ev.mpeChannel;
        return 1;
    }
    return 0;
}

void sayr_dream_kinetix_reset(SayrDreamKernelHandle* handle) {
    if (!handle) return;
    handle->kernel.kinetix().reset();
}

}  // extern "C"
