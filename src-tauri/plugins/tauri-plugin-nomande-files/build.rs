const COMMANDS: &[&str] = &["open_pdf"];

fn main() {
    tauri_plugin::Builder::new(COMMANDS)
        .android_path("android")
        .build();
}
