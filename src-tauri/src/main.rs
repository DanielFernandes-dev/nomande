use sqlx::PgPool;
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt, EnvFilter};

#[tauri::command]
fn get_db_pool() -> PgPool {
    let database_url = std::env::var("DATABASE_URL")
        .unwrap_or_else(|_| "postgres://nomande:nomande@localhost:5432/nomande".to_string());

    tokio::runtime::Runtime::new()
        .expect("Failed to create runtime")
        .block_on(async {
            sqlx::postgres::PgPoolOptions::new()
                .max_connections(5)
                .connect(&database_url)
                .await
                .expect("Failed to connect to database")
        })
}

fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("info")),
        )
        .init();

    tauri::Builder::default()
        .manage(get_db_pool())
        .invoke_handler(tauri::generate_handler![
            get_chats,
            create_chat,
            get_chat,
            update_chat,
            delete_chat,
            get_messages,
            create_message,
            delete_message,
            create_tag,
            delete_tag,
            pin_message,
            unpin_message,
            get_summary,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}