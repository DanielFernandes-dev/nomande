import { uid } from "../core/dom.js";
import { showToast } from "../core/toast.js";

export function createMessageActions(storage, changes = { record() {} }) {
  return {
    send(chatId, content) {
      const text = content.trim();
      if (!text || !chatId) return false;

      const now = new Date().toISOString();
      const data = storage.getAll();
      const message = {
        id: uid(),
        content: text,
        is_own: true,
        created_at: now,
        updated_at: now,
      };
      const chats = data.chats.map(chat =>
        chat.id === chatId ? { ...chat, updated_at: now } : chat
      );

      const saved = storage.replaceAll({
        chats,
        messages: {
          ...data.messages,
          [chatId]: [...(data.messages[chatId] || []), message],
        },
        tags: data.tags,
      });
      if (!saved) return false;

      changes.record("messages", "upsert", message.id, now);
      if (data.chats.some(chat => chat.id === chatId)) {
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
      if (!storage.saveMessages(chatId, messages)) return false;
      changes.record("messages", "upsert", messageId, message.updated_at);
      showToast("Nota atualizada");
      return true;
    },

    delete(chatId, messageId) {
      const messages = storage.getMessages(chatId).filter(item => item.id !== messageId);
      if (!storage.saveMessages(chatId, messages)) return false;
      changes.record("messages", "delete", messageId);
      showToast("Nota excluida");
      return true;
    },
  };
}
