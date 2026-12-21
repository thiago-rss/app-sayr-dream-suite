fn main() {
    println!("cargo:rerun-if-changed=../../native/auv3/SayrDreamDSPKernel.hpp");
    println!("cargo:rerun-if-changed=../../native/auv3/sayr_dream_wasm.cpp");
    tauri_build::build();
}
