// Plugin local para abrir PDFs do armazenamento privado no Android via
// FileProvider + ACTION_VIEW. O Rust valida o caminho relativo antes de
// repassar ao Kotlin; o WebView nunca recebe nem envia caminhos absolutos.

use tauri::plugin::TauriPlugin;
use tauri::Runtime;

#[cfg(target_os = "android")]
const PLUGIN_IDENTIFIER: &str = "com.nomande.files";

#[cfg(target_os = "android")]
struct Files<R: Runtime> {
    handle: tauri::plugin::PluginHandle<R>,
}

fn validate_relative_path(relative_path: &str) -> Result<(), String> {
    // users/<uid>/chats/<chatId>/attachments/att_<id>.pdf
    let parts: Vec<&str> = relative_path.split('/').collect();
    if parts.len() != 6
        || parts[0] != "users"
        || parts[2] != "chats"
        || parts[4] != "attachments"
    {
        return Err("Caminho de anexo inválido.".into());
    }
    let safe_segment = |value: &str| {
        !value.is_empty()
            && value
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    };
    if !safe_segment(parts[1]) || !safe_segment(parts[3]) {
        return Err("Caminho de anexo inválido.".into());
    }
    let file = parts[5];
    if !file.is_ascii()
        || file.len() <= 8
        || !file.starts_with("att_")
        || !file[file.len() - 4..].eq_ignore_ascii_case(".pdf")
        || !file[4..file.len() - 4]
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return Err("Arquivo de anexo inválido.".into());
    }
    Ok(())
}

#[tauri::command]
fn open_pdf<R: Runtime>(
    app: tauri::AppHandle<R>,
    relative_path: String,
) -> Result<(), String> {
    validate_relative_path(&relative_path)?;

    #[cfg(target_os = "android")]
    {
        use tauri::Manager;
        let files = app.state::<Files<R>>();
        files
            .handle
            .run_mobile_plugin(
                "openPdf",
                serde_json::json!({ "relativePath": relative_path }),
            )
            .map_err(|error| error.to_string())
    }

    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, relative_path);
        Err("Abertura de PDF disponível apenas no Android.".into())
    }
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    tauri::plugin::Builder::new("nomande-files")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            {
                use tauri::Manager;
                let handle = api.register_android_plugin(PLUGIN_IDENTIFIER, "OpenFilePlugin")?;
                app.manage(Files { handle });
            }

            #[cfg(not(target_os = "android"))]
            {
                let _ = (app, api);
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![open_pdf])
        .build()
}

#[cfg(test)]
mod tests {
    use super::validate_relative_path;

    #[test]
    fn aceita_caminho_de_anexo_pdf() {
        assert!(validate_relative_path(
            "users/test-user/chats/chat_1/attachments/att_abc123.pdf"
        )
        .is_ok());
        assert!(validate_relative_path(
            "users/test-user/chats/chat_1/attachments/att_abc123.PDF"
        )
        .is_ok());
    }

    #[test]
    fn rejeita_caminho_fora_do_manifesto() {
        assert!(validate_relative_path(
            "users/test-user/chats/chat_1/attachments/../../outro.pdf"
        )
        .is_err());
        assert!(validate_relative_path(
            "users/test-user/chats/chat_1/attachments/att_abc123.png"
        )
        .is_err());
        assert!(validate_relative_path("att_abc123.pdf").is_err());
        assert!(validate_relative_path(
            "users/test-user/chats/chat_1/outros/att_abc123.pdf"
        )
        .is_err());
        assert!(validate_relative_path(
            "users/test-user/chats/chat_1/attachments/att_.pdf"
        )
        .is_err());
        assert!(validate_relative_path(
            "users/test-user/chats/chat_1/attachments/att_ábc123.pdf"
        )
        .is_err());
    }
}
