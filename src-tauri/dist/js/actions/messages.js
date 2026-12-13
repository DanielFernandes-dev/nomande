import { uid } from "../core/dom.js";
import { showToast } from "../core/toast.js";

function clonePins(data) {
  return data.pinned_messages || {};
}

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
        pinned_messages: clonePins(data),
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
      const data = storage.getAll();
      const messages = (data.messages[chatId] || []).filter(
        item => item.id !== messageId
      );
      if (messages.length === (data.messages[chatId] || []).length) {
        return false;
      }

      const pins = clonePins(data);
      const removedPins = (pins[chatId] || []).filter(
        pin => pin.message_id === messageId
      );

      const saved = storage.replaceAll({
        chats: data.chats,
        messages: { ...data.messages, [chatId]: messages },
        tags: data.tags,
        pinned_messages: {
          ...pins,
          [chatId]: (pins[chatId] || []).filter(
            pin => pin.message_id !== messageId
          ),
        },
      });
      if (!saved) return false;

      changes.record("messages", "delete", messageId);
      removedPins.forEach(pin =>
        changes.record("pinned_messages", "delete", pin.id)
      );
      showToast("Nota excluida");
      return true;
    },

    // Cópia não destrutiva para uma ou mais conversas. Cada destino recebe
    // notas independentes (ids novos, `is_own: true`); a origem não muda.
    forward(sourceChatId, messageIds, targetChatIds) {
      const ids = Array.isArray(messageIds) ? [...new Set(messageIds)] : [];
      const targets = Array.isArray(targetChatIds)
        ? [...new Set(targetChatIds)].filter(
            targetId => targetId && targetId !== sourceChatId
          )
        : [];
      if (!sourceChatId || ids.length === 0 || targets.length === 0) return 0;

      const data = storage.getAll();
      const chatIds = new Set(data.chats.map(chat => chat.id));
      if (!chatIds.has(sourceChatId)) return 0;

      const sourceMessages = (data.messages[sourceChatId] || [])
        .filter(message => ids.includes(message.id))
        .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
      if (sourceMessages.length === 0) return 0;

      const now = new Date().toISOString();
      const nextMessages = { ...data.messages };
      const copied = [];

      targets.forEach(targetId => {
        if (!chatIds.has(targetId)) return;
        const copies = sourceMessages.map(message => {
          const copy = {
            id: uid(),
            content: message.content,
            is_own: true,
            created_at: now,
            updated_at: now,
          };
          copied.push(copy);
          return copy;
        });
        nextMessages[targetId] = [...(nextMessages[targetId] || []), ...copies];
      });

      if (copied.length === 0) return 0;

      const saved = storage.replaceAll({
        chats: data.chats.map(chat =>
          targets.includes(chat.id) ? { ...chat, updated_at: now } : chat
        ),
        messages: nextMessages,
        tags: data.tags,
        pinned_messages: clonePins(data),
      });
      if (!saved) return 0;

      // Só enfileira depois de a gravação local ser confirmada.
      copied.forEach(message => changes.record("messages", "upsert", message.id, now));
      targets.forEach(targetId =>
        changes.record("chats", "upsert", targetId, now)
      );

      const notes = sourceMessages.length;
      showToast(
        `${notes} ${notes === 1 ? "nota encaminhada" : "notas encaminhadas"} para ${targets.length} ${
          targets.length === 1 ? "conversa" : "conversas"
        }`
      );
      return copied.length;
    },
  };
}
