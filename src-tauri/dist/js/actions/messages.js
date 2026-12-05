import { uid } from "../core/dom.js";
import { showToast } from "../core/toast.js";

export function createMessageActions(storage, changes = { record() {} }) {
  return {
    send(chatId, content) {
      const text = content.trim();
      if (!text || !chatId) return false;

      const now = new Date().toISOString();
      const messages = storage.getMessages(chatId);
      const message = {
        id: uid(),
        content: text,
        is_own: true,
        created_at: now,
        updated_at: now,
      };
      messages.push(message);
      storage.saveMessages(chatId, messages);
      changes.record("messages", "upsert", message.id, now);

      const chats = storage.getChats();
      const chat = chats.find(item => item.id === chatId);
      if (chat) {
        chat.updated_at = now;
        storage.saveChats(chats);
        changes.record("chats", "upsert", chatId, now);
      }

      return true;
    },

    edit(chatId, messageId, newContent) {
      if (!newContent || !newContent.trim()) return false;

      const messages = storage.getMessages(chatId);
      const message = messages.find(item => item.id === messageId);
      if (!message) return false;

      message.content = newContent.trim();
      message.updated_at = new Date().toISOString();
      storage.saveMessages(chatId, messages);
      changes.record("messages", "upsert", messageId, message.updated_at);
      showToast("Nota atualizada");
      return true;
    },

    delete(chatId, messageId) {
      const messages = storage.getMessages(chatId).filter(item => item.id !== messageId);
      storage.saveMessages(chatId, messages);
      changes.record("messages", "delete", messageId);
      showToast("Nota excluida");
    },
  };
}
