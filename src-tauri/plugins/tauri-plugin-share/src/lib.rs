// Plugin de compartilhamento: o comando Rust é a ponte entre o WebView e o
// `SharePlugin` Kotlin, que abre o chooser com `ACTION_SEND`/`EXTRA_TEXT`.
// Nenhum HTML é montado aqui: o texto recebido já é Markdown puro.

use tauri::plugin::TauriPlugin;
use tauri::Runtime;

#[cfg(target_os = "android")]
const PLUGIN_IDENTIFIER: &str = "com.nomande.share";

#[cfg(target_os = "android")]
struct Share<R: Runtime> {
    handle: tauri::plugin::PluginHandle<R>,
}

#[tauri::command]
fn share_text<R: Runtime>(
    app: tauri::AppHandle<R>,
    text: String,
    title: Option<String>,
) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        use tauri::Manager;
        let share = app.state::<Share<R>>();
        share
            .handle
            .run_mobile_plugin(
                "shareText",
                serde_json::json!({ "text": text, "title": title }),
            )
            .map_err(|error| error.to_string())
    }

    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, text, title);
        Err("Compartilhamento nativo disponível apenas no Android.".into())
    }
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    tauri::plugin::Builder::new("share")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            {
                use tauri::Manager;
                let handle = api.register_android_plugin(PLUGIN_IDENTIFIER, "SharePlugin")?;
                app.manage(Share { handle });
            }

            #[cfg(not(target_os = "android"))]
            {
                let _ = (app, api);
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![share_text])
        .build()
}
