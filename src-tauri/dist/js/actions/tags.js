import { uid } from "../core/dom.js";
import { showToast } from "../core/toast.js";

export function createTagActions(storage) {
  return {
    create(chatId, name) {
      if (!chatId || !name || !name.trim()) return false;

      const tags = storage.getTags(chatId);
      tags.push({
        id: uid(),
        name: name.trim(),
        created_at: new Date().toISOString(),
      });
      storage.saveTags(chatId, tags);
      showToast("Tag criada");
      return true;
    },

    delete(chatId, tagId) {
      const tags = storage.getTags(chatId).filter(tag => tag.id !== tagId);
      storage.saveTags(chatId, tags);
      showToast("Tag removida");
    },
  };
}
