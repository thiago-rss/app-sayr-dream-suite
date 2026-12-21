//! Ponte FFI opt-in (`--features sayr-dsp-kernel`) para o kernel C++20 `SayrDreamDSPKernel`.
//! Mantém zero dependências Cargo adicionais quando compilado no modo padrão.

use serde::Serialize;

#[derive(Serialize)]
pub struct DreamDspStatus {
    pub kernel_linked: bool,
    pub abi_version: &'static str,
    pub modal_count: u8,
    pub mts_esp_notes: u8,
}

#[cfg(feature = "sayr-dsp-kernel")]
extern "C" {
    pub fn sayr_dream_init(sample_rate: f64);
    pub fn sayr_dream_set_macros(macro_x: f32, macro_y: f32, bpm: f32);
    pub fn sayr_dream_note_freq(midi_note: u8) -> f64;
}

pub fn dsp_status() -> DreamDspStatus {
    DreamDspStatus {
        kernel_linked: cfg!(feature = "sayr-dsp-kernel"),
        abi_version: "sayr-dream-dsp/v1",
        modal_count: 12,
        mts_esp_notes: 128,
    }
}
