// Store do mapa de revisões remotas por registro (fora de `nomande.data`).

import {
  SYNC_TABLES,
  mergeRevisions as mergeRevisionMaps,
  normalizeRevisions,
} from "./model.js";
import { deserializeRevisions } from "./state.js";
import { writeVerified } from "./verified.js";

export function createRevisionsStore(ctx) {
  function read() {
    return deserializeRevisions(localStorage.getItem(ctx.revisionsKey()));
  }

  function write(normalized) {
    writeVerified(
      ctx.revisionsKey(),
      JSON.stringify(normalized),
      deserializeRevisions,
      normalized,
      "Falha ao confirmar a gravação das revisões."
    );
    return normalized;
  }

  return {
    getRevisions() {
      return read();
    },

    getRevision(table, id) {
      return read()[table]?.[id] ?? null;
    },

    saveRevisions(next) {
      return write(normalizeRevisions(next));
    },

    mergeRevisions(next) {
      return write(mergeRevisionMaps(read(), next));
    },

    setRevision(table, id, revision) {
      if (!SYNC_TABLES.includes(table) || !id) return;
      const revisions = read();
      const parsed = Number(revision);
      if (!Number.isInteger(parsed) || parsed < 1) return;
      revisions[table][id] = parsed;
      write(normalizeRevisions(revisions));
    },

    clearRevisions() {
      localStorage.removeItem(ctx.revisionsKey());
    },
  };
}
