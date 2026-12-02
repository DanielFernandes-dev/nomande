import { uid } from "../core/dom.js";
import { showToast } from "../core/toast.js";

export function createMessageActions(storage) {
  return {
    send(chatId, content) {
      const text = content.trim();
      if (!text || !chatId) return false;

      const messages = storage.getMessages(chatId);
      messages.push({
        id: uid(),
        content: text,
        is_own: true,
        created_at: new Date().toISOString(),
      });
      storage.saveMessages(chatId, messages);

      const chats = storage.getChats();
      const chat = chats.find(item => item.id === chatId);
      if (chat) {
        chat.updated_at = new Date().toISOString();
        storage.saveChats(chats);
      }

      return true;
    },

    edit(chatId, messageId, newContent) {
      if (!newContent || !newContent.trim()) return false;

      const messages = storage.getMessages(chatId);
      const message = messages.find(item => item.id === messageId);
      if (!message) return false;

      message.content = newContent.trim();
      storage.saveMessages(chatId, messages);
      showToast("Nota atualizada");
      return true;
    },

    delete(chatId, messageId) {
      const messages = storage.getMessages(chatId).filter(item => item.id !== messageId);
      storage.saveMessages(chatId, messages);
      showToast("Nota excluida");
    },
  };
}
