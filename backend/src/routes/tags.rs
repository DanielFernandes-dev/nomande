use axum::{
    extract::{Path, State},
    http::StatusCode,
    response::IntoResponse,
    Json,
};
use sqlx::PgPool;
use uuid::Uuid;
use crate::models::{Tag, CreateTagRequest, PinMessageRequest};

pub async fn create_tag(
    Path(id): Path<String>,
    State(pool): State<PgPool>,
    Json(payload): Json<CreateTagRequest>,
) -> Result<impl IntoResponse, StatusCode> {
    let chat_id = Uuid::parse_str(&id).map_err(|_| StatusCode::BAD_REQUEST)?;

    let tag = sqlx::query_as::<_, Tag>(
        "INSERT INTO tags (id, chat_id, name, created_at) VALUES ($1, $2, $3, NOW()) RETURNING id, chat_id, name, created_at"
    )
    .bind(Uuid::new_v4())
    .bind(chat_id)
    .bind(&payload.name)
    .fetch_one(&pool)
    .await
    .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    Ok((StatusCode::CREATED, Json(tag)))
}

pub async fn delete_tag(
    Path((id, tag_id)): Path<(String, String)>,
    State(pool): State<PgPool>,
) -> Result<impl IntoResponse, StatusCode> {
    let _chat_id = Uuid::parse_str(&id).map_err(|_| StatusCode::BAD_REQUEST)?;
    let tag_uuid = Uuid::parse_str(&tag_id).map_err(|_| StatusCode::BAD_REQUEST)?;

    sqlx::query("DELETE FROM pinned_messages WHERE tag_id = $1")
        .bind(tag_uuid)
        .execute(&pool)
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    let result = sqlx::query("DELETE FROM tags WHERE id = $1")
        .bind(tag_uuid)
        .execute(&pool)
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    if result.rows_affected() == 0 {
        return Err(StatusCode::NOT_FOUND);
    }

    Ok(StatusCode::NO_CONTENT)
}

pub async fn pin_message(
    Path((id, tag_id, message_id)): Path<(String, String, String)>,
    State(pool): State<PgPool>,
) -> Result<impl IntoResponse, StatusCode> {
    let _chat_id = Uuid::parse_str(&id).map_err(|_| StatusCode::BAD_REQUEST)?;
    let tag_uuid = Uuid::parse_str(&tag_id).map_err(|_| StatusCode::BAD_REQUEST)?;
    let msg_uuid = Uuid::parse_str(&message_id).map_err(|_| StatusCode::BAD_REQUEST)?;

    let result = sqlx::query(
        "INSERT INTO pinned_messages (tag_id, message_id, pinned_at) VALUES ($1, $2, NOW()) ON CONFLICT DO NOTHING"
    )
    .bind(tag_uuid)
    .bind(msg_uuid)
    .execute(&pool)
    .await
    .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    if result.rows_affected() == 0 {
        return Ok((StatusCode::CONFLICT, "Already pinned".to_string()));
    }

    Ok((StatusCode::CREATED, "Pinned".to_string()))
}

pub async fn unpin_message(
    Path((id, tag_id, message_id)): Path<(String, String, String)>,
    State(pool): State<PgPool>,
) -> Result<impl IntoResponse, StatusCode> {
    let _chat_id = Uuid::parse_str(&id).map_err(|_| StatusCode::BAD_REQUEST)?;
    let tag_uuid = Uuid::parse_str(&tag_id).map_err(|_| StatusCode::BAD_REQUEST)?;
    let msg_uuid = Uuid::parse_str(&message_id).map_err(|_| StatusCode::BAD_REQUEST)?;

    let result = sqlx::query("DELETE FROM pinned_messages WHERE tag_id = $1 AND message_id = $2")
        .bind(tag_uuid)
        .bind(msg_uuid)
        .execute(&pool)
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    if result.rows_affected() == 0 {
        return Err(StatusCode::NOT_FOUND);
    }

    Ok(StatusCode::NO_CONTENT)
}