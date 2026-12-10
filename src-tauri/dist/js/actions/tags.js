import { uid } from "../core/dom.js";
import { showToast } from "../core/toast.js";

export function createTagActions(storage, changes = { record() {} }) {
  return {
    create(chatId, name) {
      if (!chatId || !name || !name.trim()) return false;

      const now = new Date().toISOString();
      const tags = storage.getTags(chatId);
      const tag = {
        id: uid(),
        name: name.trim(),
        created_at: now,
        updated_at: now,
      };
      tags.push(tag);
      storage.saveTags(chatId, tags);
      changes.record("tags", "upsert", tag.id, now);
      showToast("Tag criada");
      return true;
    },

    delete(chatId, tagId) {
      changes.record("tags", "delete", tagId);
      const tags = storage.getTags(chatId).filter(tag => tag.id !== tagId);
      storage.saveTags(chatId, tags);
      showToast("Tag removida");
    },
  };
}
