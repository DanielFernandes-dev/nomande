// Modelo puro de dados do armazenamento: validação, normalização,
// conciliação de snapshots e cursores. Não toca em `localStorage`.

export const SYNC_TABLES = ["chats", "messages", "tags"];

// Versão do formato gravado em `nomande.data*` e nos backups. Dados antigos não
// têm o campo; são tratados como versão 0 e reescritos na versão atual.
export const DATA_VERSION = 1;

export function defaultData() {
  return { chats: [], messages: {}, tags: {} };
}

export function versionedData(data) {
  return {
    version: DATA_VERSION,
    chats: data.chats,
    messages: data.messages,
    tags: data.tags,
  };
}

export function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function timestamp(value) {
  return typeof value === "string" && value ? value : null;
}

export function normalizeData(value) {
  if (!isObject(value)) return null;

  // Ausente = formato antigo (versão 0). Uma versão futura é recusada para não
  // sobrescrever dados que esta build ainda não sabe interpretar.
  if (value.version !== undefined) {
    if (
      !Number.isInteger(value.version) ||
      value.version < 0 ||
      value.version > DATA_VERSION
    ) {
      return null;
    }
  }

  const chats = Array.isArray(value.chats) ? value.chats : null;
  if (!chats) return null;

  const validChats = chats.every(chat =>
    isObject(chat) &&
    typeof chat.id === "string" &&
    typeof chat.name === "string"
  );
  if (!validChats) return null;

  const messages = isObject(value.messages) ? value.messages : {};
  const tags = isObject(value.tags) ? value.tags : {};

  const messagesAreValid = Object.values(messages).every(Array.isArray);
  const tagsAreValid = Object.values(tags).every(Array.isArray);
  if (!messagesAreValid || !tagsAreValid) return null;

  const validMessages = Object.values(messages).every(list =>
    list.every(message =>
      isObject(message) &&
      typeof message.id === "string" &&
      typeof message.content === "string"
    )
  );
  const validTags = Object.values(tags).every(list =>
    list.every(tag => isObject(tag) && typeof tag.id === "string" && typeof tag.name === "string")
  );
  if (!validMessages || !validTags) return null;

  const now = new Date().toISOString();

  const normalizedChats = chats.map(chat => ({
    ...chat,
    created_at: timestamp(chat.created_at) || now,
    updated_at: timestamp(chat.updated_at) || timestamp(chat.created_at) || now,
  }));

  const normalizedMessages = {};
  Object.entries(messages).forEach(([chatId, list]) => {
    normalizedMessages[chatId] = list.map(message => ({
      ...message,
      is_own: message.is_own !== false,
      created_at: timestamp(message.created_at) || now,
      updated_at:
        timestamp(message.updated_at) ||
        timestamp(message.created_at) ||
        now,
    }));
  });

  const normalizedTags = {};
  Object.entries(tags).forEach(([chatId, list]) => {
    normalizedTags[chatId] = list.map(tag => ({
      ...tag,
      created_at: timestamp(tag.created_at) || now,
      updated_at: timestamp(tag.updated_at) || timestamp(tag.created_at) || now,
    }));
  });

  return { chats: normalizedChats, messages: normalizedMessages, tags: normalizedTags };
}

export function parseData(raw) {
  if (!raw) return null;
  try {
    return normalizeData(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function normalizeOutbox(value) {
  if (!isObject(value)) return {};

  const outbox = {};
  SYNC_TABLES.forEach(table => {
    const entries = value[table];
    if (!isObject(entries)) return;

    const clean = {};
    Object.entries(entries).forEach(([id, entry]) => {
      if (!id || !isObject(entry)) return;
      if (entry.op !== "upsert" && entry.op !== "delete") return;
      if (typeof entry.at !== "string" || !entry.at) return;
      clean[id] = { op: entry.op, at: entry.at };
    });

    if (Object.keys(clean).length > 0) outbox[table] = clean;
  });

  return outbox;
}

export function parseOutbox(raw) {
  if (!raw) return {};
  try {
    return normalizeOutbox(JSON.parse(raw));
  } catch {
    return {};
  }
}

function isNewerOrEqual(candidate, current) {
  if (!current) return true;
  const a = Date.parse(candidate);
  const b = Date.parse(current);
  if (Number.isNaN(b)) return true;
  if (Number.isNaN(a)) return false;
  return a >= b;
}

function pickNewer(incoming, current) {
  if (!current) return incoming;
  if (!incoming) return current;
  return isNewerOrEqual(incoming.updated_at, current.updated_at) ? incoming : current;
}

export function mergeData(base, incoming) {
  const mergeList = (left, right) => {
    const byId = new Map();
    (left || []).forEach(row => byId.set(row.id, row));
    (right || []).forEach(row => byId.set(row.id, pickNewer(row, byId.get(row.id))));
    return [...byId.values()];
  };

  const chats = mergeList(base.chats, incoming.chats);
  const messages = {};
  const tags = {};

  [["messages", messages], ["tags", tags]].forEach(([table, target]) => {
    const chatIds = new Set([
      ...Object.keys(base[table] || {}),
      ...Object.keys(incoming[table] || {}),
    ]);
    chatIds.forEach(chatId => {
      target[chatId] = mergeList(base[table]?.[chatId], incoming[table]?.[chatId]);
    });
  });

  return { chats, messages, tags };
}

export function mergeOutbox(base, incoming) {
  const outbox = {};
  const tables = new Set([...Object.keys(base || {}), ...Object.keys(incoming || {})]);

  tables.forEach(table => {
    const entries = {};
    [base?.[table] || {}, incoming?.[table] || {}].forEach(source => {
      Object.entries(source).forEach(([id, entry]) => {
        if (isNewerOrEqual(entry.at, entries[id]?.at)) {
          entries[id] = { op: entry.op, at: entry.at };
        }
      });
    });
    if (Object.keys(entries).length > 0) outbox[table] = entries;
  });

  return outbox;
}

// O cursor por tabela passou a ser composto por `updated_at` e `id` para não
// perder linhas empatadas na borda de uma página. Cursores gravados por versões
// anteriores (apenas a data) continuam válidos: `id` fica nulo e o primeiro
// pull usa somente `updated_at` com a sobreposição normal.
export function normalizeCursor(value) {
  if (typeof value === "string" && value) {
    return { updated_at: value, id: null };
  }

  if (
    isObject(value) &&
    typeof value.updated_at === "string" &&
    value.updated_at
  ) {
    return {
      updated_at: value.updated_at,
      id: typeof value.id === "string" && value.id ? value.id : null,
    };
  }

  return null;
}

export function parseCursors(raw) {
  if (!raw) return {};

  try {
    const parsed = JSON.parse(raw);
    if (isObject(parsed)) {
      const cursors = {};
      SYNC_TABLES.forEach(table => {
        const cursor = normalizeCursor(parsed[table]);
        if (cursor) cursors[table] = cursor;
      });
      return cursors;
    }
  } catch {
    // Formato antigo: uma única data para todas as tabelas.
  }

  const legacy = normalizeCursor(raw);
  if (!legacy) return {};
  return Object.fromEntries(SYNC_TABLES.map(table => [table, legacy]));
}

export function latestCursor(cursors) {
  return SYNC_TABLES.reduce((latest, table) => {
    const value = cursors[table]?.updated_at;
    if (!value) return latest;
    if (!latest) return value;

    const current = Date.parse(value);
    const previous = Date.parse(latest);
    if (Number.isNaN(current)) return latest;
    if (Number.isNaN(previous)) return value;
    return current > previous ? value : latest;
  }, null);
}

export function summarizeData(data) {
  const current = data || defaultData();
  const messages = Object.values(current.messages || {}).reduce(
    (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
    0
  );
  const tags = Object.values(current.tags || {}).reduce(
    (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
    0
  );
  return { chats: current.chats?.length || 0, messages, tags };
}

export function hasContent(data) {
  if (!data) return false;
  const counts = summarizeData(data);
  return counts.chats > 0 || counts.messages > 0 || counts.tags > 0;
}
