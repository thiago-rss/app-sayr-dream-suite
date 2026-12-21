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

SayrDreamKernelHandle* sayr_dream_create(double sampleRate);
void sayr_dream_destroy(SayrDreamKernelHandle* handle);

// Shared 128-note Scala/MTS-ESP table
void sayr_dream_set_tuning_128(SayrDreamKernelHandle* handle, const double* freqs128);
double sayr_dream_get_freq_for_midi(SayrDreamKernelHandle* handle, uint8_t midiNote);

// 1. Sayr Tape (aufx/stpe/Sayr)
void sayr_dream_tape_set_params(SayrDreamKernelHandle* handle, float speed, float feedback, float wowDepth, float wear, float crosstalk, float mix, int32_t freeze);
void sayr_dream_tape_process(SayrDreamKernelHandle* handle, const float* inL, const float* inR, float* outL, float* outR, int32_t frameCount);
void sayr_dream_tape_reset(SayrDreamKernelHandle* handle);

// 2. Sayr Body (aufx/sbdy/Sayr)
void sayr_dream_body_set_params(SayrDreamKernelHandle* handle, int32_t geometry, float sizeScale, float damping, float fdnFeedback, float wetMix, float exciteGain, int32_t freeze);
void sayr_dream_body_process(SayrDreamKernelHandle* handle, const float* inL, const float* inR, float* outL, float* outR, int32_t frameCount);
void sayr_dream_body_reset(SayrDreamKernelHandle* handle);

// 3. Sayr Optic (aumu/sopt/Sayr)
void sayr_dream_optic_set_params(SayrDreamKernelHandle* handle, int32_t palette, float brightness, float organicDrift, float attackMs, float releaseMs);
void sayr_dream_optic_note_on(SayrDreamKernelHandle* handle, uint8_t midiNote, float velocity);
void sayr_dream_optic_note_off(SayrDreamKernelHandle* handle, uint8_t midiNote);
void sayr_dream_optic_render(SayrDreamKernelHandle* handle, float* outL, float* outR, int32_t frameCount);
void sayr_dream_optic_panic(SayrDreamKernelHandle* handle);

// 4. Sayr Kinetix (aumi/sknx/Sayr)
void sayr_dream_kinetix_set_params(SayrDreamKernelHandle* handle, int32_t scene, float gravity, float energy, int32_t rootPitchClass, int32_t maqamIndex);
int32_t sayr_dream_kinetix_step(SayrDreamKernelHandle* handle, double deltaSec, SayrDreamKinetixEvent* outEvent);
void sayr_dream_kinetix_reset(SayrDreamKernelHandle* handle);

#ifdef __cplusplus
}
#endif

#endif /* SAYR_DREAM_DSP_KERNEL_H */
