// Fachada do armazenamento local. Mantém a API pública usada pelas telas,
// ações e pelo motor de sync, mas delega cada responsabilidade aos stores:
// dados, outbox, revisões, conflitos, cursores, rascunhos, recuperação e
// migração. O formato em disco e as chaves continuam os mesmos.

import { defaultData, summarizeData } from "./storage/model.js";
import { createContext } from "./storage/context.js";
import { createDataStore } from "./storage/dataStore.js";
import { createOutboxStore } from "./storage/outboxStore.js";
import { createRevisionsStore } from "./storage/revisionsStore.js";
import { createConflictsStore } from "./storage/conflictsStore.js";
import { createCursorStore } from "./storage/cursorStore.js";
import { createDraftsStore } from "./storage/draftsStore.js";
import { createFlagsStore } from "./storage/flagsStore.js";
import { createRecoveryStore } from "./storage/recoveryStore.js";
import { createMigrationStore } from "./storage/migration.js";

export { summarizeData };
export { migrateLegacyKeys } from "./storage/migration.js";

export function emptyData() {
  return defaultData();
}

export function createStorage({ onWriteError = null } = {}) {
  const ctx = createContext();

  function reportWriteError(message, error) {
    console.error(message, error);
    if (typeof onWriteError === "function") {
      onWriteError(message, error);
    }
  }

  const data = createDataStore(ctx, { reportWriteError });
  const outbox = createOutboxStore(ctx);
  const revisions = createRevisionsStore(ctx);
  const conflicts = createConflictsStore(ctx);
  const cursors = createCursorStore(ctx);
  const drafts = createDraftsStore(ctx, { reportWriteError });
  const flags = createFlagsStore(ctx);
  const recovery = createRecoveryStore(ctx, { flags });
  const migration = createMigrationStore(ctx);

  return {
    setNamespace(next) {
      ctx.namespace = next;
    },

    getNamespace() {
      return ctx.namespace;
    },

    ...data,
    ...outbox,
    ...revisions,
    ...conflicts,
    ...cursors,
    ...drafts,
    ...flags,
    ...recovery,
    ...migration,
  };
}
