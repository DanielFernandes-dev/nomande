// Envio da outbox para o adaptador remoto. Mantém a regra de não enviar
// `deleted_at` em upserts e de ignorar órfãos sem conversa válida.

export function createPushService({ remote, tables }) {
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

    for (const table of tables) {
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

  return { pushOutbox };
}
