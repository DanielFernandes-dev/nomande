use serde::{Deserialize, Serialize};
use sqlx::PgPool;
use uuid::Uuid;
use chrono::{DateTime, Utc};

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Chat {
    pub id: String,
    pub name: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Message {
    pub id: String,
    pub chat_id: String,
    pub content: String,
    pub is_own: bool,
    pub created_at: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Tag {
    pub id: String,
    pub chat_id: String,
    pub name: String,
    pub created_at: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct CreateChatRequest {
    pub name: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct CreateMessageRequest {
    pub content: String,
    pub is_own: bool,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct CreateTagRequest {
    pub name: String,
}

pub fn init_pool(database_url: &str) -> PgPool {
    tokio::runtime::Runtime::new()
        .expect("Failed to create runtime")
        .block_on(async {
            sqlx::postgres::PgPoolOptions::new()
                .max_connections(5)
                .connect(database_url)
                .await
                .expect("Failed to connect to database")
        })
}

#[tauri::command]
pub async fn get_chats(pool: tauri::State<'_, PgPool>) -> Result<Vec<Chat>, String> {
    let chats = sqlx::query_as::<_, (Uuid, String, DateTime<Utc>, DateTime<Utc>)>(
        "SELECT id, name, created_at, updated_at FROM chats ORDER BY updated_at DESC"
    )
    .fetch_all(pool.inner())
    .await
    .map_err(|e| e.to_string())?;

    Ok(chats.into_iter().map(|(id, name, created_at, updated_at)| Chat {
        id: id.to_string(),
        name,
        created_at: created_at.to_rfc3339(),
        updated_at: updated_at.to_rfc3339(),
    }).collect())
}

#[tauri::command]
pub async fn create_chat(pool: tauri::State<'_, PgPool>, name: String) -> Result<Chat, String> {
    let row = sqlx::query_as::<_, (Uuid, String, DateTime<Utc>, DateTime<Utc>)>(
        "INSERT INTO chats (id, name, created_at, updated_at) VALUES ($1, $2, NOW(), NOW()) RETURNING id, name, created_at, updated_at"
    )
    .bind(Uuid::new_v4())
    .bind(&name)
    .fetch_one(pool.inner())
    .await
    .map_err(|e| e.to_string())?;

    Ok(Chat {
        id: row.0.to_string(),
        name: row.1,
        created_at: row.2.to_rfc3339(),
        updated_at: row.3.to_rfc3339(),
    })
}

#[tauri::command]
pub async fn get_chat(pool: tauri::State<'_, PgPool>, id: String) -> Result<Chat, String> {
    let chat_id = Uuid::parse_str(&id).map_err(|e| e.to_string())?;
    let row = sqlx::query_as::<_, (Uuid, String, DateTime<Utc>, DateTime<Utc>)>(
        "SELECT id, name, created_at, updated_at FROM chats WHERE id = $1"
    )
    .bind(chat_id)
    .fetch_optional(pool.inner())
    .await
    .map_err(|e| e.to_string())?;

    match row {
        Some(r) => Ok(Chat {
            id: r.0.to_string(),
            name: r.1,
            created_at: r.2.to_rfc3339(),
            updated_at: r.3.to_rfc3339(),
        }),
        None => Err("Chat not found".to_string()),
    }
}

#[tauri::command]
pub async fn update_chat(pool: tauri::State<'_, PgPool>, id: String, name: String) -> Result<Chat, String> {
    let chat_id = Uuid::parse_str(&id).map_err(|e| e.to_string())?;

    sqlx::query("UPDATE chats SET name = $1, updated_at = NOW() WHERE id = $2")
        .bind(&name)
        .bind(chat_id)
        .execute(pool.inner())
        .await
        .map_err(|e| e.to_string())?;

    let row = sqlx::query_as::<_, (Uuid, String, DateTime<Utc>, DateTime<Utc>)>(
        "SELECT id, name, created_at, updated_at FROM chats WHERE id = $1"
    )
    .bind(chat_id)
    .fetch_one(pool.inner())
    .await
    .map_err(|e| e.to_string())?;

    Ok(Chat {
        id: row.0.to_string(),
        name: row.1,
        created_at: row.2.to_rfc3339(),
        updated_at: row.3.to_rfc3339(),
    })
}

#[tauri::command]
pub async fn delete_chat(pool: tauri::State<'_, PgPool>, id: String) -> Result<(), String> {
    let chat_id = Uuid::parse_str(&id).map_err(|e| e.to_string())?;

    sqlx::query("DELETE FROM pinned_messages WHERE message_id IN (SELECT id FROM messages WHERE chat_id = $1)")
        .bind(chat_id)
        .execute(pool.inner())
        .await
        .map_err(|e| e.to_string())?;

    sqlx::query("DELETE FROM tags WHERE chat_id = $1")
        .bind(chat_id)
        .execute(pool.inner())
        .await
        .map_err(|e| e.to_string())?;

    sqlx::query("DELETE FROM messages WHERE chat_id = $1")
        .bind(chat_id)
        .execute(pool.inner())
        .await
        .map_err(|e| e.to_string())?;

    sqlx::query("DELETE FROM chats WHERE id = $1")
        .bind(chat_id)
        .execute(pool.inner())
        .await
        .map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
pub async fn get_messages(pool: tauri::State<'_, PgPool>, chat_id: String) -> Result<Vec<Message>, String> {
    let cid = Uuid::parse_str(&chat_id).map_err(|e| e.to_string())?;

    let rows = sqlx::query_as::<_, (Uuid, Uuid, String, bool, DateTime<Utc>)>(
        "SELECT id, chat_id, content, is_own, created_at FROM messages WHERE chat_id = $1 ORDER BY created_at ASC"
    )
    .bind(cid)
    .fetch_all(pool.inner())
    .await
    .map_err(|e| e.to_string())?;

    Ok(rows.into_iter().map(|(id, chat_id, content, is_own, created_at)| Message {
        id: id.to_string(),
        chat_id: chat_id.to_string(),
        content,
        is_own,
        created_at: created_at.to_rfc3339(),
    }).collect())
}

#[tauri::command]
pub async fn create_message(pool: tauri::State<'_, PgPool>, chat_id: String, content: String, is_own: bool) -> Result<Message, String> {
    let cid = Uuid::parse_str(&chat_id).map_err(|e| e.to_string())?;

    let row = sqlx::query_as::<_, (Uuid, Uuid, String, bool, DateTime<Utc>)>(
        "INSERT INTO messages (id, chat_id, content, is_own, created_at) VALUES ($1, $2, $3, $4, NOW()) RETURNING id, chat_id, content, is_own, created_at"
    )
    .bind(Uuid::new_v4())
    .bind(cid)
    .bind(&content)
    .bind(is_own)
    .fetch_one(pool.inner())
    .await
    .map_err(|e| e.to_string())?;

    Ok(Message {
        id: row.0.to_string(),
        chat_id: row.1.to_string(),
        content: row.2,
        is_own: row.3,
        created_at: row.4.to_rfc3339(),
    })
}

#[tauri::command]
pub async fn delete_message(pool: tauri::State<'_, PgPool>, chat_id: String, message_id: String) -> Result<(), String> {
    let _cid = Uuid::parse_str(&chat_id).map_err(|e| e.to_string())?;
    let mid = Uuid::parse_str(&message_id).map_err(|e| e.to_string())?;

    let result = sqlx::query("DELETE FROM messages WHERE id = $1")
        .bind(mid)
        .execute(pool.inner())
        .await
        .map_err(|e| e.to_string())?;

    if result.rows_affected() == 0 {
        return Err("Message not found".to_string());
    }

    Ok(())
}

#[tauri::command]
pub async fn create_tag(pool: tauri::State<'_, PgPool>, chat_id: String, name: String) -> Result<Tag, String> {
    let cid = Uuid::parse_str(&chat_id).map_err(|e| e.to_string())?;

    let row = sqlx::query_as::<_, (Uuid, Uuid, String, DateTime<Utc>)>(
        "INSERT INTO tags (id, chat_id, name, created_at) VALUES ($1, $2, $3, NOW()) RETURNING id, chat_id, name, created_at"
    )
    .bind(Uuid::new_v4())
    .bind(cid)
    .bind(&name)
    .fetch_one(pool.inner())
    .await
    .map_err(|e| e.to_string())?;

    Ok(Tag {
        id: row.0.to_string(),
        chat_id: row.1.to_string(),
        name: row.2,
        created_at: row.3.to_rfc3339(),
    })
}

#[tauri::command]
pub async fn delete_tag(pool: tauri::State<'_, PgPool>, chat_id: String, tag_id: String) -> Result<(), String> {
    let _cid = Uuid::parse_str(&chat_id).map_err(|e| e.to_string())?;
    let tid = Uuid::parse_str(&tag_id).map_err(|e| e.to_string())?;

    sqlx::query("DELETE FROM pinned_messages WHERE tag_id = $1")
        .bind(tid)
        .execute(pool.inner())
        .await
        .map_err(|e| e.to_string())?;

    let result = sqlx::query("DELETE FROM tags WHERE id = $1")
        .bind(tid)
        .execute(pool.inner())
        .await
        .map_err(|e| e.to_string())?;

    if result.rows_affected() == 0 {
        return Err("Tag not found".to_string());
    }

    Ok(())
}

#[tauri::command]
pub async fn pin_message(pool: tauri::State<'_, PgPool>, chat_id: String, tag_id: String, message_id: String) -> Result<(), String> {
    let _cid = Uuid::parse_str(&chat_id).map_err(|e| e.to_string())?;
    let tid = Uuid::parse_str(&tag_id).map_err(|e| e.to_string())?;
    let mid = Uuid::parse_str(&message_id).map_err(|e| e.to_string())?;

    let result = sqlx::query(
        "INSERT INTO pinned_messages (tag_id, message_id, pinned_at) VALUES ($1, $2, NOW()) ON CONFLICT DO NOTHING"
    )
    .bind(tid)
    .bind(mid)
    .execute(pool.inner())
    .await
    .map_err(|e| e.to_string())?;

    if result.rows_affected() == 0 {
        return Err("Already pinned".to_string());
    }

    Ok(())
}

#[tauri::command]
pub async fn unpin_message(pool: tauri::State<'_, PgPool>, chat_id: String, tag_id: String, message_id: String) -> Result<(), String> {
    let _cid = Uuid::parse_str(&chat_id).map_err(|e| e.to_string())?;
    let tid = Uuid::parse_str(&tag_id).map_err(|e| e.to_string())?;
    let mid = Uuid::parse_str(&message_id).map_err(|e| e.to_string())?;

    let result = sqlx::query("DELETE FROM pinned_messages WHERE tag_id = $1 AND message_id = $2")
        .bind(tid)
        .bind(mid)
        .execute(pool.inner())
        .await
        .map_err(|e| e.to_string())?;

    if result.rows_affected() == 0 {
        return Err("Not pinned".to_string());
    }

    Ok(())
}

#[tauri::command]
pub async fn get_summary(pool: tauri::State<'_, PgPool>, chat_id: String) -> Result<serde_json::Value, String> {
    let cid = Uuid::parse_str(&chat_id).map_err(|e| e.to_string())?;

    let chat_row = sqlx::query_as::<_, (Uuid, String, DateTime<Utc>, DateTime<Utc>)>(
        "SELECT id, name, created_at, updated_at FROM chats WHERE id = $1"
    )
    .bind(cid)
    .fetch_optional(pool.inner())
    .await
    .map_err(|e| e.to_string())?;

    let chat_name = match chat_row {
        Some(r) => r.1,
        None => return Err("Chat not found".to_string()),
    };

    let msg_rows = sqlx::query_as::<_, (Uuid, Uuid, String, bool, DateTime<Utc>)>(
        "SELECT id, chat_id, content, is_own, created_at FROM messages WHERE chat_id = $1 ORDER BY created_at ASC"
    )
    .bind(cid)
    .fetch_all(pool.inner())
    .await
    .map_err(|e| e.to_string())?;

    let contents: Vec<String> = msg_rows.iter().map(|r| r.2.clone()).collect();

    let summary = if let Some(api_key) = std::env::var("OPENAI_API_KEY").ok() {
        match call_openai(&api_key, &chat_name, &contents).await {
            Ok(s) => s,
            Err(e) => {
                tracing::warn!("OpenAI summary failed: {}", e);
                fallback_summary(&chat_name, &contents)
            }
        }
    } else {
        fallback_summary(&chat_name, &contents)
    };

    Ok(serde_json::json!({
        "chat_id": chat_id,
        "chat_name": chat_name,
        "summary": summary,
        "message_count": contents.len(),
    }))
}

fn fallback_summary(chat_name: &str, messages: &[String]) -> String {
    if messages.is_empty() {
        return format!("No messages in the {} chat yet.", chat_name);
    }
    let total = messages.len();
    let combined = messages.join(" ");
    let truncated = if combined.len() > 200 {
        format!("{}...", &combined[..200])
    } else {
        combined.clone()
    };
    format!("Chat '{}' has {} messages. Content preview: {}", chat_name, total, truncated)
}

async fn call_openai(api_key: &str, chat_name: &str, messages: &[String]) -> Result<String, reqwest::Error> {
    let client = reqwest::Client::new();
    let body = serde_json::json!({
        "model": "gpt-4o-mini",
        "messages": [
            {"role": "system", "content": format!("Summarize the following chat conversation about '{}'. Provide a concise summary in 2-3 sentences.", chat_name)},
            {"role": "user", "content": messages.join(" ")}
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
    Ok(json["choices"][0]["message"]["content"]
        .as_str()
        .unwrap_or("Unable to generate summary.")
        .to_string())
}