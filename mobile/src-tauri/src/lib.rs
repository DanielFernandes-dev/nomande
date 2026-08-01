use serde::{Deserialize, Serialize};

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

#[derive(Debug, Serialize, Deserialize)]
pub struct PinMessageRequest {
    pub message_id: String,
}

async fn api_get(path: &str) -> Result<serde_json::Value, String> {
    let client = reqwest::Client::new();
    let url = format!("http://localhost:3001{}", path);
    let res = client
        .get(&url)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    res.json::<serde_json::Value>()
        .await
        .map_err(|e| e.to_string())
}

async fn api_post(path: &str, body: serde_json::Value) -> Result<serde_json::Value, String> {
    let client = reqwest::Client::new();
    let url = format!("http://localhost:3001{}", path);
    let res = client
        .post(&url)
        .json(&body)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    res.json::<serde_json::Value>()
        .await
        .map_err(|e| e.to_string())
}

async fn api_delete(path: &str) -> Result<(), String> {
    let client = reqwest::Client::new();
    let url = format!("http://localhost:3001{}", path);
    let res = client
        .delete(&url)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if res.status().is_success() {
        Ok(())
    } else {
        Err(format!("HTTP error: {}", res.status()))
    }
}

#[tauri::command]
pub async fn get_chats() -> Result<Vec<Chat>, String> {
    let data = api_get("/api/chats").await?;
    serde_json::from_value(data).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn create_chat(name: String) -> Result<Chat, String> {
    let data = api_post("/api/chats", serde_json::json!({ "name": name })).await?;
    serde_json::from_value(data).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_chat(id: String) -> Result<Chat, String> {
    let data = api_get(&format!("/api/chats/{}", id)).await?;
    serde_json::from_value(data).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn update_chat(id: String, name: String) -> Result<Chat, String> {
    let data = api_post(
        &format!("/api/chats/{}", id),
        serde_json::json!({ "name": name }),
    )
    .await?;
    serde_json::from_value(data).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn delete_chat(id: String) -> Result<(), String> {
    api_delete(&format!("/api/chats/{}", id)).await
}

#[tauri::command]
pub async fn get_messages(chat_id: String) -> Result<Vec<Message>, String> {
    let data = api_get(&format!("/api/chats/{}/messages", chat_id)).await?;
    serde_json::from_value(data).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn create_message(chat_id: String, content: String, is_own: bool) -> Result<Message, String> {
    let data = api_post(
        &format!("/api/chats/{}/messages", chat_id),
        serde_json::json!({ "content": content, "is_own": is_own }),
    )
    .await?;
    serde_json::from_value(data).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn delete_message(chat_id: String, message_id: String) -> Result<(), String> {
    api_delete(&format!("/api/chats/{}/messages/{}", chat_id, message_id))
        .await
}

#[tauri::command]
pub async fn create_tag(chat_id: String, name: String) -> Result<Tag, String> {
    let data = api_post(
        &format!("/api/chats/{}/tags", chat_id),
        serde_json::json!({ "name": name }),
    )
    .await?;
    serde_json::from_value(data).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn delete_tag(chat_id: String, tag_id: String) -> Result<(), String> {
    api_delete(&format!("/api/chats/{}/tags/{}", chat_id, tag_id))
        .await
}

#[tauri::command]
pub async fn pin_message(chat_id: String, tag_id: String, message_id: String) -> Result<(), String> {
    api_post(
        &format!("/api/chats/{}/tags/{}/messages/{}", chat_id, tag_id, message_id),
        serde_json::json!({}),
    )
    .await?;
    Ok(())
}

#[tauri::command]
pub async fn unpin_message(chat_id: String, tag_id: String, message_id: String) -> Result<(), String> {
    api_delete(&format!("/api/chats/{}/tags/{}/messages/{}", chat_id, tag_id, message_id))
        .await
}

#[tauri::command]
pub async fn get_summary(chat_id: String) -> Result<serde_json::Value, String> {
    let data = api_get(&format!("/api/chats/{}/summary", chat_id)).await?;
    Ok(data)
}