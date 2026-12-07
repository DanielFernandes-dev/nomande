
import {
  SYNC_TABLES,
  defaultData,
  hasContent,
  isObject,
  latestCursor,
  mergeData,
  mergeOutbox,
  normalizeCursor,
  normalizeData,
  normalizeOutbox,
  parseCursors,
  parseData,
  parseOutbox,
  summarizeData,
} from "./storage/model.js";

export { summarizeData };

const DATA_KEY = "nomande.data";
const LEGACY_CHAT_KEY = "nomande.chats";
const OUTBOX_KEY = "nomande.outbox";
const LAST_SYNC_KEY = "nomande.lastSync";
const MIGRATION_KEY = "nomande.migration";
const RECOVERY_KEY = "nomande.recovery";
const RECOVERY_VERSION = 1;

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

  function recoveryKey(ns) {
    return `${RECOVERY_KEY}.${ns}`;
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

  function loadRecovery(ns = namespace) {
    if (!ns) return null;

    try {
      const parsed = JSON.parse(localStorage.getItem(recoveryKey(ns)));
      if (!isObject(parsed) || parsed.version !== RECOVERY_VERSION) return null;

      const recovered = normalizeData(parsed.data);
      const outbox = normalizeOutbox(parsed.outbox);
      if (!recovered || Object.keys(outbox).length === 0) return null;

      return {
        data: recovered,
        outbox,
        savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : null,
      };
    } catch {
      return null;
    }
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

    // Preserva dados e operações pendentes antes do logout. A área é isolada
    // por uid e só é restaurada ao entrar novamente na mesma conta.
    saveRecovery(ns = namespace) {
      if (!ns) return false;

      const outbox = parseOutbox(localStorage.getItem(outboxKey(ns)));
      if (Object.keys(outbox).length === 0) return false;

      const data = parseData(localStorage.getItem(dataKey(ns))) || defaultData();
      const previous = loadRecovery(ns);
      const payload = {
        version: RECOVERY_VERSION,
        savedAt: new Date().toISOString(),
        data: previous ? mergeData(previous.data, data) : data,
        outbox: previous ? mergeOutbox(previous.outbox, outbox) : outbox,
      };

      try {
        localStorage.setItem(recoveryKey(ns), JSON.stringify(payload));
        return true;
      } catch (error) {
        console.error("Falha ao preservar pendências:", error);
        return false;
      }
    },

    hasRecovery(ns = namespace) {
      return Boolean(ns && localStorage.getItem(recoveryKey(ns)));
    },

    readRecovery(ns = namespace) {
      return loadRecovery(ns);
    },

    restoreRecovery(ns = namespace) {
      if (!ns) return false;

      const recovery = loadRecovery(ns);
      if (!recovery) return false;

      try {
        localStorage.setItem(dataKey(ns), JSON.stringify(recovery.data));
        localStorage.setItem(outboxKey(ns), JSON.stringify(recovery.outbox));
        localStorage.removeItem(recoveryKey(ns));
        if (ns === namespace) data = null;
        return true;
      } catch (error) {
        console.error("Falha ao restaurar pendências:", error);
        return false;
      }
    },

    clearRecovery(ns = namespace) {
      if (!ns) return;
      localStorage.removeItem(recoveryKey(ns));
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
