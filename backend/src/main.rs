mod config;
mod db;
mod models;
mod routes;

use axum::{
    middleware,
    routing::{get, post},
    Router,
};
use tower_http::cors::{Any, CorsLayer};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt, EnvFilter};

#[tokio::main]
async fn main() {
    tracing_subscriber::registry()
        .with(EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")))
        .with(tracing_subscriber::fmt::layer())
        .init();

    let config = config::load_config();
    let pool = db::create_pool(&config.database_url).await;

    let app = Router::new()
        .route("/api/chats", get(routes::chats::list_chats).post(routes::chats::create_chat))
        .route("/api/chats/:id", get(routes::chats::get_chat).patch(routes::chats::update_chat).delete(routes::chats::delete_chat))
        .route("/api/chats/:id/messages", get(routes::messages::list_messages).post(routes::messages::create_message))
        .route("/api/chats/:id/messages/:message_id", delete(routes::messages::delete_message))
        .route("/api/chats/:id/tags", post(routes::tags::create_tag))
        .route("/api/chats/:id/tags/:tag_id", delete(routes::tags::delete_tag))
        .route("/api/chats/:id/tags/:tag_id/messages/:message_id", post(routes::tags::pin_message))
        .route("/api/chats/:id/tags/:tag_id/messages/:message_id", delete(routes::tags::unpin_message))
        .route("/api/chats/:id/summary", get(routes::chats::get_summary))
        .layer(middleware::from_fn_with_state(pool.clone(), routes::auth::auth_middleware))
        .layer(CorsLayer::new().allow_origin(Any).allow_methods(Any).allow_headers(Any))
        .with_state(pool);

    let addr = config.server_addr.parse::<std::net::SocketAddr>().expect("Invalid server address");
    tracing::info!("Nomande backend listening on {}", addr);

    let listener = tokio::net::TcpListener::bind(addr).await.expect("Failed to bind");
    axum::serve(listener, app).await.expect("Server error");
}