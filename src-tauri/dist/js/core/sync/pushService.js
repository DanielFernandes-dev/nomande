// Envio da outbox para o adaptador remoto.
//
// Preferência: `remote.pushOperation(op, signal)`, que permite conferir
// `baseRevision` e devolver conflito explícito. Remotos antigos (ou mocks) que
// só implementam `push/tombstone` usam o caminho de compatibilidade, sem
// detecção de conflito.

import { outboxOperations } from "../storage/model.js";

export function createPushService({ remote, tables }) {
  const supportsOperations =
    remote && typeof remote.pushOperation === "function";

  function indexLocal(data) {
    const messages = new Map();
    const tags = new Map();
    const pins = new Map();
    const source = {
      chats: [],
      messages: {},
      tags: {},
      pinned_messages: {},
      ...(data || {}),
    };

    Object.entries(source.messages || {}).forEach(([chatId, list]) => {
      list.forEach(row => messages.set(row.id, { row, chatId }));
    });

    Object.entries(source.tags || {}).forEach(([chatId, list]) => {
      list.forEach(row => tags.set(row.id, { row, chatId }));
    });

    Object.entries(source.pinned_messages || {}).forEach(([chatId, list]) => {
      list.forEach(row => pins.set(row.id, { row, chatId }));
    });

    return {
      chats: new Map((source.chats || []).map(row => [row.id, { row }])),
      messages,
      tags,
      pinned_messages: pins,
    };
  }

  function remoteRow(table, payload, userId) {
    if (!payload) return null;

    if (table === "chats") {
      return {
        id: payload.id,
        user_id: userId,
        name: payload.name,
        created_at: payload.created_at,
        updated_at: payload.updated_at,
      };
    }

    if (table === "messages") {
      return {
        id: payload.id,
        user_id: userId,
        chat_id: payload.chat_id,
        content: payload.content,
        is_own: payload.is_own !== false,
        created_at: payload.created_at,
        updated_at: payload.updated_at,
      };
    }

    if (table === "pinned_messages") {
      return {
        id: payload.id,
        user_id: userId,
        chat_id: payload.chat_id,
        message_id: payload.message_id,
        created_at: payload.created_at,
        updated_at: payload.updated_at,
      };
    }

    // Não enviamos deleted_at: em um upsert existente, omitir a coluna
    // preserva o tombstone remoto em vez de ressuscitá-lo com null.
    return {
      id: payload.id,
      user_id: userId,
      chat_id: payload.chat_id,
      name: payload.name,
      created_at: payload.created_at,
      updated_at: payload.updated_at,
    };
  }

  function payloadFor(op, index) {
    if (op.payload) return op.payload;
    const local = index[op.table]?.get(op.recordId);
    if (!local) return null;
    return op.table === "chats"
      ? local.row
      : { ...local.row, chat_id: local.chatId };
  }

  function rowFor(op, index, userId, chatIds) {
    const payload = payloadFor(op, index);
    if (!payload) return null;
    if (op.table !== "chats" && !chatIds.has(payload.chat_id)) {
      // Órfãos de importação não têm conversa para satisfazer a FK no servidor.
      return null;
    }
    return remoteRow(op.table, payload, userId);
  }

  function orderOperations(operations) {
    const upserts = operations.filter(op => op.type !== "delete");
    const deletes = operations.filter(op => op.type === "delete");

    // Chats primeiro para satisfazer a FK; exclusões por último para que um
    // tombstone de conversa não derrube operações de filhos ainda pendentes.
    return [
      ...upserts.filter(op => op.table === "chats"),
      ...upserts.filter(op => op.table === "messages"),
      ...upserts.filter(op => op.table === "tags"),
      ...upserts.filter(op => op.table === "pinned_messages"),
      ...deletes.filter(op => op.table === "pinned_messages"),
      ...deletes.filter(op => op.table === "messages"),
      ...deletes.filter(op => op.table === "tags"),
      ...deletes.filter(op => op.table === "chats"),
    ];
  }

  async function pushWithOperations(snapshot, { userId, signal, data }) {
    const index = indexLocal(data);
    const chatIds = new Set(data.chats.map(chat => chat.id));
    const applied = [];
    const skipped = [];
    const conflicts = [];
    let failure = null;

    for (const op of orderOperations(outboxOperations(snapshot))) {
      if (failure) break;

      try {
        if (op.type === "delete") {
          const result = await remote.pushOperation(
            {
              table: op.table,
              recordId: op.recordId,
              type: op.type,
              baseRevision: op.baseRevision,
              row: null,
            },
            signal
          );

          if (result?.status === "conflict") {
            conflicts.push({
              opId: op.id,
              table: op.table,
              recordId: op.recordId,
              baseRevision: op.baseRevision,
              reason: result.reason || "revision",
              remote: result.row || null,
              local: op.payload || null,
            });
          } else {
            applied.push({
              opId: op.id,
              table: op.table,
              recordId: op.recordId,
              baseRevision: op.baseRevision,
              row: result?.row || null,
            });
          }
          continue;
        }

        const row = rowFor(op, index, userId, chatIds);
        if (!row) {
          skipped.push({ opId: op.id });
          continue;
        }

        const result = await remote.pushOperation(
          {
            table: op.table,
            recordId: op.recordId,
            type: op.type,
            baseRevision: op.baseRevision,
            row,
          },
          signal
        );

        if (result?.status === "conflict") {
          conflicts.push({
            opId: op.id,
            table: op.table,
            recordId: op.recordId,
            baseRevision: op.baseRevision,
            reason: result.reason || "revision",
            remote: result.row || null,
            local: op.payload || null,
          });
        } else {
          applied.push({
            opId: op.id,
            table: op.table,
            recordId: op.recordId,
            baseRevision: op.baseRevision,
            row: result?.row || null,
          });
        }
      } catch (error) {
        failure = error;
      }
    }

    return { applied, skipped, conflicts, error: failure };
  }

  async function pushLegacy(snapshot, data, userId) {
    const index = indexLocal(data);
    const now = new Date().toISOString();
    const applied = [];
    const skipped = [];
    const operations = outboxOperations(snapshot);

    for (const table of tables) {
      const entries = operations.filter(op => op.table === table);
      if (entries.length === 0) continue;

      const upserts = [];
      const deletes = [];

      for (const op of entries) {
        if (op.type === "delete") {
          deletes.push(op.recordId);
          applied.push({ opId: op.id, table, recordId: op.recordId });
          continue;
        }

        const payload = payloadFor(op, index);
        if (table !== "chats" && payload && !index.chats.has(payload.chat_id)) {
          skipped.push({ opId: op.id });
          continue;
        }

        const row = remoteRow(table, payload, userId);
        if (row) {
          upserts.push(row);
          applied.push({ opId: op.id, table, recordId: op.recordId });
        } else {
          skipped.push({ opId: op.id });
        }
      }

      if (upserts.length > 0) await remote.push(table, upserts);
      if (deletes.length > 0) await remote.tombstone(table, deletes, now);
    }

    return { applied, skipped, conflicts: [], error: null };
  }

  async function pushOutbox(snapshot, { userId, signal, data } = {}) {
    if (supportsOperations) {
      return pushWithOperations(snapshot, { userId, signal, data });
    }
    return pushLegacy(snapshot, data, userId);
  }

  return { pushOutbox };
}
