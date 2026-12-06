const DATA_KEY = "nomande.data";
const LEGACY_CHAT_KEY = "nomande.chats";
const OUTBOX_KEY = "nomande.outbox";
const LAST_SYNC_KEY = "nomande.lastSync";
const MIGRATION_KEY = "nomande.migration";
const SYNC_TABLES = ["chats", "messages", "tags"];

function defaultData() {
  return { chats: [], messages: {}, tags: {} };
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function timestamp(value) {
  return typeof value === "string" && value ? value : null;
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

  const now = new Date().toISOString();

  const normalizedChats = chats.map(chat => ({
    ...chat,
    created_at: timestamp(chat.created_at) || now,
    updated_at: timestamp(chat.updated_at) || timestamp(chat.created_at) || now,
  }));

  const normalizedMessages = {};
  Object.entries(messages).forEach(([chatId, list]) => {
    normalizedMessages[chatId] = list.map(message => ({
      ...message,
      is_own: message.is_own !== false,
      created_at: timestamp(message.created_at) || now,
      updated_at:
        timestamp(message.updated_at) ||
        timestamp(message.created_at) ||
        now,
    }));
  });

  const normalizedTags = {};
  Object.entries(tags).forEach(([chatId, list]) => {
    normalizedTags[chatId] = list.map(tag => ({
      ...tag,
      created_at: timestamp(tag.created_at) || now,
      updated_at: timestamp(tag.updated_at) || timestamp(tag.created_at) || now,
    }));
  });

  return { chats: normalizedChats, messages: normalizedMessages, tags: normalizedTags };
}

function parseData(raw) {
  if (!raw) return null;
  try {
    return normalizeData(JSON.parse(raw));
  } catch {
    return null;
  }
}

// O cursor por tabela passou a ser composto por `updated_at` e `id` para não
// perder linhas empatadas na borda de uma página. Cursores gravados por versões
// anteriores (apenas a data) continuam válidos: `id` fica nulo e o primeiro
// pull usa somente `updated_at` com a sobreposição normal.
function normalizeCursor(value) {
  if (typeof value === "string" && value) {
    return { updated_at: value, id: null };
  }

  if (
    isObject(value) &&
    typeof value.updated_at === "string" &&
    value.updated_at
  ) {
    return {
      updated_at: value.updated_at,
      id: typeof value.id === "string" && value.id ? value.id : null,
    };
  }

  return null;
}

function parseCursors(raw) {
  if (!raw) return {};

  try {
    const parsed = JSON.parse(raw);
    if (isObject(parsed)) {
      const cursors = {};
      SYNC_TABLES.forEach(table => {
        const cursor = normalizeCursor(parsed[table]);
        if (cursor) cursors[table] = cursor;
      });
      return cursors;
    }
  } catch {
    // Formato antigo: uma única data para todas as tabelas.
  }

  const legacy = normalizeCursor(raw);
  if (!legacy) return {};
  return Object.fromEntries(SYNC_TABLES.map(table => [table, legacy]));
}

function latestCursor(cursors) {
  return SYNC_TABLES.reduce((latest, table) => {
    const value = cursors[table]?.updated_at;
    if (!value) return latest;
    if (!latest) return value;

    const current = Date.parse(value);
    const previous = Date.parse(latest);
    if (Number.isNaN(current)) return latest;
    if (Number.isNaN(previous)) return value;
    return current > previous ? value : latest;
  }, null);
}

export function summarizeData(data) {
  const current = data || defaultData();
  const messages = Object.values(current.messages || {}).reduce(
    (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
    0
  );
  const tags = Object.values(current.tags || {}).reduce(
    (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
    0
  );
  return { chats: current.chats?.length || 0, messages, tags };
}

function hasContent(data) {
  if (!data) return false;
  const counts = summarizeData(data);
  return counts.chats > 0 || counts.messages > 0 || counts.tags > 0;
}

// Converte as chaves antigas (nomande.chats / nomande.messages.* /
// nomande.tags.*) em nomande.data. Não mexe em outras chaves — em especial
// na sessão.
export function migrateLegacyKeys() {
  if (localStorage.getItem(DATA_KEY)) return;

  const oldChats = localStorage.getItem(LEGACY_CHAT_KEY);
  if (!oldChats) return;

  try {
    const migrated = defaultData();
    migrated.chats = JSON.parse(oldChats);

    migrated.chats.forEach(chat => {
      const msgs = localStorage.getItem(`nomande.messages.${chat.id}`);
      if (msgs) migrated.messages[chat.id] = JSON.parse(msgs);

      const tags = localStorage.getItem(`nomande.tags.${chat.id}`);
      if (tags) migrated.tags[chat.id] = JSON.parse(tags);
    });

    localStorage.setItem(DATA_KEY, JSON.stringify(migrated));

    Object.keys(localStorage).forEach(key => {
      if (
        key === LEGACY_CHAT_KEY ||
        key.startsWith("nomande.messages.") ||
        key.startsWith("nomande.tags.")
      ) {
        localStorage.removeItem(key);
      }
    });
  } catch (error) {
    console.error("Migration failed:", error);
  }
}

export function emptyData() {
  return defaultData();
}

export function createStorage() {
  let namespace = null;
  let data = null;

  function dataKey(ns = namespace) {
    return ns ? `${DATA_KEY}.${ns}` : DATA_KEY;
  }

  function outboxKey(ns = namespace) {
    return ns ? `${OUTBOX_KEY}.${ns}` : OUTBOX_KEY;
  }

  function lastSyncKey(ns = namespace) {
    return ns ? `${LAST_SYNC_KEY}.${ns}` : LAST_SYNC_KEY;
  }

  function migrationKey(ns) {
    return `${MIGRATION_KEY}.${ns}`;
  }

  function load() {
    if (!data) {
      const parsed = parseData(localStorage.getItem(dataKey()));
      data = parsed || defaultData();
    }
    return data;
  }

  function save() {
    localStorage.setItem(dataKey(), JSON.stringify(data));
  }

  return {
    setNamespace(next) {
      namespace = next ? String(next) : null;
      data = null;
    },

    getNamespace() {
      return namespace;
    },

    hasData(ns = namespace) {
      return localStorage.getItem(dataKey(ns)) !== null;
    },

    hasPreAccountData() {
      return hasContent(parseData(localStorage.getItem(DATA_KEY)));
    },

    readPreAccountData() {
      return parseData(localStorage.getItem(DATA_KEY)) || defaultData();
    },

    countPreAccountData() {
      return summarizeData(parseData(localStorage.getItem(DATA_KEY)));
    },

    adoptPreAccountData() {
      if (!namespace) return false;
      const parsed = parseData(localStorage.getItem(DATA_KEY));
      localStorage.setItem(dataKey(), JSON.stringify(parsed || defaultData()));
      data = null;
      return true;
    },

    discardPreAccountData() {
      localStorage.removeItem(DATA_KEY);
    },

    markMigrationDone(ns = namespace) {
      if (!ns) return;
      localStorage.setItem(migrationKey(ns), "done");
    },

    isMigrationDone(ns = namespace) {
      return Boolean(ns && localStorage.getItem(migrationKey(ns)) === "done");
    },

    clearNamespace(ns = namespace) {
      if (!ns) return;
      localStorage.removeItem(dataKey(ns));
      localStorage.removeItem(outboxKey(ns));
      localStorage.removeItem(lastSyncKey(ns));
      if (ns === namespace) data = null;
    },

    getAll() {
      return load();
    },

    replaceAll(next) {
      data = normalizeData(next) || defaultData();
      save();
      return data;
    },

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
      return summarizeData(load()).messages;
    },

    getOutbox() {
      try {
        return JSON.parse(localStorage.getItem(outboxKey())) || {};
      } catch {
        return {};
      }
    },

    saveOutbox(outbox) {
      localStorage.setItem(outboxKey(), JSON.stringify(outbox));
    },

    getSyncCursors() {
      return parseCursors(localStorage.getItem(lastSyncKey()));
    },

    saveSyncCursor(table, value) {
      if (!SYNC_TABLES.includes(table)) return;

      const cursors = parseCursors(localStorage.getItem(lastSyncKey()));
      const cursor = normalizeCursor(value);
      if (cursor) cursors[table] = cursor;
      else delete cursors[table];

      if (Object.keys(cursors).length === 0) {
        localStorage.removeItem(lastSyncKey());
        return;
      }

      localStorage.setItem(lastSyncKey(), JSON.stringify(cursors));
    },

    getLastSync() {
      return latestCursor(parseCursors(localStorage.getItem(lastSyncKey())));
    },

    saveLastSync(value) {
      const cursor = normalizeCursor(value);
      if (!cursor) return;
      const cursors = Object.fromEntries(SYNC_TABLES.map(table => [table, cursor]));
      localStorage.setItem(lastSyncKey(), JSON.stringify(cursors));
    },

    clearLastSync() {
      localStorage.removeItem(lastSyncKey());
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
