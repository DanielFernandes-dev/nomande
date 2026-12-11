// Flags operacionais por conta que não entram em `nomande.data` nem na outbox.

import { importPendingKey } from "./keys.js";

export function createFlagsStore(ctx) {
  return {
    hasImportPending(ns = ctx.namespace) {
      return Boolean(ns && localStorage.getItem(importPendingKey(ns)) === "pending");
    },

    markImportPending(ns = ctx.namespace) {
      if (!ns) return false;
      localStorage.setItem(importPendingKey(ns), "pending");
      return true;
    },

    clearImportPending(ns = ctx.namespace) {
      if (!ns) return;
      localStorage.removeItem(importPendingKey(ns));
    },
  };
}
