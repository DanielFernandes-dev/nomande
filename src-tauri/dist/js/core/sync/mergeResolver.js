// Regras de conciliação do pull: last-write-wins por `updated_at` e remoção
// definitiva quando o remoto traz um tombstone (`deleted_at`).

export function isNewer(candidate, current) {
  if (!current) return true;
  const a = Date.parse(candidate);
  const b = Date.parse(current);
  if (Number.isNaN(a)) return false;
  if (Number.isNaN(b)) return true;
  return a > b;
}

export function mergeChats(data, rows, isPending = () => false, hasPendingChild = () => false) {
  const byId = new Map(data.chats.map(chat => [chat.id, chat]));

  rows.forEach(row => {
    // Registros com intenção local pendente não são sobrescritos pelo pull.
    if (isPending("chats", row.id)) return;

    if (row.deleted_at) {
      // Uma exclusão remota não pode derrubar uma edição local ainda pendente
      // em uma nota/tag da mesma conversa.
      if (hasPendingChild(row.id)) return;
      byId.delete(row.id);
      delete data.messages[row.id];
      delete data.tags[row.id];
      if (data.pinned_messages) delete data.pinned_messages[row.id];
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

export function mergeList(data, table, rows, isPending = () => false) {
  const chatIds = new Set(data.chats.map(chat => chat.id));

  rows.forEach(row => {
    if (!chatIds.has(row.chat_id)) return;
    if (isPending(table, row.id)) return;

    const list = data[table][row.chat_id] || (data[table][row.chat_id] = []);
    const index = list.findIndex(item => item.id === row.id);

    if (row.deleted_at) {
      if (index >= 0) list.splice(index, 1);
      return;
    }

    let clean;
    if (table === "messages") {
      clean = {
        id: row.id,
        content: row.content,
        is_own: row.is_own !== false,
        created_at: row.created_at,
        updated_at: row.updated_at,
      };
    } else if (table === "pinned_messages") {
      clean = {
        id: row.id,
        message_id: row.message_id,
        created_at: row.created_at,
        updated_at: row.updated_at,
      };
    } else {
      clean = {
        id: row.id,
        name: row.name,
        created_at: row.created_at,
        updated_at: row.updated_at,
      };
    }

    if (index < 0) list.push(clean);
    else if (isNewer(clean.updated_at, list[index].updated_at)) list[index] = clean;
  });

  Object.values(data[table]).forEach(list => {
    list.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  });
}
