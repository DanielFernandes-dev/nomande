// Pull paginado e aplicação local. Persiste os dados antes de avançar os
// cursores e preserva a compatibilidade com cursores legados.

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
    const cursors = storage.getSyncCursors();
    const nextCursors = {};
    const changes = {};
    let more = false;

    for (const table of tables) {
      const { rows, cursor, complete } = await pullTable(
        table,
        cursorWithOverlap(cursors[table])
      );

      // A conta pode ter sido trocada durante a paginação. Nenhuma escrita
      // local pode acontecer depois disso.
      if (!isCurrent()) return { applied: false, more: false };

      if (!complete) more = true;
      if (rows.length === 0) continue;

      changes[table] = rows;
      if (cursor?.updated_at) nextCursors[table] = cursor;
    }

    if (!isCurrent()) return { applied: false, more: false };

    // Relê o estado atual só agora: edições feitas enquanto o pull estava em
    // andamento precisam entrar no merge. O trecho abaixo é síncrono, então
    // nenhuma escrita local pode acontecer entre a leitura e a gravação.
    const data = clone(storage.getAll());
    for (const table of tables) {
      const rows = changes[table];
      if (!rows) continue;
      if (table === "chats") mergeChats(data, rows);
      else mergeList(data, table, rows);
    }

    // Persiste os dados antes de avançar os cursores: se a gravação falhar,
    // o próximo pull refaz a mesma janela em vez de perder linhas.
    const applied = storage.replaceAll(data);
    if (!applied) {
      throw new Error("Falha ao gravar os dados sincronizados.");
    }
    if (Object.keys(nextCursors).length > 0) {
      storage.saveSyncCursors(nextCursors);
    }
    onApplied();
    return { applied: true, more };
  }

  return { pullTable, pullAll };
}
