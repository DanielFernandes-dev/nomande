// Pull paginado e aplicação local. Persiste os dados antes de avançar os
// cursores, preserva registros com operação pendente e mantém o mapa de
// revisões do servidor.

import { cursorWithOverlap } from "./cursor.js";
import { mergeChats, mergeList } from "./mergeResolver.js";
import { PAGE_SIZE } from "./remoteAdapter.js";

const MAX_PAGES = 50;

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function createPullService({
  remote,
  storage,
  tables,
  onApplied = () => {},
}) {
  async function pullTable(table, cursor, signal) {
    let rows = [];
    let nextCursor = cursor;
    let complete = true;

    for (let page = 0; page < MAX_PAGES; page += 1) {
      const batch = await remote.pull(table, nextCursor, signal);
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

  function pendingContext() {
    const outbox = storage.getOutbox();
    const records = new Set();
    const chatsWithPendingChildren = new Set();
    let data = null;

    function localChatId(table, recordId) {
      if (!data) data = storage.getAll();
      for (const [chatId, list] of Object.entries(data[table] || {})) {
        if (list.some(row => row.id === recordId)) return chatId;
      }
      return null;
    }

    // Conflitos sem resolução também protegem o estado local: o pull não deve
    // sobrescrever a versão preservada enquanto o usuário não decidir.
    storage.getConflicts().items.forEach(item => {
      records.add(`${item.table}:${item.recordId}`);
      if (item.table === "chats") return;
      const chatId =
        item.local?.chat_id || item.remote?.chat_id ||
        localChatId(item.table, item.recordId);
      if (typeof chatId === "string" && chatId) {
        chatsWithPendingChildren.add(chatId);
      }
    });

    Object.values(outbox.operations).forEach(operation => {
      records.add(`${operation.table}:${operation.recordId}`);

      if (operation.table === "chats") return;
      const chatId =
        operation.payload?.chat_id ||
        localChatId(operation.table, operation.recordId);
      if (typeof chatId === "string" && chatId) {
        chatsWithPendingChildren.add(chatId);
      }
    });

    return {
      records,
      chatsWithPendingChildren,
    };
  }

  async function pullAll(isCurrent, signal) {
    const cursors = storage.getSyncCursors();
    const nextCursors = {};
    const changes = {};
    const revisions = Object.fromEntries(tables.map(table => [table, {}]));
    let more = false;

    for (const table of tables) {
      const { rows, cursor, complete } = await pullTable(
        table,
        cursorWithOverlap(cursors[table]),
        signal
      );

      // A conta pode ter sido trocada durante a paginação. Nenhuma escrita
      // local pode acontecer depois disso.
      if (!isCurrent()) return { applied: false, more: false };

      if (!complete) more = true;
      if (rows.length === 0) continue;

      changes[table] = rows;
      if (cursor?.updated_at) nextCursors[table] = cursor;

      rows.forEach(row => {
        const revision = Number(row.revision);
        if (
          Number.isInteger(revision) &&
          revision >= 1 &&
          typeof row.id === "string" &&
          row.id
        ) {
          revisions[table][row.id] = revision;
        }
      });
    }

    if (!isCurrent()) return { applied: false, more: false };

    // Relê o estado atual só agora: edições feitas enquanto o pull estava em
    // andamento precisam entrar no merge. O trecho abaixo é síncrono, então
    // nenhuma escrita local pode acontecer entre a leitura e a gravação.
    const data = clone(storage.getAll());
    const pending = pendingContext();
    const isPending = (table, id) => pending.records.has(`${table}:${id}`);
    const hasPendingChild = chatId => pending.chatsWithPendingChildren.has(chatId);

    for (const table of tables) {
      const rows = changes[table];
      if (!rows) continue;
      if (table === "chats") mergeChats(data, rows, isPending, hasPendingChild);
      else mergeList(data, table, rows, isPending);
    }

    // Persiste os dados antes de avançar os cursores: se a gravação falhar,
    // o próximo pull refaz a mesma janela em vez de perder linhas.
    const applied = storage.replaceAll(data);
    if (!applied) {
      throw new Error("Falha ao gravar os dados sincronizados.");
    }

    const hasRevisions = tables.some(
      table => Object.keys(revisions[table]).length > 0
    );
    if (hasRevisions) storage.mergeRevisions(revisions);

    if (Object.keys(nextCursors).length > 0) {
      storage.saveSyncCursors(nextCursors);
    }
    onApplied();
    return { applied: true, more };
  }

  // Leitura integral sem escrita: usada pela reconciliação de uma importação
  // autoritativa, que precisa saber quais registros existem só no servidor.
  async function collectAll(signal) {
    const rows = {};
    let complete = true;

    for (const table of tables) {
      const page = await pullTable(table, null, signal);
      rows[table] = page.rows;
      if (!page.complete) complete = false;
    }

    return { rows, complete };
  }

  return { pullTable, pullAll, collectAll };
}
