use std::env;

pub struct Config {
    pub database_url: String,
    pub server_addr: String,
    pub jwt_secret: String,
    pub openai_api_key: Option<String>,
}

pub fn load_config() -> Config {
    dotenvy::dotenv().ok();

    Config {
        database_url: env::var("DATABASE_URL")
            .unwrap_or_else(|_| "postgres://nomande:nomande@localhost:5432/nomande".to_string()),
        server_addr: env::var("SERVER_ADDR")
            .unwrap_or_else(|_| "0.0.0.0:3001".to_string()),
        jwt_secret: env::var("JWT_SECRET")
            .unwrap_or_else(|_| "nomande-secret-key-change-in-production".to_string()),
        openai_api_key: env::var("OPENAI_API_KEY").ok(),
    }
}