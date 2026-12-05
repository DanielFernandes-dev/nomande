import { uid } from "../core/dom.js";
import { showToast } from "../core/toast.js";

export function createChatActions(storage, changes = { record() {} }) {
  return {
    create(name) {
      if (!name || !name.trim()) return null;

      const chats = storage.getChats();
      const now = new Date().toISOString();
      const chat = {
        id: uid(),
        name: name.trim(),
        created_at: now,
        updated_at: now,
      };
      chats.push(chat);
      storage.saveChats(chats);
      changes.record("chats", "upsert", chat.id, now);
      showToast("Conversa criada");
      return chat.id;
    },

    update(chatId, name) {
      if (!name || !name.trim()) return false;

      const chats = storage.getChats();
      const chat = chats.find(item => item.id === chatId);
      if (!chat) return false;

      chat.name = name.trim();
      chat.updated_at = new Date().toISOString();
      storage.saveChats(chats);
      changes.record("chats", "upsert", chatId, chat.updated_at);
      showToast("Conversa atualizada");
      return true;
    },

    delete(chatId) {
      const messages = storage.getMessages(chatId);
      const tags = storage.getTags(chatId);
      const now = new Date().toISOString();

      messages.forEach(message => changes.record("messages", "delete", message.id, now));
      tags.forEach(tag => changes.record("tags", "delete", tag.id, now));
      changes.record("chats", "delete", chatId, now);

      storage.saveChats(storage.getChats().filter(item => item.id !== chatId));
      storage.saveMessages(chatId, []);
      storage.saveTags(chatId, []);
      showToast("Conversa excluida");
    },
  };
}
