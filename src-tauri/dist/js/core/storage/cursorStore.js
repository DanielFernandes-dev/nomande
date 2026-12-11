// Store dos cursores de sincronização (por tabela, com sobreposição composta).

import { SYNC_TABLES, latestCursor, normalizeCursor } from "./model.js";
import { deserializeCursors, serializeCursors } from "./serializer.js";
import { writeVerified } from "./verified.js";

export function createCursorStore(ctx) {
  function persist(next) {
    const cursors = deserializeCursors(localStorage.getItem(ctx.lastSyncKey()));

    SYNC_TABLES.forEach(table => {
      if (!next || !(table in next)) return;
      const cursor = normalizeCursor(next[table]);
      if (cursor) cursors[table] = cursor;
      else delete cursors[table];
    });

    if (Object.keys(cursors).length === 0) {
      localStorage.removeItem(ctx.lastSyncKey());
      return;
    }

    writeVerified(
      ctx.lastSyncKey(),
      serializeCursors(cursors),
      deserializeCursors,
      cursors,
      "Falha ao confirmar a gravação dos cursores."
    );
  }

  return {
    getSyncCursors() {
      return deserializeCursors(localStorage.getItem(ctx.lastSyncKey()));
    },

    saveSyncCursor(table, value) {
      if (!SYNC_TABLES.includes(table)) return;
      persist({ [table]: value });
    },

    saveSyncCursors(next) {
      persist(next);
    },

    getLastSync() {
      return latestCursor(
        deserializeCursors(localStorage.getItem(ctx.lastSyncKey()))
      );
    },

    saveLastSync(value) {
      const cursor = normalizeCursor(value);
      if (!cursor) return;
      const cursors = Object.fromEntries(
        SYNC_TABLES.map(table => [table, cursor])
      );
      localStorage.setItem(ctx.lastSyncKey(), serializeCursors(cursors));
    },

    clearLastSync() {
      localStorage.removeItem(ctx.lastSyncKey());
    },
  };
}
