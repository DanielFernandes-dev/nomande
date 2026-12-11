// Estado compartilhado pela fachada de storage: namespace ativo e cache dos
// dados já carregados. Os stores recebem este contexto em vez de duplicar as
// regras de chave e invalidação.

import {
  CONFLICTS_KEY,
  DATA_KEY,
  LAST_SYNC_KEY,
  OUTBOX_KEY,
  REVISIONS_KEY,
  scopedKey,
} from "./keys.js";

export function createContext() {
  let namespace = null;
  let cache = null;

  return {
    get namespace() {
      return namespace;
    },

    set namespace(value) {
      namespace = value ? String(value) : null;
      cache = null;
    },

    get cache() {
      return cache;
    },

    set cache(value) {
      cache = value;
    },

    scoped(value) {
      return value ? String(value) : null;
    },

    dataKey(ns = namespace) {
      return scopedKey(DATA_KEY, ns);
    },

    outboxKey(ns = namespace) {
      return scopedKey(OUTBOX_KEY, ns);
    },

    lastSyncKey(ns = namespace) {
      return scopedKey(LAST_SYNC_KEY, ns);
    },

    revisionsKey(ns = namespace) {
      return scopedKey(REVISIONS_KEY, ns);
    },

    conflictsKey(ns = namespace) {
      return scopedKey(CONFLICTS_KEY, ns);
    },
  };
}
