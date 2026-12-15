import { uid } from "./dom.js";
import { countOutbox } from "./storage/model.js";
import { createPullService } from "./sync/pullService.js";
import { createPushService } from "./sync/pushService.js";
import { createSupabaseRemote } from "./sync/remoteAdapter.js";
import { createRetryManager } from "./sync/retryManager.js";

export { createSupabaseRemote };

const TABLES = ["chats", "messages", "tags", "pinned_messages"];
const DEBOUNCE_MS = 1200;

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function findRow(data, table, recordId) {
  if (table === "chats") {
    const row = data.chats.find(item => item.id === recordId);
    return row ? { row } : null;
  }

  for (const [chatId, list] of Object.entries(data[table] || {})) {
    const row = list.find(item => item.id === recordId);
    if (row) return { row, chatId };
  }

  return null;
}

function rowPayload(table, found) {
  if (!found) return null;
  if (table === "chats") return clone(found.row);
  return clone({ ...found.row, chat_id: found.chatId });
}

function safeNotify(callback, message) {
  try {
    callback();
  } catch (error) {
    console.error(message, error);
  }
}

export function createSync({
  remote = null,
  storage,
  getUserId = () => storage.getNamespace(),
  intervalMs = 30_000,
  onStatus = () => {},
  onApplied = () => {},
}) {
  const listeners = new Set();
  let status = {
    state: remote ? "idle" : "local",
    lastSync: null,
    pending: 0,
    conflicts: 0,
    error: null,
  };
  let flushing = false;
  let pendingFlush = false;
  let generation = 0;
  let stopped = false;
  let started = false;
  let debounceTimer = null;
  let interval = null;
  let activeController = null;
  const pushService = createPushService({ remote, tables: TABLES });
  const pullService = createPullService({
    remote,
    storage,
    tables: TABLES,
    onApplied: () => {
      refreshLastSync();
      // Callback de UI: não pode derrubar o ciclo de sync se falhar.
      safeNotify(onApplied, "Falha ao atualizar a interface após o pull:");
    },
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
    return countOutbox(storage.getOutbox());
  }

  function countConflicts() {
    return storage.countConflicts();
  }

  function refreshPending() {
    setStatus({ pending: countPending(), conflicts: countConflicts() });
  }

  function refreshLastSync() {
    setStatus({ lastSync: storage.getLastSync() });
  }

  function canSync() {
    return Boolean(!stopped && remote && storage.getNamespace());
  }

  // Remove operações por id. A compactação sempre gera um id novo, então uma
  // confirmação antiga nunca apaga a edição mais recente do mesmo registro.
  function removeOperations(ids) {
    if (ids.length === 0) return;
    const current = storage.getOutbox();
    let changed = false;

    ids.forEach(id => {
      if (current.operations[id]) {
        delete current.operations[id];
        changed = true;
      }
    });

    if (changed) storage.saveOutbox(current);
  }

  // Uma edição feita durante o envio nasceu da mesma base que acabou de ser
  // confirmada. Avançar a base evita um conflito falso no próximo ciclo.
  function advancePendingBases(table, recordId, fromRevision, toRevision) {
    if (toRevision === null || toRevision === undefined) return;

    const outbox = storage.getOutbox();
    let changed = false;

    Object.values(outbox.operations).forEach(operation => {
      if (
        operation.table === table &&
        operation.recordId === recordId &&
        operation.baseRevision === fromRevision
      ) {
        operation.baseRevision = toRevision;
        if (operation.type === "upsert") operation.type = "update";
        changed = true;
      }
    });

    if (changed) storage.saveOutbox(outbox);
  }

  function applyPushResult(result) {
    const appliedIds = [];

    (result.applied || []).forEach(item => {
      appliedIds.push(item.opId);
      const revision = Number(item.row?.revision);
      if (Number.isInteger(revision) && revision >= 1) {
        storage.setRevision(item.table, item.recordId, revision);
        advancePendingBases(
          item.table,
          item.recordId,
          item.baseRevision ?? null,
          revision
        );
      }
    });

    (result.skipped || []).forEach(item => appliedIds.push(item.opId));
    removeOperations(appliedIds);

    (result.conflicts || []).forEach(item => {
      // A versão local continua ativa; só a operação conflitante sai da
      // outbox, para não entrar em retry infinito. Uma edição feita depois
      // dela continua pendente e passa a usar a revisão remota como base.
      const current = storage.getOutbox();
      let changed = false;
      const remoteRevision = Number(item.remote?.revision);
      const hasRemoteRevision =
        Number.isInteger(remoteRevision) && remoteRevision >= 1;

      Object.values(current.operations).forEach(operation => {
        if (
          operation.table !== item.table ||
          operation.recordId !== item.recordId
        ) {
          return;
        }

        if (!item.opId || operation.id === item.opId) {
          delete current.operations[operation.id];
          changed = true;
          return;
        }

        if (hasRemoteRevision) {
          operation.baseRevision = remoteRevision;
          if (operation.type === "upsert") operation.type = "update";
          changed = true;
        }
      });
      if (changed) storage.saveOutbox(current);
      if (hasRemoteRevision) {
        storage.setRevision(item.table, item.recordId, remoteRevision);
      }

      const data = storage.getAll();
      const local = rowPayload(item.table, findRow(data, item.table, item.recordId));

      storage.addConflict({
        id: `cf-${uid()}`,
        table: item.table,
        recordId: item.recordId,
        reason: item.reason || "revision",
        local: local || item.local || null,
        remote: item.remote || null,
        baseRevision: item.baseRevision ?? null,
        at: new Date().toISOString(),
      });
    });
  }

  function record(table, op, recordId, at = new Date().toISOString()) {
    if (!canSync() || !recordId || !TABLES.includes(table)) return;

    const data = storage.getAll();
    const found = findRow(data, table, recordId);
    const baseRevision = storage.getRevision(table, recordId);
    const outbox = storage.getOutbox();

    Object.values(outbox.operations).forEach(operation => {
      if (operation.table === table && operation.recordId === recordId) {
        delete outbox.operations[operation.id];
      }
    });

    const id = `op-${uid()}`;
    const type =
      op === "delete" ? "delete" : baseRevision === null ? "upsert" : "update";

    outbox.operations[id] = {
      id,
      table,
      recordId,
      type,
      payload: rowPayload(table, found),
      baseRevision,
      at,
    };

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

  const retryManager = createRetryManager({
    canRetry: () => canSync(),
    onRetry: () => flush(),
  });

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
      setStatus({ state: "offline", pending: countPending(), conflicts: countConflicts() });
      return status;
    }

    retryManager.clear();

    const myGeneration = generation;
    const namespace = storage.getNamespace();
    const isCurrent = () =>
      !stopped && generation === myGeneration && storage.getNamespace() === namespace;
    const controller =
      typeof AbortController !== "undefined" ? new AbortController() : null;
    const signal = controller?.signal;

    activeController = controller;
    flushing = true;
    setStatus({ state: "syncing", error: null });

    try {
      const reconciliation = await reconcileImportedRows(isCurrent, signal);
      if (!isCurrent()) return status;
      if (reconciliation === "incomplete") {
        setStatus({
          state: "error",
          error: "A importação ainda não pôde ser reconciliada com a nuvem.",
          pending: countPending(),
          conflicts: countConflicts(),
        });
        retryManager.schedule();
        return status;
      }

      const snapshot = clone(storage.getOutbox());
      const userId = getUserId();

      if (!pullOnly) {
        const result = await pushService.pushOutbox(snapshot, {
          userId,
          signal,
          data: storage.getAll(),
        });
        if (!isCurrent()) return status;
        applyPushResult(result);
        refreshPending();
        if (result.error) throw result.error;
      }

      const pulled = await pullService.pullAll(isCurrent, signal);
      if (!pulled.applied) return status;

      // O teto de páginas foi atingido: agenda outro ciclo em vez de fingir
      // que a tabela terminou.
      if (pulled.more) pendingFlush = true;

      retryManager.reset();
      setStatus({
        state: "idle",
        pending: countPending(),
        conflicts: countConflicts(),
        error: null,
      });
      refreshLastSync();
    } catch (error) {
      if (signal?.aborted || !isCurrent()) {
        // Logout/troca de conta: não registra erro nem descarta a outbox.
        return status;
      }
      setStatus({
        state: "error",
        error: error?.message || String(error),
        pending: countPending(),
        conflicts: countConflicts(),
      });
      retryManager.schedule();
    } finally {
      if (activeController === controller) activeController = null;
      flushing = false;
      const shouldRerun = pendingFlush && canSync() && status.state !== "error";
      pendingFlush = false;
      if (shouldRerun) {
        setTimeout(() => flush(), 0);
      }
    }

    return status;
  }

  function enqueueRecord(outbox, table, recordId, payload, at, baseRevision) {
    const id = `op-${uid()}`;
    outbox.operations[id] = {
      id,
      table,
      recordId,
      type: baseRevision === null ? "upsert" : "update",
      payload,
      baseRevision,
      at,
    };
  }

  function enqueueAll() {
    if (!canSync()) return;

    const data = storage.getAll();
    const outbox = storage.getOutbox();

    // Preserva exclusões pendentes e reconstrui as demais a partir do estado
    // atual. A compactação por registro é feita ao gravar.
    Object.values(outbox.operations).forEach(operation => {
      if (operation.type !== "delete") delete outbox.operations[operation.id];
    });

    data.chats.forEach(chat => {
      enqueueRecord(
        outbox,
        "chats",
        chat.id,
        clone(chat),
        chat.updated_at,
        storage.getRevision("chats", chat.id)
      );
    });

    Object.entries(data.messages).forEach(([chatId, list]) => {
      list.forEach(message => {
        enqueueRecord(
          outbox,
          "messages",
          message.id,
          clone({ ...message, chat_id: chatId }),
          message.updated_at,
          storage.getRevision("messages", message.id)
        );
      });
    });

    Object.entries(data.tags).forEach(([chatId, list]) => {
      list.forEach(tag => {
        enqueueRecord(
          outbox,
          "tags",
          tag.id,
          clone({ ...tag, chat_id: chatId }),
          tag.updated_at,
          storage.getRevision("tags", tag.id)
        );
      });
    });

    Object.entries(data.pinned_messages || {}).forEach(([chatId, list]) => {
      list.forEach(pin => {
        enqueueRecord(
          outbox,
          "pinned_messages",
          pin.id,
          clone({ ...pin, chat_id: chatId }),
          pin.updated_at,
          storage.getRevision("pinned_messages", pin.id)
        );
      });
    });

    storage.saveOutbox(outbox);
    refreshPending();
    schedule();
  }

  // Depois de uma importação, o backup é a fonte autoritativa da conta. Antes
  // do próximo push, registra como exclusão tudo o que existe só no servidor,
  // para que o pull não ressuscite essas linhas no estado local.
  async function reconcileImportedRows(isCurrent, signal) {
    if (!storage.hasImportPending()) return "none";

    const collected = await pullService.collectAll(signal);
    if (!isCurrent()) return "stale";
    if (!collected.complete) return "incomplete";

    const data = storage.getAll();
    const local = {
      chats: new Set(data.chats.map(chat => chat.id)),
      messages: new Set(
        Object.values(data.messages).flat().map(message => message.id)
      ),
      tags: new Set(Object.values(data.tags).flat().map(tag => tag.id)),
      pinned_messages: new Set(
        Object.values(data.pinned_messages || {}).flat().map(pin => pin.id)
      ),
    };

    const outbox = storage.getOutbox();
    const existing = new Set(
      Object.values(outbox.operations).map(
        operation => `${operation.table}:${operation.recordId}`
      )
    );
    const now = new Date().toISOString();
    let changed = false;

    TABLES.forEach(table => {
      (collected.rows[table] || []).forEach(row => {
        if (!row || typeof row.id !== "string" || !row.id) return;
        if (row.deleted_at) return;
        if (local[table].has(row.id)) return;
        if (existing.has(`${table}:${row.id}`)) return;

        const revision = Number(row.revision);
        const baseRevision =
          Number.isInteger(revision) && revision >= 1 ? revision : null;
        const id = `op-${uid()}`;

        outbox.operations[id] = {
          id,
          table,
          recordId: row.id,
          type: "delete",
          payload: row,
          baseRevision,
          at: now,
        };
        existing.add(`${table}:${row.id}`);
        changed = true;
      });
    });

    if (changed) {
      storage.saveOutbox(outbox);
      refreshPending();
    }

    storage.clearImportPending();
    return "done";
  }

  function handleImport() {
    if (!canSync()) return false;

    enqueueAll();
    storage.markImportPending();
    schedule();
    return true;
  }

  function handleOnline() {
    setStatus({ state: "idle" });
    flush();
  }

  function handleOffline() {
    setStatus({ state: "offline", pending: countPending(), conflicts: countConflicts() });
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
    if (activeController) activeController.abort();
    activeController = null;
    if (debounceTimer) clearTimeout(debounceTimer);
    retryManager.clear();
    if (interval) clearInterval(interval);
    debounceTimer = null;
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
    handleImport,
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
        conflicts: countConflicts(),
        lastSync: storage.getLastSync(),
      };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
