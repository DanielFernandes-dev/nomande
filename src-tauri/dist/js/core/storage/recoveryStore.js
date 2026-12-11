// Área de recuperação isolada por conta. Preserva dados, outbox, revisões e
// conflitos antes do logout e devolve ao namespace no próximo login da mesma
// conta. O pacote nunca fica disponível para outra conta.

import {
  defaultData,
  mergeConflicts,
  mergeData,
  mergeOutbox,
  mergeRevisions,
  normalizeConflicts,
  normalizeData,
  normalizeOutbox,
  normalizeRevisions,
} from "./model.js";
import { RECOVERY_VERSION, recoveryKey } from "./keys.js";
import { deserializeData, deserializeOutbox, serializeData } from "./serializer.js";
import { deserializeConflicts, deserializeRevisions } from "./state.js";

export function createRecoveryStore(ctx, { flags }) {
  function load(ns = ctx.namespace) {
    if (!ns) return null;

    try {
      const parsed = JSON.parse(localStorage.getItem(recoveryKey(ns)));
      if (!parsed || typeof parsed !== "object" || parsed.version !== RECOVERY_VERSION) {
        return null;
      }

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
        importPending: parsed.importPending === true,
        savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : null,
      };
    } catch {
      return null;
    }
  }

  return {
    // Preserva dados e operações pendentes antes do logout. A área é isolada
    // por uid e só é restaurada ao entrar novamente na mesma conta.
    saveRecovery(ns = ctx.namespace) {
      if (!ns) return false;

      const outbox = deserializeOutbox(localStorage.getItem(ctx.outboxKey(ns)));
      const data =
        deserializeData(localStorage.getItem(ctx.dataKey(ns))) || defaultData();
      const revisions = deserializeRevisions(
        localStorage.getItem(ctx.revisionsKey(ns))
      );
      const conflicts = deserializeConflicts(
        localStorage.getItem(ctx.conflictsKey(ns))
      );

      // Sem operação pendente e sem conflito não há nada a recuperar: o logout
      // pode limpar o cache normalmente.
      if (
        Object.keys(outbox.operations).length === 0 &&
        conflicts.items.length === 0
      ) {
        return false;
      }

      const previous = load(ns);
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
        importPending:
          (previous?.importPending || false) || flags.hasImportPending(ns),
      };

      try {
        localStorage.setItem(recoveryKey(ns), JSON.stringify(payload));
        return true;
      } catch (error) {
        console.error("Falha ao preservar pendências:", error);
        return false;
      }
    },

    hasRecovery(ns = ctx.namespace) {
      return Boolean(ns && localStorage.getItem(recoveryKey(ns)));
    },

    readRecovery(ns = ctx.namespace) {
      return load(ns);
    },

    restoreRecovery(ns = ctx.namespace) {
      if (!ns) return false;

      const recovery = load(ns);
      if (!recovery) return false;

      try {
        localStorage.setItem(ctx.dataKey(ns), serializeData(recovery.data));
        localStorage.setItem(ctx.outboxKey(ns), JSON.stringify(recovery.outbox));
        if (
          Object.keys(recovery.revisions).some(
            table => Object.keys(recovery.revisions[table]).length > 0
          )
        ) {
          localStorage.setItem(
            ctx.revisionsKey(ns),
            JSON.stringify(recovery.revisions)
          );
        }
        if (recovery.conflicts.items.length > 0) {
          localStorage.setItem(
            ctx.conflictsKey(ns),
            JSON.stringify(recovery.conflicts)
          );
        }
        if (recovery.importPending) flags.markImportPending(ns);
        localStorage.removeItem(recoveryKey(ns));
        if (ns === ctx.namespace) ctx.cache = null;
        return true;
      } catch (error) {
        console.error("Falha ao restaurar pendências:", error);
        return false;
      }
    },

    clearRecovery(ns = ctx.namespace) {
      if (!ns) return;
      localStorage.removeItem(recoveryKey(ns));
    },
  };
}
