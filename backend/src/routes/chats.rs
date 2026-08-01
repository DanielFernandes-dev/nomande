use axum::{
    extract::{Path, State},
    http::StatusCode,
    response::IntoResponse,
    Json,
};
use sqlx::PgPool;
use uuid::Uuid;
use crate::models::{Chat, CreateChatRequest, UpdateChatRequest};

pub async fn list_chats(
    State(pool): State<PgPool>,
) -> Result<impl IntoResponse, StatusCode> {
    let chats = sqlx::query_as::<_, Chat>("SELECT id, name, created_at, updated_at FROM chats ORDER BY updated_at DESC")
        .fetch_all(&pool)
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    Ok(Json(chats))
}

pub async fn create_chat(
    State(pool): State<PgPool>,
    Json(payload): Json<CreateChatRequest>,
) -> Result<impl IntoResponse, StatusCode> {
    let chat = sqlx::query_as::<_, Chat>(
        "INSERT INTO chats (id, name, created_at, updated_at) VALUES ($1, $2, NOW(), NOW()) RETURNING id, name, created_at, updated_at"
    )
    .bind(Uuid::new_v4())
    .bind(&payload.name)
    .fetch_one(&pool)
    .await
    .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    Ok((StatusCode::CREATED, Json(chat)))
}

pub async fn get_chat(
    Path(id): Path<String>,
    State(pool): State<PgPool>,
) -> Result<impl IntoResponse, StatusCode> {
    let chat_id = Uuid::parse_str(&id).map_err(|_| StatusCode::BAD_REQUEST)?;
    let chat = sqlx::query_as::<_, Chat>("SELECT id, name, created_at, updated_at FROM chats WHERE id = $1")
        .bind(chat_id)
        .fetch_optional(&pool)
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    match chat {
        Some(c) => Ok(Json(c)),
        None => Err(StatusCode::NOT_FOUND),
    }
}

pub async fn update_chat(
    Path(id): Path<String>,
    State(pool): State<PgPool>,
    Json(payload): Json<UpdateChatRequest>,
) -> Result<impl IntoResponse, StatusCode> {
    let chat_id = Uuid::parse_str(&id).map_err(|_| StatusCode::BAD_REQUEST)?;

    if let Some(name) = payload.name {
        sqlx::query("UPDATE chats SET name = $1, updated_at = NOW() WHERE id = $2")
            .bind(&name)
            .bind(chat_id)
            .execute(&pool)
            .await
            .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    }

    let chat = sqlx::query_as::<_, Chat>("SELECT id, name, created_at, updated_at FROM chats WHERE id = $1")
        .bind(chat_id)
        .fetch_one(&pool)
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    Ok(Json(chat))
}

pub async fn delete_chat(
    Path(id): Path<String>,
    State(pool): State<PgPool>,
) -> Result<impl IntoResponse, StatusCode> {
    let chat_id = Uuid::parse_str(&id).map_err(|_| StatusCode::BAD_REQUEST)?;

    sqlx::query("DELETE FROM pinned_messages WHERE message_id IN (SELECT id FROM messages WHERE chat_id = $1)")
        .bind(chat_id)
        .execute(&pool)
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    sqlx::query("DELETE FROM tags WHERE chat_id = $1")
        .bind(chat_id)
        .execute(&pool)
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    sqlx::query("DELETE FROM messages WHERE chat_id = $1")
        .bind(chat_id)
        .execute(&pool)
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    sqlx::query("DELETE FROM chats WHERE id = $1")
        .bind(chat_id)
        .execute(&pool)
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    Ok(StatusCode::NO_CONTENT)
}

pub async fn get_summary(
    Path(id): Path<String>,
    State(pool): State<PgPool>,
) -> Result<impl IntoResponse, StatusCode> {
    let chat_id = Uuid::parse_str(&id).map_err(|_| StatusCode::BAD_REQUEST)?;

    let messages = sqlx::query_as::<_, crate::models::Message>(
        "SELECT id, chat_id, content, is_own, created_at FROM messages WHERE chat_id = $1 ORDER BY created_at ASC"
    )
    .bind(chat_id)
    .fetch_all(&pool)
    .await
    .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    let chat = sqlx::query_as::<_, Chat>("SELECT id, name, created_at, updated_at FROM chats WHERE id = $1")
        .bind(chat_id)
        .fetch_one(&pool)
        .await
        .map_err(|_| StatusCode::NOT_FOUND)?;

    let contents: Vec<String> = messages.iter().map(|m| m.content.clone()).collect();
    let summary = generate_summary(&chat.name, &contents);

    Ok(Json(serde_json::json!({
        "chat_id": chat.id,
        "chat_name": chat.name,
        "summary": summary,
        "message_count": messages.len(),
    })))
}

fn generate_summary(chat_name: &str, messages: &[String]) -> String {
    if messages.is_empty() {
        return format!("No messages in the {} chat yet.", chat_name);
    }

    let total = messages.len();
    let combined = messages.join(" ");

    if let Some(api_key) = std::env::var("OPENAI_API_KEY").ok() {
        match call_openai(&api_key, chat_name, &combined).await {
            Ok(s) => return s,
            Err(e) => {
                tracing::warn!("OpenAI summary failed: {}", e);
            }
        }
    }

    let truncated = if combined.len() > 200 {
        format!("{}...", &combined[..200])
    } else {
        combined.clone()
    };

    format!("Chat '{}' has {} messages. Content preview: {}", chat_name, total, truncated)
}

async fn call_openai(api_key: &str, chat_name: &str, content: &str) -> Result<String, reqwest::Error> {
    let client = reqwest::Client::new();
    let body = serde_json::json!({
        "model": "gpt-4o-mini",
        "messages": [
            {"role": "system", "content": format!("Summarize the following chat conversation about '{}'. Provide a concise summary in 2-3 sentences.", chat_name)},
            {"role": "user", "content": content}
        ],
        "max_tokens": 150,
        "temperature": 0.3,
    });

    let response = client
        .post("https://api.openai.com/v1/chat/completions")
        .bearer_auth(api_key)
        .json(&body)
        .send()
        .await?;

    let json: serde_json::Value = response.json().await?;
    let summary = json["choices"][0]["message"]["content"]
        .as_str()
        .unwrap_or("Unable to generate summary.")
        .to_string();

    Ok(summary)
}