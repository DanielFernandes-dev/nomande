const DATA_KEY = "nomande.data";
const LEGACY_CHAT_KEY = "nomande.chats";

function defaultData() {
  return { chats: [], messages: {}, tags: {} };
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalizeData(value) {
  if (!isObject(value)) return null;

  const chats = Array.isArray(value.chats) ? value.chats : null;
  if (!chats) return null;

  const validChats = chats.every(chat =>
    isObject(chat) &&
    typeof chat.id === "string" &&
    typeof chat.name === "string"
  );
  if (!validChats) return null;

  const messages = isObject(value.messages) ? value.messages : {};
  const tags = isObject(value.tags) ? value.tags : {};

  const messagesAreValid = Object.values(messages).every(Array.isArray);
  const tagsAreValid = Object.values(tags).every(Array.isArray);
  if (!messagesAreValid || !tagsAreValid) return null;

  const validMessages = Object.values(messages).every(list =>
    list.every(message =>
      isObject(message) &&
      typeof message.id === "string" &&
      typeof message.content === "string"
    )
  );
  const validTags = Object.values(tags).every(list =>
    list.every(tag => isObject(tag) && typeof tag.id === "string" && typeof tag.name === "string")
  );
  if (!validMessages || !validTags) return null;

  return { chats, messages, tags };
}

export function createStorage() {
  let data = null;

  function getDefault() {
    return defaultData();
  }

  function migrate() {
    const oldChats = localStorage.getItem(LEGACY_CHAT_KEY);
    if (!oldChats) return;

    try {
      const migrated = getDefault();
      migrated.chats = JSON.parse(oldChats);

      migrated.chats.forEach(chat => {
        const msgs = localStorage.getItem(`nomande.messages.${chat.id}`);
        if (msgs) migrated.messages[chat.id] = JSON.parse(msgs);

        const tags = localStorage.getItem(`nomande.tags.${chat.id}`);
        if (tags) migrated.tags[chat.id] = JSON.parse(tags);
      });

      localStorage.setItem(DATA_KEY, JSON.stringify(migrated));

      Object.keys(localStorage).forEach(key => {
        if (key.startsWith("nomande.") && key !== DATA_KEY) {
          localStorage.removeItem(key);
        }
      });
    } catch (error) {
      console.error("Migration failed:", error);
    }
  }

  function load() {
    if (!data) {
      migrate();
      try {
        const raw = localStorage.getItem(DATA_KEY);
        const parsed = raw ? JSON.parse(raw) : getDefault();
        data = normalizeData(parsed) || getDefault();
      } catch {
        data = getDefault();
      }
    }
    return data;
  }

  function save() {
    localStorage.setItem(DATA_KEY, JSON.stringify(data));
  }

  return {
    getChats() {
      return load().chats;
    },

    saveChats(chats) {
      load().chats = chats;
      save();
    },

    getMessages(chatId) {
      return load().messages[chatId] || [];
    },

    saveMessages(chatId, messages) {
      load().messages[chatId] = messages;
      save();
    },

    getTags(chatId) {
      return load().tags[chatId] || [];
    },

    saveTags(chatId, tags) {
      load().tags[chatId] = tags;
      save();
    },

    getTotalMessages() {
      const current = load();
      return Object.values(current.messages).reduce((sum, messages) => sum + messages.length, 0);
    },

    export() {
      return JSON.stringify(load(), null, 2);
    },

    import(json) {
      try {
        const parsed = normalizeData(JSON.parse(json));
        if (!parsed) return false;
        data = parsed;
        save();
        return true;
      } catch {
        return false;
      }
    },
  };
}
