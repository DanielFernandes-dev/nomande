import { uid } from "../core/dom.js";
import { showToast } from "../core/toast.js";

export function createChatActions(storage) {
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
      showToast("Conversa atualizada");
      return true;
    },

    delete(chatId) {
      const chats = storage.getChats().filter(chat => chat.id !== chatId);
      storage.saveChats(chats);
      storage.saveMessages(chatId, []);
      storage.saveTags(chatId, []);
      showToast("Conversa excluida");
    },
  };
}
