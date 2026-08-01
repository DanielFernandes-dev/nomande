use axum::{
    extract::{Headers, State},
    http::{header, StatusCode},
    middleware::Next,
    response::Response,
};
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};
use sqlx::PgPool;

pub async fn auth_middleware(
    headers: Headers,
    State(_pool): State<PgPool>,
    next: Next,
) -> Result<Response, StatusCode> {
    let auth_header = headers.get(header::AUTHORIZATION)
        .and_then(|h| h.to_str().ok())
        .and_then(|h| h.strip_prefix("Bearer "));

    match auth_header {
        Some(token) => {
            let decoded = decode::<Claims>(
                token,
                &DecodingKey::from_secret(std::env::var("JWT_SECRET").unwrap_or("nomande-secret-key-change-in-production".as_bytes()).as_ref()),
                &Validation::default(),
            );
            match decoded {
                Ok(_) => Ok(next.run(()).await),
                Err(_) => Err(StatusCode::UNAUTHORIZED),
            }
        }
        None => Err(StatusCode::UNAUTHORIZED),
    }
}

#[derive(Debug, Serialize, Deserialize)]
struct Claims {
    sub: String,
    exp: usize,
}