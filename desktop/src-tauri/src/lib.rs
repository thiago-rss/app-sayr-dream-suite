use serde::Serialize;
use std::net::UdpSocket;

#[derive(Serialize)]
pub struct BridgeStatus {
    pub runtime: &'static str,
    pub osc_udp: bool,
    pub native_audio: bool,
    pub version: &'static str,
}

#[tauri::command]
pub fn bridge_status() -> BridgeStatus {
    BridgeStatus {
        runtime: "tauri-v2",
        osc_udp: true,
        native_audio: cfg!(feature = "native-audio"),
        version: env!("CARGO_PKG_VERSION"),
    }
}

#[tauri::command]
pub fn send_osc_udp(target: String, address: String, args: Vec<serde_json::Value>) -> Result<usize, String> {
    let payload = serde_json::json!({
        "protocol": "osc/1.0",
        "address": address,
        "args": args
    })
    .to_string();
    let socket = UdpSocket::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    socket.send_to(payload.as_bytes(), &target).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![bridge_status, send_osc_udp])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar Sayr Dream Suite Desktop");
}
