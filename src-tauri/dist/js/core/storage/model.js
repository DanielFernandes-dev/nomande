// Modelo puro de dados do armazenamento: validação, normalização,
// conciliação de snapshots e cursores. Não toca em `localStorage`.

export const SYNC_TABLES = ["chats", "messages", "tags", "pinned_messages"];

// Versão do formato gravado em `nomande.data*` e nos backups. Dados antigos não
// têm o campo; são tratados como versão 0 e reescritos na versão atual.
export const DATA_VERSION = 1;

export function defaultData() {
  return { chats: [], messages: {}, tags: {}, pinned_messages: {} };
}

export function versionedData(data) {
  return {
    version: DATA_VERSION,
    chats: data.chats,
    messages: data.messages,
    tags: data.tags,
    pinned_messages: data.pinned_messages,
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
  // Chave opcional: dados e backups antigos não a têm (ausente = vazio).
  const pinnedMessages = isObject(value.pinned_messages)
    ? value.pinned_messages
    : {};

  const messagesAreValid = Object.values(messages).every(Array.isArray);
  const tagsAreValid = Object.values(tags).every(Array.isArray);
  const pinsAreValid = Object.values(pinnedMessages).every(Array.isArray);
  if (!messagesAreValid || !tagsAreValid || !pinsAreValid) return null;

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

  // Fixações inválidas são descartadas uma a uma em vez de recusar o arquivo
  // inteiro: uma referência quebrada não pode custar as notas do usuário.
  const normalizedPins = {};
  Object.entries(pinnedMessages).forEach(([chatId, list]) => {
    normalizedPins[chatId] = list
      .filter(
        pin =>
          isObject(pin) &&
          typeof pin.id === "string" &&
          pin.id &&
          typeof pin.message_id === "string" &&
          pin.message_id
      )
      .map(pin => ({
        id: pin.id,
        message_id: pin.message_id,
        created_at: timestamp(pin.created_at) || now,
        updated_at:
          timestamp(pin.updated_at) ||
          timestamp(pin.created_at) ||
          now,
      }));
  });

  return {
    chats: normalizedChats,
    messages: normalizedMessages,
    tags: normalizedTags,
    pinned_messages: normalizedPins,
  };
}

export function parseData(raw) {
  if (!raw) return null;
  try {
    return normalizeData(JSON.parse(raw));
  } catch {
    return null;
  }
}

// Outbox versionada por operação. A v1 (`{tabela: {id: {op, at}}}`) é migrada
// na leitura sem descartar intenções; operações antigas ficam sem `baseRevision`
// e são enviadas pelo caminho de compatibilidade (`type: "upsert"`).
export const OUTBOX_VERSION = 2;

const OPERATION_TYPES = new Set([
  "create",
  "update",
  "delete",
  "restore",
  "upsert",
]);

function revisionNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : null;
}

export function emptyOutbox() {
  return { version: OUTBOX_VERSION, operations: {} };
}

function normalizeOperation(value) {
  if (!isObject(value)) return null;

  const table = value.table;
  const recordId =
    typeof value.recordId === "string" && value.recordId ? value.recordId : null;
  const type = OPERATION_TYPES.has(value.type) ? value.type : null;
  const at = typeof value.at === "string" && value.at ? value.at : null;
  const id = typeof value.id === "string" && value.id ? value.id : null;

  if (!SYNC_TABLES.includes(table) || !recordId || !type || !at || !id) {
    return null;
  }

  return {
    id,
    table,
    recordId,
    type,
    payload: isObject(value.payload) ? value.payload : null,
    baseRevision: revisionNumber(value.baseRevision),
    at,
  };
}

function migrateLegacyOutbox(value) {
  const operations = {};

  SYNC_TABLES.forEach(table => {
    const entries = value[table];
    if (!isObject(entries)) return;

    Object.entries(entries).forEach(([recordId, entry]) => {
      if (!recordId || !isObject(entry)) return;
      if (entry.op !== "upsert" && entry.op !== "delete") return;
      if (typeof entry.at !== "string" || !entry.at) return;

      const id = `legacy:${table}:${recordId}`;
      operations[id] = {
        id,
        table,
        recordId,
        type: entry.op === "delete" ? "delete" : "upsert",
        payload: null,
        baseRevision: null,
        at: entry.at,
      };
    });
  });

  return { version: OUTBOX_VERSION, operations };
}

function isNewerOperation(candidate, current) {
  if (!current) return true;
  const a = Date.parse(candidate.at);
  const b = Date.parse(current.at);
  if (Number.isNaN(a)) return false;
  if (Number.isNaN(b)) return true;
  if (a !== b) return a > b;
  return candidate.id > current.id;
}

// Mantém no máximo uma operação por registro. A intenção mais recente vence;
// o `id` novo é o que permite distinguir confirmações antigas de edições novas.
function compactOperations(operations) {
  const byRecord = new Map();

  Object.values(operations).forEach(operation => {
    const key = `${operation.table}:${operation.recordId}`;
    const current = byRecord.get(key);
    if (isNewerOperation(operation, current)) byRecord.set(key, operation);
  });

  return Object.fromEntries(
    [...byRecord.values()].map(operation => [operation.id, operation])
  );
}

export function normalizeOutbox(value) {
  if (!isObject(value)) return emptyOutbox();

  const source =
    value.version === OUTBOX_VERSION && isObject(value.operations)
      ? value
      : migrateLegacyOutbox(value);

  const operations = {};
  Object.entries(source.operations).forEach(([key, value]) => {
    const candidate =
      isObject(value) && !value.id ? { ...value, id: key } : value;
    const operation = normalizeOperation(candidate);
    if (operation) operations[operation.id || key] = operation;
  });

  return { version: OUTBOX_VERSION, operations: compactOperations(operations) };
}

export function parseOutbox(raw) {
  if (!raw) return emptyOutbox();
  try {
    return normalizeOutbox(JSON.parse(raw));
  } catch {
    return emptyOutbox();
  }
}

export function outboxOperations(outbox) {
  const normalized = normalizeOutbox(outbox);
  return Object.values(normalized.operations).sort((a, b) => {
    const diff = Date.parse(a.at) - Date.parse(b.at);
    if (diff !== 0 && !Number.isNaN(diff)) return diff;
    return a.id.localeCompare(b.id);
  });
}

export function countOutbox(outbox) {
  return Object.keys(normalizeOutbox(outbox).operations).length;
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
  const pinnedMessages = {};

  [
    ["messages", messages],
    ["tags", tags],
    ["pinned_messages", pinnedMessages],
  ].forEach(([table, target]) => {
    const chatIds = new Set([
      ...Object.keys(base[table] || {}),
      ...Object.keys(incoming[table] || {}),
    ]);
    chatIds.forEach(chatId => {
      target[chatId] = mergeList(base[table]?.[chatId], incoming[table]?.[chatId]);
    });
  });

  return { chats, messages, tags, pinned_messages: pinnedMessages };
}

export function mergeOutbox(base, incoming) {
  const operations = {
    ...normalizeOutbox(base).operations,
    ...normalizeOutbox(incoming).operations,
  };
  return { version: OUTBOX_VERSION, operations: compactOperations(operations) };
}

// Mapa local de revisões (fora de `nomande.data`, para preservar o formato v1).
export const REVISIONS_VERSION = 1;

export function emptyRevisions() {
  return {
    version: REVISIONS_VERSION,
    chats: {},
    messages: {},
    tags: {},
    pinned_messages: {},
  };
}

export function normalizeRevisions(value) {
  const revisions = emptyRevisions();
  if (!isObject(value)) return revisions;

  SYNC_TABLES.forEach(table => {
    const entries = value[table];
    if (!isObject(entries)) return;

    Object.entries(entries).forEach(([id, revision]) => {
      const parsed = revisionNumber(revision);
      if (id && parsed !== null) revisions[table][id] = parsed;
    });
  });

  return revisions;
}

export function mergeRevisions(base, incoming) {
  const merged = normalizeRevisions(base);
  const next = normalizeRevisions(incoming);

  SYNC_TABLES.forEach(table => {
    Object.entries(next[table]).forEach(([id, revision]) => {
      const current = merged[table][id];
      merged[table][id] = current === undefined ? revision : Math.max(current, revision);
    });
  });

  return merged;
}

// Log de conflitos preservado por conta. A versão local continua nos dados; o
// item guarda também o retrato remoto para resolução posterior explícita.
export const CONFLICTS_VERSION = 1;
export const MAX_CONFLICTS = 100;

export function emptyConflicts() {
  return { version: CONFLICTS_VERSION, items: [] };
}

export function normalizeConflicts(value) {
  if (!isObject(value) || !Array.isArray(value.items)) return emptyConflicts();

  const items = value.items
    .filter(item => isObject(item))
    .map(item => {
      if (
        !SYNC_TABLES.includes(item.table) ||
        typeof item.recordId !== "string" ||
        !item.recordId ||
        typeof item.id !== "string" ||
        !item.id ||
        typeof item.at !== "string" ||
        !item.at
      ) {
        return null;
      }

      return {
        id: item.id,
        table: item.table,
        recordId: item.recordId,
        reason: typeof item.reason === "string" && item.reason ? item.reason : "unknown",
        local: isObject(item.local) ? item.local : null,
        remote: isObject(item.remote) ? item.remote : null,
        baseRevision: revisionNumber(item.baseRevision),
        at: item.at,
      };
    })
    .filter(Boolean)
    .slice(0, MAX_CONFLICTS);

  return { version: CONFLICTS_VERSION, items };
}

export function mergeConflicts(base, incoming) {
  const merged = new Map();

  [...normalizeConflicts(base).items, ...normalizeConflicts(incoming).items].forEach(
    item => {
      const key = `${item.table}:${item.recordId}`;
      const current = merged.get(key);
      if (!current || Date.parse(item.at) >= Date.parse(current.at)) {
        merged.set(key, item);
      }
    }
  );

  return {
    version: CONFLICTS_VERSION,
    items: [...merged.values()]
      .sort((a, b) => {
        const diff = Date.parse(b.at) - Date.parse(a.at);
        return Number.isNaN(diff) ? 0 : diff;
      })
      .slice(0, MAX_CONFLICTS),
  };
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
