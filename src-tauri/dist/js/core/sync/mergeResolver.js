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

export function mergeChats(data, rows) {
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

export function mergeList(data, table, rows) {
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
