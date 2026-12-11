// Migração de chaves antigas e limpeza por conta.

import { defaultData, normalizeData } from "./model.js";
import {
  DATA_KEY,
  LEGACY_CHAT_KEY,
  draftsKey,
  importPendingKey,
  migrationKey,
} from "./keys.js";
import { deserializeData, serializeData } from "./serializer.js";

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

export function createMigrationStore(ctx) {
  return {
    markMigrationDone(ns = ctx.namespace) {
      if (!ns) return;
      localStorage.setItem(migrationKey(ns), "done");
    },

    isMigrationDone(ns = ctx.namespace) {
      return Boolean(ns && localStorage.getItem(migrationKey(ns)) === "done");
    },

    clearNamespace(ns = ctx.namespace) {
      if (!ns) return;
      localStorage.removeItem(ctx.dataKey(ns));
      localStorage.removeItem(ctx.outboxKey(ns));
      localStorage.removeItem(ctx.lastSyncKey(ns));
      localStorage.removeItem(ctx.revisionsKey(ns));
      localStorage.removeItem(ctx.conflictsKey(ns));
      localStorage.removeItem(draftsKey(ns));
      localStorage.removeItem(importPendingKey(ns));
      if (ns === ctx.namespace) ctx.cache = null;
    },
  };
}
