#ifndef SAYR_DREAM_DSP_KERNEL_H
#define SAYR_DREAM_DSP_KERNEL_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct SayrDreamKernelHandle SayrDreamKernelHandle;

typedef struct SayrDreamKinetixEvent {
    uint8_t midiNote;
    uint8_t velocity;
    uint16_t pitchBend14;
    uint8_t slideCC74;
    uint8_t mpeChannel;
} SayrDreamKinetixEvent;

typedef struct SayrDreamKinetixEventV2 {
    uint8_t isNoteOn;       /* 1 = Note-On, 0 = Note-Off */
    uint8_t midiNote;
    uint8_t velocity;
    uint16_t pitchBend14;
    uint8_t slideCC74;
    uint8_t mpeChannel;
    uint8_t particleIndex;
} SayrDreamKinetixEventV2;

typedef struct SayrDreamKinetixModFrame {
    uint8_t cc74;
    uint8_t cc1;
    uint8_t cc11;
    float normX;
    float normY;
    float speed;
    float particleX[4];
    float particleY[4];
} SayrDreamKinetixModFrame;

SayrDreamKernelHandle* sayr_dream_create(double sampleRate);
void sayr_dream_destroy(SayrDreamKernelHandle* handle);

// Shared 128-note Scala/MTS-ESP table
void sayr_dream_set_tuning_128(SayrDreamKernelHandle* handle, const double* freqs128);
double sayr_dream_get_freq_for_midi(SayrDreamKernelHandle* handle, uint8_t midiNote);

// 1. Sayr Tape (aufx/stpe/Sayr) — v1 + v2
void sayr_dream_tape_set_params(SayrDreamKernelHandle* handle, float speed, float feedback, float wowDepth, float wear, float crosstalk, float mix, int32_t freeze);
void sayr_dream_tape_set_extended(SayrDreamKernelHandle* handle, float hpfHz, float hissAmount);
void sayr_dream_tape_set_host_sync(SayrDreamKernelHandle* handle, int32_t enabled, double bpm, int32_t beatsPerCycle);
void sayr_dream_tape_set_iqa_mode(SayrDreamKernelHandle* handle, int32_t iqaPreset, int32_t quantizeVarispeed24TET);
void sayr_dream_tape_process(SayrDreamKernelHandle* handle, const float* inL, const float* inR, float* outL, float* outR, int32_t frameCount);
void sayr_dream_tape_reset(SayrDreamKernelHandle* handle);
float sayr_dream_tape_get_peak(SayrDreamKernelHandle* handle);
float sayr_dream_tape_get_reel_phase(SayrDreamKernelHandle* handle, int32_t reelIndex);

// 2. Sayr Body (aufx/sbdy/Sayr) — v1 + v2
void sayr_dream_body_set_params(SayrDreamKernelHandle* handle, int32_t geometry, float sizeScale, float damping, float fdnFeedback, float wetMix, float exciteGain, int32_t freeze);
void sayr_dream_body_set_pitch_lock(SayrDreamKernelHandle* handle, int32_t enabled, int32_t rootPitchClass, int32_t maqamIndex);
void sayr_dream_body_set_split_gains(SayrDreamKernelHandle* handle, float bodyGain, float fdnGain);
void sayr_dream_body_excite_impulse(SayrDreamKernelHandle* handle, float velocity);
int32_t sayr_dream_body_render_ir(SayrDreamKernelHandle* handle, float* outMono, int32_t taps);
void sayr_dream_body_process(SayrDreamKernelHandle* handle, const float* inL, const float* inR, float* outL, float* outR, int32_t frameCount);
void sayr_dream_body_reset(SayrDreamKernelHandle* handle);
float sayr_dream_body_get_peak(SayrDreamKernelHandle* handle);
void sayr_dream_body_get_mode_energies(SayrDreamKernelHandle* handle, float* out16);

// 3. Sayr Optic (aumu/sopt/Sayr) — v1 + v2 (Per-Voice MPE, ADSR, ZDF SVF, 6 Palettes)
void sayr_dream_optic_set_params(SayrDreamKernelHandle* handle, int32_t palette, float brightness, float organicDrift, float attackMs, float releaseMs);
void sayr_dream_optic_set_adsr(SayrDreamKernelHandle* handle, float attackMs, float decayMs, float sustainLevel, float releaseMs);
void sayr_dream_optic_set_filter(SayrDreamKernelHandle* handle, float cutoffHz, float resonance);
void sayr_dream_optic_note_on(SayrDreamKernelHandle* handle, uint8_t midiNote, float velocity);
void sayr_dream_optic_note_off(SayrDreamKernelHandle* handle, uint8_t midiNote);
void sayr_dream_optic_mpe_note_on(SayrDreamKernelHandle* handle, uint8_t mpeChannel, uint8_t midiNote, float velocity);
void sayr_dream_optic_mpe_note_off(SayrDreamKernelHandle* handle, uint8_t mpeChannel, uint8_t midiNote);
void sayr_dream_optic_mpe_pitch_bend(SayrDreamKernelHandle* handle, uint8_t mpeChannel, double centsOffset);
void sayr_dream_optic_mpe_slide(SayrDreamKernelHandle* handle, uint8_t mpeChannel, float cc74Norm);
void sayr_dream_optic_mpe_pressure(SayrDreamKernelHandle* handle, uint8_t mpeChannel, float pressureNorm);
void sayr_dream_optic_set_sidechain(SayrDreamKernelHandle* handle, float sidechainMix, int32_t rootPitchClass, int32_t maqamIndex);
void sayr_dream_optic_process_sidechain(SayrDreamKernelHandle* handle, const float* inL, const float* inR, float* outL, float* outR, int32_t frameCount);
void sayr_dream_optic_render(SayrDreamKernelHandle* handle, float* outL, float* outR, int32_t frameCount);
void sayr_dream_optic_panic(SayrDreamKernelHandle* handle);
float sayr_dream_optic_get_peak(SayrDreamKernelHandle* handle);
int32_t sayr_dream_optic_get_active_voices(SayrDreamKernelHandle* handle);

// 4. Sayr Kinetix (aumi/sknx/Sayr) — v1 + v2 (Multi-Partícula, Gate Note-Off, Transport/Quantize, CC Mod)
void sayr_dream_kinetix_set_params(SayrDreamKernelHandle* handle, int32_t scene, float gravity, float energy, int32_t rootPitchClass, int32_t maqamIndex);
void sayr_dream_kinetix_set_extended(SayrDreamKernelHandle* handle, int32_t particleCount, float gateLengthSec, float bendRangeSemitones, int32_t useScalaTable);
void sayr_dream_kinetix_set_transport(SayrDreamKernelHandle* handle, int32_t syncToHost, int32_t isPlaying, double bpm, int32_t quantizeDiv);
void sayr_dream_kinetix_set_audio_trigger(SayrDreamKernelHandle* handle, float sensitivity, float thresholdDb);
int32_t sayr_dream_kinetix_feed_audio(SayrDreamKernelHandle* handle, const float* inL, const float* inR, int32_t frameCount, double sampleRate);
int32_t sayr_dream_kinetix_step(SayrDreamKernelHandle* handle, double deltaSec, SayrDreamKinetixEvent* outEvent);
int32_t sayr_dream_kinetix_step_v2(SayrDreamKernelHandle* handle, double deltaSec, SayrDreamKinetixEventV2* outEvents, int32_t maxEvents, SayrDreamKinetixModFrame* outMod);
void sayr_dream_kinetix_reset(SayrDreamKernelHandle* handle);

#ifdef __cplusplus
}
#endif

#endif /* SAYR_DREAM_DSP_KERNEL_H */
