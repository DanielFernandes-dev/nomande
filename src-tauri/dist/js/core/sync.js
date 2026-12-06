const TABLES = ["chats", "messages", "tags"];
const PAGE_SIZE = 1000;
const MAX_PAGES = 50;
const EPOCH = "1970-01-01T00:00:00.000Z";
const PULL_OVERLAP_MS = 10_000;
const DEBOUNCE_MS = 1200;
const MAX_RETRY_MS = 60_000;

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function isNewer(candidate, current) {
  if (!current) return true;
  const a = Date.parse(candidate);
  const b = Date.parse(current);
  if (Number.isNaN(a)) return false;
  if (Number.isNaN(b)) return true;
  return a > b;
}

function cursorWithOverlap(cursor) {
  const value = typeof cursor === "string" ? cursor : cursor?.updated_at;
  const parsed = value ? Date.parse(value) : NaN;
  if (Number.isNaN(parsed)) return { updated_at: EPOCH, id: null };

  // A sobreposição reabre a janela: o `id` do cursor antigo não vale mais como
  // desempate, então o primeiro pull da rodada usa só `updated_at`.
  return { updated_at: new Date(parsed - PULL_OVERLAP_MS).toISOString(), id: null };
}

// Valores em filtros `or` do PostgREST precisam de aspas quando contêm
// vírgulas, parênteses ou outros caracteres reservados.
function quoted(value) {
  return `"${String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export function createSupabaseRemote(client) {
  return {
    async push(table, rows) {
      const { error } = await client.from(table).upsert(rows, { onConflict: "id" });
      if (error) throw error;
    },

    async tombstone(table, ids, now) {
      const { error } = await client
        .from(table)
        .update({ deleted_at: now, updated_at: now })
        .in("id", ids);
      if (error) throw error;
    },

    async pull(table, cursor) {
      let query = client.from(table).select("*");

      if (cursor?.id && cursor?.updated_at) {
        // Cursor composto: a próxima página começa depois de (updated_at, id).
        // Isso evita pular linhas que compartilham o mesmo timestamp.
        const at = quoted(cursor.updated_at);
        const id = quoted(cursor.id);
        query = query.or(
          `updated_at.gt.${at},and(updated_at.eq.${at},id.gt.${id})`
        );
      } else if (cursor?.updated_at) {
        query = query.gt("updated_at", cursor.updated_at);
      }

      const { data, error } = await query
        .order("updated_at", { ascending: true })
        .order("id", { ascending: true })
        .limit(PAGE_SIZE);
      if (error) throw error;
      return data || [];
    },
  };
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

  function indexLocal(data) {
    const messages = new Map();
    const tags = new Map();

    Object.entries(data.messages || {}).forEach(([chatId, list]) => {
      list.forEach(row => messages.set(row.id, { row, chatId }));
    });

    Object.entries(data.tags || {}).forEach(([chatId, list]) => {
      list.forEach(row => tags.set(row.id, { row, chatId }));
    });

    return {
      chats: new Map(data.chats.map(row => [row.id, { row }])),
      messages,
      tags,
    };
  }

  function toRemote(table, entry, userId) {
    if (!entry) return null;
    const { row } = entry;

    if (table === "chats") {
      return {
        id: row.id,
        user_id: userId,
        name: row.name,
        created_at: row.created_at,
        updated_at: row.updated_at,
      };
    }

    if (table === "messages") {
      return {
        id: row.id,
        user_id: userId,
        chat_id: entry.chatId,
        content: row.content,
        is_own: row.is_own !== false,
        created_at: row.created_at,
        updated_at: row.updated_at,
      };
    }

    // Não enviamos deleted_at: em um upsert existente, omitir a coluna
    // preserva o tombstone remoto em vez de ressuscitá-lo com null.
    return {
      id: row.id,
      user_id: userId,
      chat_id: entry.chatId,
      name: row.name,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }

  async function pushOutbox(snapshot, data, userId) {
    const index = indexLocal(data);
    const now = new Date().toISOString();

    for (const table of TABLES) {
      const entries = Object.entries(snapshot[table] || {});
      if (entries.length === 0) continue;

      const upserts = [];
      const deletes = [];

      for (const [id, entry] of entries) {
        if (entry.op === "delete") {
          deletes.push(id);
          continue;
        }

        const local = index[table].get(id);
        if (table !== "chats" && local && !index.chats.has(local.chatId)) {
          // Órfãos de importação não têm conversa para satisfazer a FK no servidor.
          continue;
        }

        const row = toRemote(table, local, userId);
        if (row) upserts.push(row);
      }

      if (upserts.length > 0) await remote.push(table, upserts);
      if (deletes.length > 0) await remote.tombstone(table, deletes, now);
    }
  }

  function mergeChats(data, rows) {
    const byId = new Map(data.chats.map(chat => [chat.id, chat]));

    rows.forEach(row => {
      if (row.deleted_at) {
        byId.delete(row.id);
        delete data.messages[row.id];
        delete data.tags[row.id];
        return;
      }

      const clean = {
        id: row.id,
        name: row.name,
        created_at: row.created_at,
        updated_at: row.updated_at,
      };

      const existing = byId.get(row.id);
      if (!existing || isNewer(clean.updated_at, existing.updated_at)) {
        byId.set(row.id, clean);
      }
    });

    data.chats = [...byId.values()];
  }

  function mergeList(data, table, rows) {
    const chatIds = new Set(data.chats.map(chat => chat.id));

    rows.forEach(row => {
      if (!chatIds.has(row.chat_id)) return;

      const list = data[table][row.chat_id] || (data[table][row.chat_id] = []);
      const index = list.findIndex(item => item.id === row.id);

      if (row.deleted_at) {
        if (index >= 0) list.splice(index, 1);
        return;
      }

      const clean =
        table === "messages"
          ? {
              id: row.id,
              content: row.content,
              is_own: row.is_own !== false,
              created_at: row.created_at,
              updated_at: row.updated_at,
            }
          : {
              id: row.id,
              name: row.name,
              created_at: row.created_at,
              updated_at: row.updated_at,
            };

      if (index < 0) list.push(clean);
      else if (isNewer(clean.updated_at, list[index].updated_at)) list[index] = clean;
    });

    Object.values(data[table]).forEach(list => {
      list.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
    });
  }

  async function pullTable(table, cursor) {
    let rows = [];
    let nextCursor = cursor;
    let complete = true;

    for (let page = 0; page < MAX_PAGES; page += 1) {
      const batch = await remote.pull(table, nextCursor);
      if (!batch.length) {
        complete = true;
        break;
      }

      rows = rows.concat(batch);
      const last = batch[batch.length - 1];
      nextCursor = {
        updated_at: last.updated_at,
        id: typeof last.id === "string" && last.id ? last.id : null,
      };

      if (batch.length < PAGE_SIZE) {
        complete = true;
        break;
      }

      // Chegou ao teto com a última página cheia: existem mais linhas.
      if (page === MAX_PAGES - 1) complete = false;
    }

    return { rows, cursor: nextCursor, complete };
  }

  async function pullAll(isCurrent) {
    const data = clone(storage.getAll());
    const cursors = storage.getSyncCursors();
    const nextCursors = {};
    let more = false;

    for (const table of TABLES) {
      const { rows, cursor, complete } = await pullTable(
        table,
        cursorWithOverlap(cursors[table])
      );

      // A conta pode ter sido trocada durante a paginação. Nenhuma escrita
      // local pode acontecer depois disso.
      if (!isCurrent()) return { applied: false, more: false };

      if (!complete) more = true;
      if (rows.length === 0) continue;

      if (table === "chats") mergeChats(data, rows);
      else mergeList(data, table, rows);

      if (cursor?.updated_at) nextCursors[table] = cursor;
    }

    if (!isCurrent()) return { applied: false, more: false };

    // Persiste os dados antes de avançar os cursores: se a gravação falhar,
    // o próximo pull refaz a mesma janela em vez de perder linhas.
    storage.replaceAll(data);
    Object.entries(nextCursors).forEach(([table, value]) => {
      storage.saveSyncCursor(table, value);
    });
    refreshLastSync();
    return { applied: true, more };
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
        await pushOutbox(snapshot, data, userId);
        if (!isCurrent()) return status;
      }

      const pulled = await pullAll(isCurrent);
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
