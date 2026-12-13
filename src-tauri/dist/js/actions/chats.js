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
      if (!storage.saveChats(chats)) return null;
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
      if (!storage.saveChats(chats)) return false;
      changes.record("chats", "upsert", chatId, chat.updated_at);
      showToast("Conversa atualizada");
      return true;
    },

    delete(chatId) {
      const messages = storage.getMessages(chatId);
      const tags = storage.getTags(chatId);
      const pins = storage.getPinned(chatId);
      const now = new Date().toISOString();

      const data = storage.getAll();
      const saved = storage.replaceAll({
        chats: data.chats.filter(item => item.id !== chatId),
        messages: { ...data.messages, [chatId]: [] },
        tags: { ...data.tags, [chatId]: [] },
        pinned_messages: { ...(data.pinned_messages || {}), [chatId]: [] },
      });
      if (!saved) return false;

      // Fixações saem antes dos filhos para não deixar referência órfã.
      pins.forEach(pin => changes.record("pinned_messages", "delete", pin.id, now));
      messages.forEach(message => changes.record("messages", "delete", message.id, now));
      tags.forEach(tag => changes.record("tags", "delete", tag.id, now));
      changes.record("chats", "delete", chatId, now);

      showToast("Conversa excluida");
      return true;
    },
  };
}
