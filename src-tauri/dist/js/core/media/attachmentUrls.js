import { toBytes } from "./localFs.js";
import { logMedia } from "./mediaDebug.js";

// URLs blob: temporárias para exibir anexos na WebView Android. Os bytes são
// lidos sob demanda do armazenamento privado pelo id do anexo; nunca ficam no
// localStorage, na outbox ou em messages[].content.

const MAX_CACHE = 24;
const cache = new Map(); // key -> { url, bytes, mimeType, lastUsed, scope }
let generation = 0;

export function getAttachmentUrlGeneration() {
  return generation;
}

function cacheKey(userId, chatId, attachmentId, version) {
  return `${userId || ""}::${chatId || ""}::${attachmentId || ""}::${version || ""}`;
}

function keyScope(key) {
  return key.split("::");
}

function touch(key, entry) {
  entry.lastUsed = Date.now();
  cache.delete(key);
  cache.set(key, entry);
}

function release(entry) {
  try {
    if (typeof entry?.url === "string" && entry.url.startsWith("blob:")) {
      URL.revokeObjectURL(entry.url);
    }
  } catch {}
}

function prune() {
  while (cache.size > MAX_CACHE) {
    const oldestKey = cache.keys().next().value;
    const entry = cache.get(oldestKey);
    cache.delete(oldestKey);
    release(entry);
  }
}

export function revokeAttachmentUrls() {
  generation += 1;
  // Limpa os src antes de revogar para que a WebView não tente recarregar
  // blobs já liberados ao sair do chat ou fazer logout.
  if (typeof document !== "undefined") {
    for (const img of document.querySelectorAll("img[data-attachment-img], #attachment-viewer-img")) {
      img.onload = null;
      img.onerror = null;
      img.removeAttribute("src");
      img.classList.add("hidden");
      if (img.dataset) img.dataset.loaded = "";
    }
  }
  for (const [key, entry] of cache.entries()) {
    cache.delete(key);
    release(entry);
  }
}

// Invalidação seletiva por anexo (renomear/excluir), sem revogar as demais
// URLs da conversa. `invalidate` força novas leituras em andamento a pararem.
export function revokeAttachmentUrl({ userId, chatId, attachmentId, invalidate = false }) {
  if (!attachmentId) return 0;
  let removed = 0;
  for (const [key, entry] of cache.entries()) {
    const [cachedUser, cachedChat, cachedId] = keyScope(key);
    if (cachedUser === userId && cachedChat === chatId && cachedId === attachmentId) {
      cache.delete(key);
      release(entry);
      removed += 1;
    }
  }
  if (invalidate) {
    generation += 1;
    if (typeof document !== "undefined") {
      const safeId = typeof CSS !== "undefined" && CSS.escape
        ? CSS.escape(String(attachmentId))
        : String(attachmentId).replace(/["\\]/g, "\\$&");
      const selector = `[data-attachment-img="${safeId}"]`;
      for (const img of document.querySelectorAll(selector)) {
        img.onload = null;
        img.onerror = null;
        img.removeAttribute("src");
        img.classList.add("hidden");
        if (img.dataset) img.dataset.loaded = "";
      }
      const viewer = document.querySelector("#attachment-viewer-img");
      if (viewer && viewer.dataset.attachmentId === String(attachmentId)) {
        viewer.onload = null;
        viewer.onerror = null;
        viewer.removeAttribute("src");
        viewer.classList.add("hidden");
      }
    }
  }
  return removed;
}

export async function getAttachmentObjectUrl({ store, userId, chatId, attachment }) {
  if (!attachment?.id || !userId || !chatId) return null;
  const version = attachment.updatedAt || attachment.updated_at || attachment.createdAt || attachment.created_at || attachment.sizeBytes || attachment.size_bytes || "";
  const key = cacheKey(userId, chatId, attachment.id, version);
  const existing = cache.get(key);
  if (existing?.url) {
    touch(key, existing);
    return existing.url;
  }

  const gen = generation;
  try {
    const result = await store.readAttachment(userId, chatId, attachment.id);
    if (gen !== generation) return null;
    if (!result?.bytes?.byteLength) return null;
    const bytes = toBytes(result.bytes);
    const mimeType = result.mimeType || attachment.mimeType || attachment.mime_type || "application/octet-stream";
    const blob = new Blob([bytes], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const entry = { url, bytes, mimeType, lastUsed: Date.now(), scope: { userId, chatId, id: attachment.id } };
    cache.set(key, entry);
    prune();
    logMedia(null, "ui.blob.ready", { id: attachment.id, mimeType, byteLength: bytes.byteLength });
    return url;
  } catch (error) {
    logMedia(null, "ui.blob.failed", { id: attachment.id, message: error?.message || String(error) }, "error");
    return null;
  }
}

export async function getAttachmentBytes({ store, userId, chatId, attachmentId }) {
  if (!attachmentId || !userId || !chatId) return null;
  for (const [key, entry] of cache.entries()) {
    const [cachedUser, cachedChat, cachedId] = keyScope(key);
    if (cachedUser === userId && cachedChat === chatId && cachedId === attachmentId && entry?.bytes) {
      touch(key, entry);
      return { bytes: entry.bytes, mimeType: entry.mimeType };
    }
  }
  const result = await store.readAttachment(userId, chatId, attachmentId);
  if (!result?.bytes?.byteLength) return null;
  return { bytes: toBytes(result.bytes), mimeType: result.mimeType || "application/octet-stream", record: result.record };
}
