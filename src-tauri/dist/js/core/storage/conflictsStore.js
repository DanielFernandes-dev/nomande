// Store do log de conflitos por conta. A versão local continua em
// `nomande.data`; o remoto fica aqui para resolução explícita posterior.

import { mergeConflicts, normalizeConflicts } from "./model.js";
import { deserializeConflicts } from "./state.js";
import { writeVerified } from "./verified.js";

export function createConflictsStore(ctx) {
  function read() {
    return deserializeConflicts(localStorage.getItem(ctx.conflictsKey()));
  }

  function write(normalized) {
    writeVerified(
      ctx.conflictsKey(),
      JSON.stringify(normalized),
      deserializeConflicts,
      normalized,
      "Falha ao confirmar a gravação dos conflitos."
    );
    return normalized;
  }

  return {
    getConflicts() {
      return read();
    },

    countConflicts() {
      return read().items.length;
    },

    saveConflicts(next) {
      return write(normalizeConflicts(next));
    },

    addConflict(item) {
      const current = read();
      return write(
        mergeConflicts(current, {
          version: current.version,
          items: [item],
        })
      );
    },

    clearConflicts() {
      localStorage.removeItem(ctx.conflictsKey());
    },
  };
}
