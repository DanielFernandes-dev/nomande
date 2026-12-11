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
      if (!storage.saveTags(chatId, tags)) return false;
      changes.record("tags", "upsert", tag.id, now);
      showToast("Tag criada");
      return true;
    },

    delete(chatId, tagId) {
      const tags = storage.getTags(chatId).filter(tag => tag.id !== tagId);
      if (!storage.saveTags(chatId, tags)) return false;
      changes.record("tags", "delete", tagId);
      showToast("Tag removida");
      return true;
    },
  };
}
