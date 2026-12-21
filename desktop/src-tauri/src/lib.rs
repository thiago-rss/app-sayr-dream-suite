mod sayr_dsp_ffi;

use serde::Serialize;
use std::net::UdpSocket;

#[derive(Serialize)]
pub struct BridgeStatus {
    pub runtime: &'static str,
    pub osc_udp: bool,
    pub native_audio: bool,
    pub mts_esp: bool,
    pub ableton_link_osc: bool,
    pub version: &'static str,
}

#[derive(Serialize)]
pub struct DeviceInventory {
    pub native_audio_enabled: bool,
    pub audio_outputs: Vec<String>,
    pub midi_inputs: Vec<String>,
    pub midi_outputs: Vec<String>,
}

#[tauri::command]
pub fn bridge_status() -> BridgeStatus {
    BridgeStatus {
        runtime: "tauri-v2",
        osc_udp: true,
        native_audio: cfg!(feature = "native-audio"),
        mts_esp: true,
        ableton_link_osc: true,
        version: env!("CARGO_PKG_VERSION"),
    }
}

#[tauri::command]
pub fn list_audio_midi_devices() -> DeviceInventory {
    #[cfg(feature = "native-audio")]
    {
        use cpal::traits::{DeviceTrait, HostTrait};
        let host = cpal::default_host();
        let audio_outputs = host
            .output_devices()
            .map(|devs| devs.filter_map(|d| d.name().ok()).collect())
            .unwrap_or_default();

        let midi_inputs = midir::MidiInput::new("sayr-dream-in")
            .ok()
            .map(|mi| {
                mi.ports()
                    .iter()
                    .filter_map(|p| mi.port_name(p).ok())
                    .collect()
            })
            .unwrap_or_default();

        let midi_outputs = midir::MidiOutput::new("sayr-dream-out")
            .ok()
            .map(|mo| {
                mo.ports()
                    .iter()
                    .filter_map(|p| mo.port_name(p).ok())
                    .collect()
            })
            .unwrap_or_default();

        return DeviceInventory {
            native_audio_enabled: true,
            audio_outputs,
            midi_inputs,
            midi_outputs,
        };
    }

    #[cfg(not(feature = "native-audio"))]
    {
        DeviceInventory {
            native_audio_enabled: false,
            audio_outputs: vec!["WebAudio Default Output".to_string()],
            midi_inputs: vec!["WebMIDI / BLE MIDI Bridge".to_string()],
            midi_outputs: vec!["WebMIDI / OSC UDP Bridge".to_string()],
        }
    }
}

fn is_loopback_target(target: &str) -> bool {
    let trimmed = target.trim().to_ascii_lowercase();
    trimmed.starts_with("127.0.0.1:")
        || trimmed.starts_with("localhost:")
        || trimmed.starts_with("[::1]:")
}

#[tauri::command]
pub fn send_osc_udp(
    target: String,
    address: String,
    args: Vec<serde_json::Value>,
) -> Result<usize, String> {
    if !is_loopback_target(&target) {
        return Err("OSC UDP restrito a enderecos loopback (127.0.0.1, localhost ou [::1])".to_string());
    }
    let payload = serde_json::json!({
        "protocol": "osc/1.0",
        "address": address,
        "args": args
    })
    .to_string();
    let socket = UdpSocket::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    socket
        .send_to(payload.as_bytes(), &target)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn sync_tuning_mts_esp(
    target: String,
    scale_name: String,
    table_hz: Vec<f64>,
) -> Result<usize, String> {
    if !is_loopback_target(&target) {
        return Err("MTS-ESP UDP restrito a enderecos loopback (127.0.0.1, localhost ou [::1])".to_string());
    }
    if table_hz.len() != 128 {
        return Err(format!(
            "Tabela MTS-ESP deve conter exatamente 128 frequências (recebido: {})",
            table_hz.len()
        ));
    }
    let payload = serde_json::json!({
        "protocol": "osc/1.0",
        "address": "/sayr/mts-esp/table",
        "args": [scale_name, 128, table_hz]
    })
    .to_string();
    let socket = UdpSocket::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    socket
        .send_to(payload.as_bytes(), &target)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn dream_dsp_status() -> sayr_dsp_ffi::DreamDspStatus {
    sayr_dsp_ffi::dsp_status()
}

fn shared_vault_root() -> Result<std::path::PathBuf, String> {
    let home = std::env::var("HOME").map_err(|_| "HOME indisponível".to_string())?;
    let path = std::path::PathBuf::from(home)
        .join("Library")
        .join("Group Containers")
        .join("group.labs.sayraudio.studio.shared")
        .join("SayrSharedVault");
    std::fs::create_dir_all(path.join("shared-irs")).map_err(|e| e.to_string())?;
    Ok(path)
}

#[tauri::command]
pub fn read_shared_vault_scala() -> Result<String, String> {
    let file = shared_vault_root()?.join("shared-scala.json");
    if !file.exists() {
        return Ok("[]".to_string());
    }
    std::fs::read_to_string(file).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn write_shared_vault_ir(name: String, wav_bytes: Vec<u8>) -> Result<String, String> {
    if wav_bytes.len() < 44 || wav_bytes.len() > 16 * 1024 * 1024 {
        return Err("IR WAV fora dos limites seguros (44 B a 16 MB)".to_string());
    }
    let safe_stem: String = name
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_' || *c == ' ')
        .take(64)
        .collect::<String>()
        .trim()
        .replace(' ', "_");
    let stem = if safe_stem.is_empty() {
        "sayr_body_ir".to_string()
    } else {
        safe_stem
    };
    let dest = shared_vault_root()?
        .join("shared-irs")
        .join(format!("{}.wav", stem));
    std::fs::write(&dest, &wav_bytes).map_err(|e| e.to_string())?;
    Ok(dest.to_string_lossy().to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            bridge_status,
            dream_dsp_status,
            list_audio_midi_devices,
            send_osc_udp,
            sync_tuning_mts_esp,
            read_shared_vault_scala,
            write_shared_vault_ir
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar Sayr Dream Suite Desktop");
}
