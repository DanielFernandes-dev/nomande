use axum::{
    extract::{Path, State},
    http::StatusCode,
    response::IntoResponse,
    Json,
};
use sqlx::PgPool;
use uuid::Uuid;
use crate::models::{Message, CreateMessageRequest};

pub async fn list_messages(
    Path(id): Path<String>,
    State(pool): State<PgPool>,
) -> Result<impl IntoResponse, StatusCode> {
    let chat_id = Uuid::parse_str(&id).map_err(|_| StatusCode::BAD_REQUEST)?;

    let messages = sqlx::query_as::<_, Message>(
        "SELECT id, chat_id, content, is_own, created_at FROM messages WHERE chat_id = $1 ORDER BY created_at ASC"
    )
    .bind(chat_id)
    .fetch_all(&pool)
    .await
    .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    Ok(Json(messages))
}

pub async fn create_message(
    Path(id): Path<String>,
    State(pool): State<PgPool>,
    Json(payload): Json<CreateMessageRequest>,
) -> Result<impl IntoResponse, StatusCode> {
    let chat_id = Uuid::parse_str(&id).map_err(|_| StatusCode::BAD_REQUEST)?;

    let message = sqlx::query_as::<_, Message>(
        "INSERT INTO messages (id, chat_id, content, is_own, created_at) VALUES ($1, $2, $3, $4, NOW()) RETURNING id, chat_id, content, is_own, created_at"
    )
    .bind(Uuid::new_v4())
    .bind(chat_id)
    .bind(&payload.content)
    .bind(payload.is_own)
    .fetch_one(&pool)
    .await
    .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    Ok((StatusCode::CREATED, Json(message)))
}

pub async fn delete_message(
    Path((id, message_id)): Path<(String, String)>,
    State(pool): State<PgPool>,
) -> Result<impl IntoResponse, StatusCode> {
    let _chat_id = Uuid::parse_str(&id).map_err(|_| StatusCode::BAD_REQUEST)?;
    let msg_id = Uuid::parse_str(&message_id).map_err(|_| StatusCode::BAD_REQUEST)?;

    let result = sqlx::query("DELETE FROM messages WHERE id = $1")
        .bind(msg_id)
        .execute(&pool)
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    if result.rows_affected() == 0 {
        return Err(StatusCode::NOT_FOUND);
    }

    Ok(StatusCode::NO_CONTENT)
}