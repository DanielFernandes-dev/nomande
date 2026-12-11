// Chaves e versões do armazenamento local. Mantidas em um módulo próprio para
// que a fachada e os stores usem exatamente os mesmos nomes em disco.

export const DATA_KEY = "nomande.data";
export const LEGACY_CHAT_KEY = "nomande.chats";
export const OUTBOX_KEY = "nomande.outbox";
export const LAST_SYNC_KEY = "nomande.lastSync";
export const REVISIONS_KEY = "nomande.revisions";
export const CONFLICTS_KEY = "nomande.conflicts";
export const MIGRATION_KEY = "nomande.migration";
export const RECOVERY_KEY = "nomande.recovery";
export const DRAFTS_KEY = "nomande.drafts";
export const IMPORT_PENDING_KEY = "nomande.importPending";
export const RECOVERY_VERSION = 1;

export function scopedKey(base, namespace) {
  return namespace ? `${base}.${namespace}` : base;
}

export function migrationKey(namespace) {
  return `${MIGRATION_KEY}.${namespace}`;
}

export function recoveryKey(namespace) {
  return `${RECOVERY_KEY}.${namespace}`;
}

export function draftsKey(namespace) {
  return scopedKey(DRAFTS_KEY, namespace);
}

export function importPendingKey(namespace) {
  return `${IMPORT_PENDING_KEY}.${namespace}`;
}
