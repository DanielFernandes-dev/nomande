import { createPullService } from "./sync/pullService.js";
import { createPushService } from "./sync/pushService.js";
import { createSupabaseRemote } from "./sync/remoteAdapter.js";

export { createSupabaseRemote };

const TABLES = ["chats", "messages", "tags"];
const DEBOUNCE_MS = 1200;
const MAX_RETRY_MS = 60_000;

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function createSync({
  remote = null,
  storage,
  getUserId = () => storage.getNamespace(),
  intervalMs = 30_000,
  onStatus = () => {},
}) {
  const listeners = new Set();
  let status = {
    state: remote ? "idle" : "local",
    lastSync: null,
    pending: 0,
    error: null,
  };
  let flushing = false;
  let pendingFlush = false;
  let generation = 0;
  let stopped = false;
  let started = false;
  let debounceTimer = null;
  let retryTimer = null;
  let retryDelay = 2000;
  let interval = null;
  const pushService = createPushService({ remote, tables: TABLES });
  const pullService = createPullService({
    remote,
    storage,
    tables: TABLES,
    onApplied: () => refreshLastSync(),
  });

  function notify() {
    onStatus(status);
    listeners.forEach(listener => {
      try {
        listener(status);
      } catch {
        // Um listener com erro não pode derrubar a sincronização.
      }
    });
  }

  function setStatus(patch) {
    status = { ...status, ...patch };
    notify();
  }

  function countPending() {
    const outbox = storage.getOutbox();
    return TABLES.reduce((sum, table) => sum + Object.keys(outbox[table] || {}).length, 0);
  }

  function refreshPending() {
    setStatus({ pending: countPending() });
  }

  function refreshLastSync() {
    setStatus({ lastSync: storage.getLastSync() });
  }

  function canSync() {
    return Boolean(!stopped && remote && storage.getNamespace());
  }

  function record(table, op, id, at = new Date().toISOString()) {
    if (!canSync() || !id) return;

    const outbox = storage.getOutbox();
    if (!outbox[table]) outbox[table] = {};
    outbox[table][id] = { op, at };
    storage.saveOutbox(outbox);
    refreshPending();
    schedule();
  }

  function schedule() {
    if (!canSync()) return;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      flush();
    }, DEBOUNCE_MS);
  }

  function scheduleRetry() {
    if (!canSync()) return;
    if (retryTimer) clearTimeout(retryTimer);

    retryTimer = setTimeout(() => {
      retryTimer = null;
      flush();
    }, retryDelay);

    retryDelay = Math.min(retryDelay * 2, MAX_RETRY_MS);
  }

  function clearSyncedEntries(snapshot) {
    const current = storage.getOutbox();

    TABLES.forEach(table => {
      const source = snapshot[table] || {};
      Object.entries(source).forEach(([id, entry]) => {
        const now = current[table]?.[id];
        if (now && now.at === entry.at && now.op === entry.op) {
          delete current[table][id];
        }
      });

      if (current[table] && Object.keys(current[table]).length === 0) {
        delete current[table];
      }
    });

    storage.saveOutbox(current);
  }

  async function flush({ pullOnly = false } = {}) {
    if (!canSync()) {
      return status;
    }

    if (flushing) {
      // Não descarta o pedido: roda de novo assim que o ciclo atual terminar.
      pendingFlush = true;
      return status;
    }

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setStatus({ state: "offline", pending: countPending() });
      return status;
    }

    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }

    const myGeneration = generation;
    const namespace = storage.getNamespace();
    const isCurrent = () =>
      !stopped && generation === myGeneration && storage.getNamespace() === namespace;

    flushing = true;
    setStatus({ state: "syncing", error: null });

    try {
      const snapshot = clone(storage.getOutbox());
      const data = storage.getAll();
      const userId = getUserId();

      if (!pullOnly) {
        await pushService.pushOutbox(snapshot, data, userId);
        if (!isCurrent()) return status;
      }

      const pulled = await pullService.pullAll(isCurrent);
      if (!pulled.applied) return status;

      if (!pullOnly) {
        if (!isCurrent()) return status;
        clearSyncedEntries(snapshot);
      }

      // O teto de páginas foi atingido: agenda outro ciclo em vez de fingir
      // que a tabela terminou.
      if (pulled.more) pendingFlush = true;

      retryDelay = 2000;
      setStatus({ state: "idle", pending: countPending(), error: null });
      refreshLastSync();
    } catch (error) {
      setStatus({
        state: "error",
        error: error?.message || String(error),
        pending: countPending(),
      });
      scheduleRetry();
    } finally {
      flushing = false;
      const shouldRerun = pendingFlush && canSync() && status.state !== "error";
      pendingFlush = false;
      if (shouldRerun) {
        setTimeout(() => flush(), 0);
      }
    }

    return status;
  }

  function enqueueAll() {
    if (!canSync()) return;

    const data = storage.getAll();
    const outbox = storage.getOutbox();
    const chatIds = new Set(data.chats.map(chat => chat.id));

    data.chats.forEach(chat => {
      if (!outbox.chats) outbox.chats = {};
      outbox.chats[chat.id] = { op: "upsert", at: chat.updated_at };
    });

    Object.entries(data.messages).forEach(([chatId, list]) => {
      if (!chatIds.has(chatId)) return;
      if (!outbox.messages) outbox.messages = {};
      list.forEach(message => {
        outbox.messages[message.id] = { op: "upsert", at: message.updated_at };
      });
    });

    Object.entries(data.tags).forEach(([chatId, list]) => {
      if (!chatIds.has(chatId)) return;
      if (!outbox.tags) outbox.tags = {};
      list.forEach(tag => {
        outbox.tags[tag.id] = { op: "upsert", at: tag.updated_at };
      });
    });

    storage.saveOutbox(outbox);
    refreshPending();
    schedule();
  }

  function handleOnline() {
    setStatus({ state: "idle" });
    flush();
  }

  function handleOffline() {
    setStatus({ state: "offline", pending: countPending() });
  }

  function handleVisibility() {
    if (typeof document !== "undefined" && document.visibilityState === "visible") {
      flush();
    }
  }

  function start() {
    if (started) return;
    started = true;
    stopped = false;

    if (typeof window !== "undefined") {
      window.addEventListener("online", handleOnline);
      window.addEventListener("offline", handleOffline);
    }
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibility);
    }

    refreshPending();
    refreshLastSync();

    if (remote) {
      interval = setInterval(() => flush(), intervalMs);
      flush();
    }
  }

  function stop() {
    started = false;
    stopped = true;
    // Invalida qualquer flush em voo: ele não pode gravar no próximo namespace.
    generation += 1;
    pendingFlush = false;
    if (debounceTimer) clearTimeout(debounceTimer);
    if (retryTimer) clearTimeout(retryTimer);
    if (interval) clearInterval(interval);
    debounceTimer = null;
    retryTimer = null;
    interval = null;

    if (typeof window !== "undefined") {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    }
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", handleVisibility);
    }
  }

  return {
    record,
    flush,
    pullNow: () => flush({ pullOnly: true }),
    enqueueAll,
    resetCursor() {
      storage.clearLastSync();
      status = { ...status, lastSync: null };
      notify();
    },
    start,
    stop,
    schedule,
    getStatus() {
      return {
        ...status,
        pending: countPending(),
        lastSync: storage.getLastSync(),
      };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
