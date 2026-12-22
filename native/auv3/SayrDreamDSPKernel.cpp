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

// 1. Sayr Tape
void sayr_dream_tape_set_params(SayrDreamKernelHandle* handle, float speed, float feedback, float wowDepth, float wear, float crosstalk, float mix, int32_t freeze) {
    if (!handle) return;
    handle->kernel.tape().setParameters(speed, feedback, wowDepth, wear, crosstalk, mix);
    handle->kernel.tape().setFreeze(freeze != 0);
}

void sayr_dream_tape_set_extended(SayrDreamKernelHandle* handle, float hpfHz, float hissAmount) {
    if (!handle) return;
    handle->kernel.tape().setExtendedParameters(hpfHz, hissAmount);
}

void sayr_dream_tape_set_host_sync(SayrDreamKernelHandle* handle, int32_t enabled, double bpm, int32_t beatsPerCycle) {
    if (!handle) return;
    handle->kernel.tape().setHostSync(enabled != 0, bpm, beatsPerCycle);
}

void sayr_dream_tape_set_iqa_mode(SayrDreamKernelHandle* handle, int32_t iqaPreset, int32_t quantizeVarispeed24TET) {
    if (!handle) return;
    handle->kernel.tape().setIqaPolymetricMode(iqaPreset, quantizeVarispeed24TET != 0);
}

void sayr_dream_tape_process(SayrDreamKernelHandle* handle, const float* inL, const float* inR, float* outL, float* outR, int32_t frameCount) {
    if (!handle) return;
    handle->kernel.tape().processBlock(inL, inR, outL, outR, frameCount);
}

void sayr_dream_tape_reset(SayrDreamKernelHandle* handle) {
    if (!handle) return;
    handle->kernel.tape().reset();
}

float sayr_dream_tape_get_peak(SayrDreamKernelHandle* handle) {
    if (!handle) return 0.0f;
    return handle->kernel.tape().getPeakLevel();
}

float sayr_dream_tape_get_reel_phase(SayrDreamKernelHandle* handle, int32_t reelIndex) {
    if (!handle) return 0.0f;
    return handle->kernel.tape().getReelPhase(reelIndex);
}

// 2. Sayr Body
void sayr_dream_body_set_params(SayrDreamKernelHandle* handle, int32_t geometry, float sizeScale, float damping, float fdnFeedback, float wetMix, float exciteGain, int32_t freeze) {
    if (!handle) return;
    handle->kernel.modal().configureGeometry(geometry, static_cast<double>(sizeScale), static_cast<double>(damping), static_cast<double>(fdnFeedback));
    handle->kernel.modal().setFreeze(freeze != 0);
    handle->bodyWet = wetMix;
    handle->bodyExcite = exciteGain;
}

void sayr_dream_body_set_pitch_lock(SayrDreamKernelHandle* handle, int32_t enabled, int32_t rootPitchClass, int32_t maqamIndex) {
    if (!handle) return;
    handle->kernel.modal().setModalPitchLock(enabled != 0, rootPitchClass, maqamIndex, &handle->kernel.tuning());
}

void sayr_dream_body_set_split_gains(SayrDreamKernelHandle* handle, float bodyGain, float fdnGain) {
    if (!handle) return;
    handle->kernel.modal().setBodyFdnSplit(bodyGain, fdnGain);
}

void sayr_dream_body_excite_impulse(SayrDreamKernelHandle* handle, float velocity) {
    if (!handle) return;
    handle->kernel.modal().exciteImpulse(velocity);
}

int32_t sayr_dream_body_render_ir(SayrDreamKernelHandle* handle, float* outMono, int32_t taps) {
    if (!handle) return 0;
    return handle->kernel.modal().renderImpulseResponse(outMono, taps);
}

void sayr_dream_body_process(SayrDreamKernelHandle* handle, const float* inL, const float* inR, float* outL, float* outR, int32_t frameCount) {
    if (!handle) return;
    handle->kernel.modal().processBlock(inL, inR, outL, outR, frameCount, handle->bodyWet, handle->bodyExcite);
}

void sayr_dream_body_reset(SayrDreamKernelHandle* handle) {
    if (!handle) return;
    handle->kernel.modal().reset();
}

float sayr_dream_body_get_peak(SayrDreamKernelHandle* handle) {
    if (!handle) return 0.0f;
    return handle->kernel.modal().getPeakLevel();
}

void sayr_dream_body_get_mode_energies(SayrDreamKernelHandle* handle, float* out16) {
    if (!handle) return;
    handle->kernel.modal().copyModeEnergies(out16);
}

// 3. Sayr Optic
void sayr_dream_optic_set_params(SayrDreamKernelHandle* handle, int32_t palette, float brightness, float organicDrift, float attackMs, float releaseMs) {
    if (!handle) return;
    handle->kernel.optic().setParameters(palette, brightness, organicDrift, attackMs, releaseMs);
}

void sayr_dream_optic_set_adsr(SayrDreamKernelHandle* handle, float attackMs, float decayMs, float sustainLevel, float releaseMs) {
    if (!handle) return;
    handle->kernel.optic().setAdsr(attackMs, decayMs, sustainLevel, releaseMs);
}

void sayr_dream_optic_set_filter(SayrDreamKernelHandle* handle, float cutoffHz, float resonance) {
    if (!handle) return;
    handle->kernel.optic().setFilter(cutoffHz, resonance);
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

void sayr_dream_optic_mpe_note_on(SayrDreamKernelHandle* handle, uint8_t mpeChannel, uint8_t midiNote, float velocity) {
    if (!handle) return;
    const double hz = handle->kernel.tuning().frequencyForMidi(midiNote);
    handle->kernel.optic().mpeNoteOn(mpeChannel, midiNote, hz, velocity);
}

void sayr_dream_optic_mpe_note_off(SayrDreamKernelHandle* handle, uint8_t mpeChannel, uint8_t midiNote) {
    if (!handle) return;
    handle->kernel.optic().mpeNoteOff(mpeChannel, midiNote);
}

void sayr_dream_optic_mpe_pitch_bend(SayrDreamKernelHandle* handle, uint8_t mpeChannel, double centsOffset) {
    if (!handle) return;
    handle->kernel.optic().mpeSetPitchBend(mpeChannel, centsOffset);
}

void sayr_dream_optic_mpe_slide(SayrDreamKernelHandle* handle, uint8_t mpeChannel, float cc74Norm) {
    if (!handle) return;
    handle->kernel.optic().mpeSetSlide(mpeChannel, cc74Norm);
}

void sayr_dream_optic_mpe_pressure(SayrDreamKernelHandle* handle, uint8_t mpeChannel, float pressureNorm) {
    if (!handle) return;
    handle->kernel.optic().mpeSetPressure(mpeChannel, pressureNorm);
}

void sayr_dream_optic_set_sidechain(SayrDreamKernelHandle* handle, float sidechainMix, int32_t rootPitchClass, int32_t maqamIndex) {
    if (!handle) return;
    handle->kernel.optic().setSidechainSpectral(sidechainMix, rootPitchClass, maqamIndex);
}

void sayr_dream_optic_process_sidechain(SayrDreamKernelHandle* handle, const float* inL, const float* inR, float* outL, float* outR, int32_t frameCount) {
    if (!handle) return;
    handle->kernel.optic().processSidechain(inL, inR, outL, outR, frameCount, &handle->kernel.tuning());
}

void sayr_dream_optic_render(SayrDreamKernelHandle* handle, float* outL, float* outR, int32_t frameCount) {
    if (!handle) return;
    handle->kernel.optic().render(outL, outR, frameCount);
}

void sayr_dream_optic_panic(SayrDreamKernelHandle* handle) {
    if (!handle) return;
    handle->kernel.optic().panic();
}

float sayr_dream_optic_get_peak(SayrDreamKernelHandle* handle) {
    if (!handle) return 0.0f;
    return handle->kernel.optic().getPeakLevel();
}

int32_t sayr_dream_optic_get_active_voices(SayrDreamKernelHandle* handle) {
    if (!handle) return 0;
    return handle->kernel.optic().getActiveVoiceCount();
}

// 4. Sayr Kinetix
void sayr_dream_kinetix_set_params(SayrDreamKernelHandle* handle, int32_t scene, float gravity, float energy, int32_t rootPitchClass, int32_t maqamIndex) {
    if (!handle) return;
    handle->kernel.kinetix().setParameters(scene, gravity, energy, rootPitchClass, maqamIndex);
}

void sayr_dream_kinetix_set_extended(SayrDreamKernelHandle* handle, int32_t particleCount, float gateLengthSec, float bendRangeSemitones, int32_t useScalaTable) {
    if (!handle) return;
    handle->kernel.kinetix().setExtendedConfig(particleCount, gateLengthSec, bendRangeSemitones, useScalaTable != 0);
}

void sayr_dream_kinetix_set_transport(SayrDreamKernelHandle* handle, int32_t syncToHost, int32_t isPlaying, double bpm, int32_t quantizeDiv) {
    if (!handle) return;
    handle->kernel.kinetix().setTransport(syncToHost != 0, isPlaying != 0, bpm, quantizeDiv);
}

void sayr_dream_kinetix_set_audio_trigger(SayrDreamKernelHandle* handle, float sensitivity, float thresholdDb) {
    if (!handle) return;
    handle->kernel.kinetix().setAudioTriggerConfig(sensitivity, thresholdDb);
}

int32_t sayr_dream_kinetix_feed_audio(SayrDreamKernelHandle* handle, const float* inL, const float* inR, int32_t frameCount, double sampleRate) {
    if (!handle) return 0;
    return handle->kernel.kinetix().feedAudioBlock(inL, inR, frameCount, sampleRate);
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

int32_t sayr_dream_kinetix_step_v2(SayrDreamKernelHandle* handle, double deltaSec, SayrDreamKinetixEventV2* outEvents, int32_t maxEvents, SayrDreamKinetixModFrame* outMod) {
    if (!handle || !outEvents || maxEvents <= 0) return 0;
    std::array<sayr::dream::KinetixMidiEventV2, 16> tmp{};
    const int cap = std::min<int>(maxEvents, 16);
    sayr::dream::KinetixModulationFrame mod{};
    const int count = handle->kernel.kinetix().stepV2(deltaSec, &handle->kernel.tuning(), tmp.data(), cap, &mod);
    for (int i = 0; i < count; ++i) {
        outEvents[i].isNoteOn = tmp[i].isNoteOn;
        outEvents[i].midiNote = tmp[i].midiNote;
        outEvents[i].velocity = tmp[i].velocity;
        outEvents[i].pitchBend14 = tmp[i].pitchBend14;
        outEvents[i].slideCC74 = tmp[i].slideCC74;
        outEvents[i].mpeChannel = tmp[i].mpeChannel;
        outEvents[i].particleIndex = tmp[i].particleIndex;
    }
    if (outMod) {
        outMod->cc74 = mod.cc74;
        outMod->cc1 = mod.cc1;
        outMod->cc11 = mod.cc11;
        outMod->normX = mod.normX;
        outMod->normY = mod.normY;
        outMod->speed = mod.speed;
        for (int i = 0; i < 4; ++i) {
            outMod->particleX[i] = mod.particleX[i];
            outMod->particleY[i] = mod.particleY[i];
        }
    }
    return count;
}

void sayr_dream_kinetix_reset(SayrDreamKernelHandle* handle) {
    if (!handle) return;
    handle->kernel.kinetix().reset();
}

}  // extern "C"
