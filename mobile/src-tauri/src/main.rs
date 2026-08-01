fn main() {
    tauri::Builder::default()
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