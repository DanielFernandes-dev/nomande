
import {
  SYNC_TABLES,
  defaultData,
  emptyConflicts,
  emptyRevisions,
  hasContent,
  isObject,
  latestCursor,
  mergeConflicts,
  mergeData,
  mergeOutbox,
  mergeRevisions,
  normalizeConflicts,
  normalizeCursor,
  normalizeData,
  normalizeOutbox,
  normalizeRevisions,
  summarizeData,
} from "./storage/model.js";
import {
  deserializeCursors,
  deserializeData,
  deserializeOutbox,
  serializeCursors,
  serializeData,
  serializeOutbox,
} from "./storage/serializer.js";

export { summarizeData };

const DATA_KEY = "nomande.data";
const LEGACY_CHAT_KEY = "nomande.chats";
const OUTBOX_KEY = "nomande.outbox";
const LAST_SYNC_KEY = "nomande.lastSync";
const REVISIONS_KEY = "nomande.revisions";
const CONFLICTS_KEY = "nomande.conflicts";
const MIGRATION_KEY = "nomande.migration";
const RECOVERY_KEY = "nomande.recovery";
const RECOVERY_VERSION = 1;

function deserializeRevisions(raw) {
  if (!raw) return emptyRevisions();
  try {
    return normalizeRevisions(JSON.parse(raw));
  } catch {
    return emptyRevisions();
  }
}

function deserializeConflicts(raw) {
  if (!raw) return emptyConflicts();
  try {
    return normalizeConflicts(JSON.parse(raw));
  } catch {
    return emptyConflicts();
  }
}

// Converte as chaves antigas (nomande.chats / nomande.messages.* /
// nomande.tags.*) em nomande.data. Não mexe em outras chaves — em especial
// na sessão. A origem só é removida depois de reler e conferir o destino.
export function migrateLegacyKeys() {
  if (localStorage.getItem(DATA_KEY)) return false;

  const oldChats = localStorage.getItem(LEGACY_CHAT_KEY);
  if (!oldChats) return false;

  try {
    const legacy = defaultData();
    legacy.chats = JSON.parse(oldChats);

    legacy.chats.forEach(chat => {
      const msgs = localStorage.getItem(`nomande.messages.${chat.id}`);
      if (msgs) legacy.messages[chat.id] = JSON.parse(msgs);

      const tags = localStorage.getItem(`nomande.tags.${chat.id}`);
      if (tags) legacy.tags[chat.id] = JSON.parse(tags);
    });

    const migrated = normalizeData(legacy);
    if (!migrated) throw new Error("Formato antigo inválido.");

    localStorage.setItem(DATA_KEY, serializeData(migrated));

    // Confirma o destino antes de apagar a origem. Em caso de divergência,
    // remove o destino parcial e mantém as chaves antigas para a próxima carga.
    const stored = deserializeData(localStorage.getItem(DATA_KEY));
    if (!stored || JSON.stringify(stored) !== JSON.stringify(migrated)) {
      localStorage.removeItem(DATA_KEY);
      throw new Error("Falha ao confirmar os dados migrados.");
    }

    Object.keys(localStorage).forEach(key => {
      if (
        key === LEGACY_CHAT_KEY ||
        key.startsWith("nomande.messages.") ||
        key.startsWith("nomande.tags.")
      ) {
        localStorage.removeItem(key);
      }
    });

    return true;
  } catch (error) {
    console.error("Migration failed:", error);
    return false;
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

  function revisionsKey(ns = namespace) {
    return ns ? `${REVISIONS_KEY}.${ns}` : REVISIONS_KEY;
  }

  function conflictsKey(ns = namespace) {
    return ns ? `${CONFLICTS_KEY}.${ns}` : CONFLICTS_KEY;
  }

  function migrationKey(ns) {
    return `${MIGRATION_KEY}.${ns}`;
  }

  function recoveryKey(ns) {
    return `${RECOVERY_KEY}.${ns}`;
  }

  function load() {
    if (!data) {
      const parsed = deserializeData(localStorage.getItem(dataKey()));
      data = parsed || defaultData();
    }
    return data;
  }

  function save() {
    data = persistData(data);
  }

  // Grava, relê e confere antes de considerar o destino válido. Se a conferência
  // falhar, restaura o valor anterior em vez de deixar um cache parcial.
  function writeVerified(key, serialized, deserialize, expected, message) {
    const previous = localStorage.getItem(key);
    localStorage.setItem(key, serialized);

    const stored = deserialize(localStorage.getItem(key));
    if (JSON.stringify(stored) !== JSON.stringify(expected)) {
      if (previous === null) localStorage.removeItem(key);
      else localStorage.setItem(key, previous);
      throw new Error(message);
    }

    return stored;
  }

  function persistData(next, key = dataKey()) {
    return writeVerified(
      key,
      serializeData(next),
      deserializeData,
      next,
      "Falha ao confirmar a gravação dos dados."
    );
  }

  function persistCursors(next) {
    const cursors = deserializeCursors(localStorage.getItem(lastSyncKey()));

    SYNC_TABLES.forEach(table => {
      if (!next || !(table in next)) return;
      const cursor = normalizeCursor(next[table]);
      if (cursor) cursors[table] = cursor;
      else delete cursors[table];
    });

    if (Object.keys(cursors).length === 0) {
      localStorage.removeItem(lastSyncKey());
      return;
    }

    writeVerified(
      lastSyncKey(),
      serializeCursors(cursors),
      deserializeCursors,
      cursors,
      "Falha ao confirmar a gravação dos cursores."
    );
  }

  function loadRecovery(ns = namespace) {
    if (!ns) return null;

    try {
      const parsed = JSON.parse(localStorage.getItem(recoveryKey(ns)));
      if (!isObject(parsed) || parsed.version !== RECOVERY_VERSION) return null;

      const recovered = normalizeData(parsed.data);
      const outbox = normalizeOutbox(parsed.outbox);
      const conflicts = normalizeConflicts(parsed.conflicts);
      // Um conflito sem operação pendente também é estado recuperável: ele
      // bloqueia o pull e preserva a versão local até uma resolução explícita.
      if (
        !recovered ||
        (Object.keys(outbox.operations).length === 0 && conflicts.items.length === 0)
      ) {
        return null;
      }

      return {
        data: recovered,
        outbox,
        revisions: normalizeRevisions(parsed.revisions),
        conflicts,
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
      return hasContent(deserializeData(localStorage.getItem(DATA_KEY)));
    },

    readPreAccountData() {
      return deserializeData(localStorage.getItem(DATA_KEY)) || defaultData();
    },

    countPreAccountData() {
      return summarizeData(deserializeData(localStorage.getItem(DATA_KEY)));
    },

    adoptPreAccountData() {
      if (!namespace) return false;

      const raw = localStorage.getItem(DATA_KEY);
      const parsed = deserializeData(raw);
      if (raw !== null && !parsed) return false;

      try {
        data = persistData(parsed || defaultData());
        return true;
      } catch (error) {
        console.error("Falha ao adotar os dados pré-conta:", error);
        data = null;
        return false;
      }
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
      localStorage.removeItem(revisionsKey(ns));
      localStorage.removeItem(conflictsKey(ns));
      if (ns === namespace) data = null;
    },

    // Preserva dados e operações pendentes antes do logout. A área é isolada
    // por uid e só é restaurada ao entrar novamente na mesma conta.
    saveRecovery(ns = namespace) {
      if (!ns) return false;

      const outbox = deserializeOutbox(localStorage.getItem(outboxKey(ns)));
      const data = deserializeData(localStorage.getItem(dataKey(ns))) || defaultData();
      const revisions = deserializeRevisions(localStorage.getItem(revisionsKey(ns)));
      const conflicts = deserializeConflicts(localStorage.getItem(conflictsKey(ns)));

      // Sem operação pendente e sem conflito não há nada a recuperar: o logout
      // pode limpar o cache normalmente.
      if (
        Object.keys(outbox.operations).length === 0 &&
        conflicts.items.length === 0
      ) {
        return false;
      }

      const previous = loadRecovery(ns);
      const payload = {
        version: RECOVERY_VERSION,
        savedAt: new Date().toISOString(),
        data: previous ? mergeData(previous.data, data) : data,
        outbox: previous ? mergeOutbox(previous.outbox, outbox) : outbox,
        revisions: previous
          ? mergeRevisions(previous.revisions, revisions)
          : revisions,
        conflicts: previous
          ? mergeConflicts(previous.conflicts, conflicts)
          : conflicts,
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
        if (Object.keys(recovery.revisions).some(table =>
          Object.keys(recovery.revisions[table]).length > 0
        )) {
          localStorage.setItem(revisionsKey(ns), JSON.stringify(recovery.revisions));
        }
        if (recovery.conflicts.items.length > 0) {
          localStorage.setItem(conflictsKey(ns), JSON.stringify(recovery.conflicts));
        }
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
      const parsed = normalizeData(next);
      if (!parsed) return null;

      try {
        data = persistData(parsed);
        return data;
      } catch (error) {
        console.error("Falha ao substituir os dados:", error);
        data = null;
        return null;
      }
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
      return deserializeOutbox(localStorage.getItem(outboxKey()));
    },

    saveOutbox(outbox) {
      const normalized = normalizeOutbox(outbox);
      writeVerified(
        outboxKey(),
        serializeOutbox(normalized),
        deserializeOutbox,
        normalized,
        "Falha ao confirmar a gravação da outbox."
      );
    },

    getRevisions() {
      return deserializeRevisions(localStorage.getItem(revisionsKey()));
    },

    getRevision(table, id) {
      const revisions = deserializeRevisions(localStorage.getItem(revisionsKey()));
      return revisions[table]?.[id] ?? null;
    },

    saveRevisions(next) {
      const normalized = normalizeRevisions(next);
      writeVerified(
        revisionsKey(),
        JSON.stringify(normalized),
        deserializeRevisions,
        normalized,
        "Falha ao confirmar a gravação das revisões."
      );
      return normalized;
    },

    mergeRevisions(next) {
      const current = deserializeRevisions(localStorage.getItem(revisionsKey()));
      const merged = mergeRevisions(current, next);
      writeVerified(
        revisionsKey(),
        JSON.stringify(merged),
        deserializeRevisions,
        merged,
        "Falha ao confirmar a gravação das revisões."
      );
      return merged;
    },

    setRevision(table, id, revision) {
      if (!SYNC_TABLES.includes(table) || !id) return;
      const revisions = deserializeRevisions(localStorage.getItem(revisionsKey()));
      const parsed = Number(revision);
      if (!Number.isInteger(parsed) || parsed < 1) return;
      revisions[table][id] = parsed;
      const normalized = normalizeRevisions(revisions);
      writeVerified(
        revisionsKey(),
        JSON.stringify(normalized),
        deserializeRevisions,
        normalized,
        "Falha ao confirmar a gravação das revisões."
      );
    },

    clearRevisions() {
      localStorage.removeItem(revisionsKey());
    },

    getConflicts() {
      return deserializeConflicts(localStorage.getItem(conflictsKey()));
    },

    countConflicts() {
      return deserializeConflicts(localStorage.getItem(conflictsKey())).items.length;
    },

    saveConflicts(next) {
      const normalized = normalizeConflicts(next);
      writeVerified(
        conflictsKey(),
        JSON.stringify(normalized),
        deserializeConflicts,
        normalized,
        "Falha ao confirmar a gravação dos conflitos."
      );
      return normalized;
    },

    addConflict(item) {
      const current = deserializeConflicts(localStorage.getItem(conflictsKey()));
      const merged = mergeConflicts(current, {
        version: current.version,
        items: [item],
      });
      writeVerified(
        conflictsKey(),
        JSON.stringify(merged),
        deserializeConflicts,
        merged,
        "Falha ao confirmar a gravação dos conflitos."
      );
      return merged;
    },

    clearConflicts() {
      localStorage.removeItem(conflictsKey());
    },

    getSyncCursors() {
      return deserializeCursors(localStorage.getItem(lastSyncKey()));
    },

    saveSyncCursor(table, value) {
      if (!SYNC_TABLES.includes(table)) return;
      persistCursors({ [table]: value });
    },

    saveSyncCursors(next) {
      persistCursors(next);
    },

    getLastSync() {
      return latestCursor(deserializeCursors(localStorage.getItem(lastSyncKey())));
    },

    saveLastSync(value) {
      const cursor = normalizeCursor(value);
      if (!cursor) return;
      const cursors = Object.fromEntries(SYNC_TABLES.map(table => [table, cursor]));
      localStorage.setItem(lastSyncKey(), serializeCursors(cursors));
    },

    clearLastSync() {
      localStorage.removeItem(lastSyncKey());
    },

    export() {
      return serializeData(load(), 2);
    },

    import(json) {
      try {
        const parsed = normalizeData(JSON.parse(json));
        if (!parsed) return false;
        data = persistData(parsed);
        return true;
      } catch {
        data = null;
        return false;
      }
    },
  };
}
