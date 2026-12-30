import { uid } from "../dom.js";
import { MEDIA_LIMITS } from "./mediaValidator.js";
import { createLocalFs, toBytes } from "./localFs.js";
import { logMedia, mediaError } from "./mediaDebug.js";

// Cópia privada dos anexos e das preferências de aparência. Os bytes ficam
// fora do localStorage e fora da outbox; em disco existe apenas um manifesto
// pequeno por conta/conversa, além do JSON de aparência. No navegador
// (testes headless) os bytes e os JSONs ficam apenas em memória.

function invoke() {
  return globalThis.__TAURI__?.core?.invoke;
}

function safeSegment(value) {
  const segment = String(value ?? "");
  if (!/^[A-Za-z0-9_-]+$/.test(segment)) {
    throw new Error("Identificador inválido para o arquivo local.");
  }
  return segment;
}

function joinPath(...parts) {
  const clean = parts
    .map(part => String(part ?? "").replace(/\\/g, "/"))
    .filter(part => part.length > 0);
  if (clean.length === 0) return "";
  // Preserva raiz absoluta do primeiro segmento (/data/... no Android, C:/... no Windows).
  const first = clean[0].replace(/\/+$/g, "");
  const rest = clean.slice(1).map(part => part.replace(/^\/+|\/+$/g, "")).filter(Boolean);
  return [first, ...rest].join("/");
}

function defaultAppearance() {
  return {
    avatarAttachmentId: null,
    backgroundType: "default",
    backgroundAttachmentId: null,
    backgroundColor: null,
    updatedAt: null,
  };
}

function normalizeAppearance(value) {
  const source = value && typeof value === "object" && !Array.isArray(value)
    ? value
    : {};
  const type = ["default", "color", "image"].includes(source.backgroundType)
    ? source.backgroundType
    : "default";
  const color = typeof source.backgroundColor === "string" &&
    /^#[0-9a-fA-F]{6}$/.test(source.backgroundColor)
    ? source.backgroundColor
    : null;
  return {
    avatarAttachmentId:
      typeof source.avatarAttachmentId === "string" && source.avatarAttachmentId
        ? source.avatarAttachmentId
        : null,
    backgroundType: type,
    backgroundAttachmentId:
      type === "image" && typeof source.backgroundAttachmentId === "string" &&
      source.backgroundAttachmentId
        ? source.backgroundAttachmentId
        : null,
    backgroundColor: type === "color" ? color : null,
    updatedAt:
      typeof source.updatedAt === "string" && source.updatedAt
        ? source.updatedAt
        : null,
  };
}

function displayName(originalName, ext, kind) {
  const name = String(originalName || "").trim();
  if (name && /\.[A-Za-z0-9]+$/.test(name)) return name.slice(0, 180);
  const safeExt = String(ext || "").toLowerCase();
  if (safeExt) {
    const base = kind === "pdf" ? "documento" : "imagem";
    return `${base}.${safeExt}`.slice(0, 180);
  }
  return (name || (kind === "pdf" ? "documento.pdf" : "imagem")).slice(0, 180);
}

// Renomeia apenas o metadado: a extensão real (derivada dos bytes) é sempre
// reaplicada e o storagePath/binário nunca mudam.
function renameDisplayName(value, ext) {
  const clean = String(value ?? "").replace(/[\x00-\x1f\x7f]/g, "").trim();
  if (!clean) throw new Error("Digite um nome para o arquivo.");
  if (clean.length > 180) throw new Error("Nome muito longo (máximo de 180 caracteres).");
  if (/[\\/]/.test(clean)) throw new Error("O nome não pode conter barras.");
  const safeExt = String(ext || "").toLowerCase();
  // Remove apenas a última extensão digitada (real ou falsa); a extensão
  // verdadeira derivada dos bytes é sempre reaplicada ao final.
  let base = clean.replace(/\.[A-Za-z0-9]{1,10}$/, "").trim();
  if (!base) throw new Error("Digite um nome para o arquivo.");
  const maxBase = Math.max(1, 180 - safeExt.length - 1);
  return `${base.slice(0, maxBase)}.${safeExt}`.slice(0, 180);
}

function normalizeRecord(value) {
  if (!value || typeof value !== "object") return null;
  const id = typeof value.id === "string" ? value.id : null;
  if (!id) return null;
  const kind = value.kind === "pdf" ? "pdf" : value.kind === "image" ? "image" : null;
  const mimeType = typeof value.mimeType === "string" ? value.mimeType : (typeof value.mime_type === "string" ? value.mime_type : "");
  const ext = typeof value.ext === "string" ? value.ext : (kind === "pdf" ? "pdf" : "jpg");
  const chatId = typeof value.chatId === "string" ? value.chatId : (typeof value.chat_id === "string" ? value.chat_id : "");
  const createdAt = typeof value.createdAt === "string" ? value.createdAt : (typeof value.created_at === "string" ? value.created_at : null);
  const updatedAt = typeof value.updatedAt === "string" ? value.updatedAt : (typeof value.updated_at === "string" ? value.updated_at : createdAt);
  const sizeBytes = Number.isFinite(Number(value.sizeBytes)) ? Number(value.sizeBytes)
    : Number.isFinite(Number(value.size_bytes)) ? Number(value.size_bytes) : 0;
  const storagePath = typeof value.storagePath === "string" ? value.storagePath : (typeof value.storage_path === "string" ? value.storage_path : "");
  const originalName = typeof value.originalName === "string" ? value.originalName
    : (typeof value.original_name === "string" ? value.original_name : displayName("", ext, kind || "image"));
  return {
    id,
    chatId,
    originalName,
    mimeType,
    kind: kind || (mimeType === "application/pdf" ? "pdf" : "image"),
    ext,
    sizeBytes,
    storagePath,
    createdAt,
    updatedAt,
    // aliases defensivos para consumidores legados
    created_at: createdAt,
    size_bytes: sizeBytes,
    original_name: originalName,
    mime_type: mimeType,
    storage_path: storagePath,
  };
}

export function createLocalFileStore({ getUserId, fs } = {}) {
  const localFs = fs || createLocalFs();
  const memory = new Map();
  const appearanceMemory = new Map();
  const pinnedMemory = new Map();
  const fileMemory = new Map();

  async function baseDir() {
    const pathApi = globalThis.__TAURI__?.path;
    if (typeof pathApi?.appLocalDataDir === "function") {
      return pathApi.appLocalDataDir();
    }
    return "nomande-local";
  }

  function manifestKey(userId, chatId) {
    return `${safeSegment(userId)}/${safeSegment(chatId)}`;
  }

  async function manifestPath(userId, chatId, base) {
    return joinPath(
      base,
      "nomande",
      "users",
      safeSegment(userId),
      "chats",
      safeSegment(chatId),
      "attachments",
      "manifest.json"
    );
  }

  async function appearancePath(userId, chatId, base) {
    return joinPath(
      base,
      "nomande",
      "users",
      safeSegment(userId),
      "chats",
      safeSegment(chatId),
      "attachments",
      "appearance.json"
    );
  }

  async function readJson(path, fallback, cache, key) {
    const run = invoke();
    if (typeof run !== "function") return cache.get(key) ?? fallback;

    try {
      const raw = await localFs.readBytes(path);
      const text = new TextDecoder().decode(toBytes(raw));
      const parsed = JSON.parse(text || "null");
      const value = parsed ?? fallback;
      cache.set(key, value);
      return value;
    } catch (error) {
      // Sem arquivo ainda: normal no primeiro acesso. Outros erros ficam em log.
      const msg = String(error?.message || error || "").toLowerCase();
      const missing = msg.includes("not found") || msg.includes("no such file") || msg.includes("enoent") || msg.includes("does not exist") || msg.includes("os error 2");
      if (!missing) logMedia(null, "store.readJson.failed", { path, message: String(error?.message || error) }, "warn");
      return cache.get(key) ?? fallback;
    }
  }

  async function writeJson(path, value, cache, key, ctx) {
    cache.set(key, value);
    const run = invoke();
    if (typeof run !== "function") return;
    const contents = new TextEncoder().encode(JSON.stringify(value, null, 2));
    await localFs.writeBytes(path, contents, ctx);
  }

  async function readManifest(userId, chatId) {
    const key = manifestKey(userId, chatId);
    const run = invoke();
    if (typeof run !== "function") return memory.get(key) || [];

    try {
      const base = await baseDir();
      const path = await manifestPath(userId, chatId, base);
      const raw = await localFs.readBytes(path);
      const text = new TextDecoder().decode(toBytes(raw));
      const parsed = JSON.parse(text || "[]");
      const records = (Array.isArray(parsed) ? parsed : []).map(normalizeRecord).filter(Boolean);
      memory.set(key, records);
      return records;
    } catch (error) {
      const msg = String(error?.message || error || "").toLowerCase();
      const missing = msg.includes("not found") || msg.includes("no such file") || msg.includes("enoent") || msg.includes("does not exist") || msg.includes("os error 2");
      if (!missing) logMedia(null, "store.readManifest.failed", { path: "manifest", message: String(error?.message || error) }, "warn");
      return memory.get(key) || [];
    }
  }

  async function writeManifest(userId, chatId, records, ctx) {
    const memoryKey = manifestKey(userId, chatId);
    memory.set(memoryKey, records);
    const run = invoke();
    if (typeof run !== "function") return;

    const base = await baseDir();
    const path = await manifestPath(userId, chatId, base);
    const contents = new TextEncoder().encode(JSON.stringify(records, null, 2));
    await localFs.writeBytes(path, contents, ctx);
  }

  async function ensureDir(userId, chatId, ctx) {
    const run = invoke();
    if (typeof run !== "function") return null;
    const base = await baseDir();
    const dir = joinPath(
      base,
      "nomande",
      "users",
      safeSegment(userId),
      "chats",
      safeSegment(chatId),
      "attachments"
    );
    if (typeof localFs.mkdirSafe === "function") {
      await localFs.mkdirSafe(dir, ctx);
    } else {
      logMedia(ctx, "store.mkdir.start", { dir, base });
      try {
        await run("plugin:fs|mkdir", { path: dir, recursive: true });
        logMedia(ctx, "store.mkdir.done", { dir });
      } catch (error) {
        throw mediaError(ctx, "store.mkdir", error, { dir, base });
      }
    }
    return dir;
  }

  async function save({ userId, chatId, bytes, ext, mimeType, sizeBytes, originalName, kind, ctx }) {
    const owner = userId || getUserId?.();
    if (!owner || !chatId) throw new Error("Abra uma conversa antes de anexar arquivos.");

    const records = await readManifest(owner, chatId);
    if (records.length >= MEDIA_LIMITS.maxAttachmentsPerChat) {
      throw new Error(
        `Limite de ${MEDIA_LIMITS.maxAttachmentsPerChat} anexos por conversa atingido.`
      );
    }
    const data = toBytes(bytes);
    const total = records.reduce((sum, item) => sum + Number(item.sizeBytes || 0), 0);
    if (total + data.byteLength > MEDIA_LIMITS.cacheBytes) {
      throw new Error("Cache local cheio. Remova anexos antigos para liberar espaço.");
    }

    await ensureDir(owner, chatId, ctx);

    const id = `att_${uid()}`;
    const storagePath = `users/${safeSegment(owner)}/chats/${safeSegment(chatId)}/attachments/${id}.${ext}`;
    const now = new Date().toISOString();
    const record = normalizeRecord({
      id,
      chatId: safeSegment(chatId),
      originalName: displayName(originalName, ext, kind),
      mimeType,
      kind,
      ext,
      sizeBytes: sizeBytes || data.byteLength,
      storagePath,
      createdAt: now,
      updatedAt: now,
    });

    const run = invoke();
    const base = await baseDir();
    logMedia(ctx, "store.paths", {
      baseDir: base,
      storagePath,
      absolutePath: joinPath(base, "nomande", storagePath),
    });
    const absolutePath = joinPath(base, "nomande", storagePath);
    if (typeof run === "function") {
      try {
        logMedia(ctx, "store.write.start", { path: absolutePath, byteLength: data.byteLength, mimeType });
        await localFs.writeBytes(absolutePath, data, ctx);
        logMedia(ctx, "store.write.done", { path: absolutePath, byteLength: data.byteLength });
      } catch (error) {
        throw mediaError(ctx, "store.write", error, { path: absolutePath, byteLength: data.byteLength });
      }
    }
    fileMemory.set(absolutePath, data);
    records.push(record);
    try {
      logMedia(ctx, "store.manifest.start", { count: records.length });
      await writeManifest(owner, chatId, records, ctx);
      logMedia(ctx, "store.manifest.done", { count: records.length });
    } catch (error) {
      throw mediaError(ctx, "store.manifest", error, { count: records.length });
    }
    return record;
  }

  async function list(userId, chatId) {
    const owner = userId || getUserId?.();
    if (!owner || !chatId) return [];
    return readManifest(owner, chatId);
  }

  async function getAttachment(userId, chatId, attachmentId) {
    const owner = userId || getUserId?.();
    if (!owner || !chatId || !attachmentId) return null;
    const records = await readManifest(owner, chatId);
    return records.find(item => item?.id === attachmentId) || null;
  }

  async function readBytes(path) {
    const absolutePath = String(path || "");
    if (!absolutePath) return new Uint8Array(0);
    let bytes = fileMemory.get(absolutePath);
    if (!bytes) {
      const run = invoke();
      if (typeof run !== "function") return new Uint8Array(0);
      bytes = toBytes(await localFs.readBytes(absolutePath));
      if (bytes.byteLength) fileMemory.set(absolutePath, bytes);
    }
    return bytes || new Uint8Array(0);
  }

  function safeStoragePath(owner, chatId, record) {
    if (!record?.storagePath) return null;
    const expected = `users/${safeSegment(owner)}/chats/${safeSegment(chatId)}/attachments/`;
    const relative = String(record.storagePath).replace(/\\/g, "/");
    if (!relative.startsWith(expected)) return null;
    const file = relative.slice(expected.length);
    if (!/^att_[A-Za-z0-9_-]+\.(png|jpe?g|webp|gif|pdf)$/i.test(file)) return null;
    return relative;
  }

  async function resolvePath(userId, chatId, attachmentId) {
    const owner = userId || getUserId?.();
    if (!owner || !chatId || !attachmentId) return null;
    const record = await getAttachment(owner, chatId, attachmentId);
    const relative = safeStoragePath(owner, chatId, record);
    if (!relative) return null;
    const base = await baseDir();
    return { record, path: joinPath(base, "nomande", relative), relativePath: relative };
  }

  async function readAttachment(owner, chatId, attachmentId) {
    const resolved = await resolvePath(owner, chatId, attachmentId);
    if (!resolved) return null;
    const { record, path } = resolved;
    let bytes = fileMemory.get(path);
    if (!bytes) {
      const run = invoke();
      if (typeof run !== "function") return null;
      try {
        bytes = toBytes(await localFs.readBytes(path));
      } catch {
        return null;
      }
    }
    if (!bytes?.byteLength) return null;
    fileMemory.set(path, bytes);
    return { bytes, mimeType: record.mimeType || "application/octet-stream", record };
  }

  async function getAppearance(userId, chatId) {
    const owner = userId || getUserId?.();
    if (!owner || !chatId) return defaultAppearance();
    const key = manifestKey(owner, chatId);
    const run = invoke();
    let value = appearanceMemory.get(key);
    if (typeof run === "function") {
      try {
        const base = await baseDir();
        const path = await appearancePath(owner, chatId, base);
        value = await readJson(path, defaultAppearance(), appearanceMemory, key);
      } catch {
        value = appearanceMemory.get(key) || defaultAppearance();
      }
    }
    return normalizeAppearance(value);
  }

  async function saveAppearance(userId, chatId, patch) {
    const owner = userId || getUserId?.();
    if (!owner || !chatId) throw new Error("Abra uma conversa antes de personalizar.");

    const current = await getAppearance(owner, chatId);
    const next = normalizeAppearance({
      ...current,
      ...(patch || {}),
      updatedAt: new Date().toISOString(),
    });

    await ensureDir(owner, chatId);
    const key = manifestKey(owner, chatId);
    const base = await baseDir();
    const path = await appearancePath(owner, chatId, base);
    await writeJson(path, next, appearanceMemory, key);
    return next;
  }

  async function renameAttachment(userId, chatId, attachmentId, nextName) {
    const owner = userId || getUserId?.();
    if (!owner || !chatId || !attachmentId) return null;
    const records = await readManifest(owner, chatId);
    const index = records.findIndex(item => item?.id === attachmentId);
    if (index < 0) return null;

    const current = records[index];
    const originalName = renameDisplayName(nextName, current.ext);
    const updatedAt = new Date().toISOString();
    const next = normalizeRecord({
      ...current,
      originalName,
      original_name: originalName,
      updatedAt,
      updated_at: updatedAt,
    });
    const updated = [...records];
    updated[index] = next;
    await writeManifest(owner, chatId, updated);
    logMedia(null, "store.rename", { id: attachmentId, originalName });
    return next;
  }

  async function deleteAttachment(userId, chatId, attachmentId) {
    const owner = userId || getUserId?.();
    const resolved = await resolvePath(owner, chatId, attachmentId);
    if (!resolved) return null;

    const records = await readManifest(owner, chatId);
    const index = records.findIndex(item => item?.id === attachmentId);
    if (index < 0) return null;

    const record = records[index];
    const updated = records.filter(item => item?.id !== attachmentId);
    await writeManifest(owner, chatId, updated);

    let fileRemoved = false;
    try {
      await localFs.removeSafe?.(resolved.path);
      fileRemoved = true;
    } catch (error) {
      const msg = String(error?.message || error || "").toLowerCase();
      const missing = msg.includes("not found") || msg.includes("no such file") || msg.includes("enoent") || msg.includes("does not exist") || msg.includes("os error 2");
      if (missing) {
        logMedia(null, "store.delete.missing_file", { id: attachmentId, path: resolved.path }, "warn");
        fileRemoved = true;
      } else {
        logMedia(null, "store.delete.file_failed", { id: attachmentId, message: String(error?.message || error) }, "warn");
      }
    }
    fileMemory.delete(resolved.path);
    logMedia(null, "store.deleted", { id: attachmentId, fileRemoved, remaining: updated.length });
    return { record, fileRemoved };
  }

  async function pinnedAttachmentsPath(userId, chatId, base) {
    return joinPath(
      base,
      "nomande",
      "users",
      safeSegment(userId),
      "chats",
      safeSegment(chatId),
      "attachments",
      "pinned_attachments.json"
    );
  }

  async function getPinnedAttachments(userId, chatId) {
    const owner = userId || getUserId?.();
    if (!owner || !chatId) return [];
    const key = `pins:${manifestKey(owner, chatId)}`;
    let value = pinnedMemory.get(key);
    const run = invoke();
    if (typeof run === "function") {
      try {
        const base = await baseDir();
        const path = await pinnedAttachmentsPath(owner, chatId, base);
        value = await readJson(path, [], pinnedMemory, key);
      } catch {
        value = pinnedMemory.get(key) || [];
      }
    }
    if (!Array.isArray(value)) return [];
    return value.filter(item =>
      item && typeof item.attachment_id === "string" && item.attachment_id
    );
  }

  async function savePinnedAttachments(userId, chatId, pins) {
    const owner = userId || getUserId?.();
    if (!owner || !chatId) return false;
    const list = Array.isArray(pins)
      ? pins.filter(item => item && typeof item.attachment_id === "string" && item.attachment_id)
      : [];
    const key = `pins:${manifestKey(owner, chatId)}`;
    const previous = pinnedMemory.get(key);
    const run = invoke();
    pinnedMemory.set(key, list);
    if (typeof run !== "function") return true;
    try {
      await ensureDir(owner, chatId);
      const base = await baseDir();
      const path = await pinnedAttachmentsPath(owner, chatId, base);
      await writeJson(path, list, pinnedMemory, key);
      return true;
    } catch (error) {
      if (previous) pinnedMemory.set(key, previous);
      else pinnedMemory.delete(key);
      logMedia(null, "store.pinned_attachments.failed", { message: String(error?.message || error) }, "error");
      return false;
    }
  }

  async function debugBaseDir() {
    return baseDir();
  }

  async function debugProbePath(userId, chatId, name = "probe") {
    const base = await baseDir();
    return joinPath(base, "nomande", "users", safeSegment(userId), "chats", safeSegment(chatId), "attachments", `${safeSegment(name)}.bin`);
  }

  async function debugWriteReadRemove(path, bytes, ctx) {
    const data = toBytes(bytes);
    await localFs.mkdirSafe(joinPath(String(path).replace(/\\/g, "/").split("/").slice(0, -1).join("/")), ctx);
    await localFs.writeBytes(path, data, ctx);
    const back = toBytes(await localFs.readBytes(path, ctx));
    const same = back.byteLength === data.byteLength && Array.from(back).every((v, i) => v === data[i]);
    logMedia(ctx, "store.probe.compare", { path, wrote: data.byteLength, read: back.byteLength, same });
    if (!same) throw new Error(`Leitura diferente da escrita (wrote=${data.byteLength} read=${back.byteLength}).`);
    try { await localFs.removeSafe?.(path, ctx); } catch { /* best effort */ }
    return { same, byteLength: data.byteLength };
  }

  return {
    save,
    list,
    getAttachment,
    resolvePath,
    readAttachment,
    readBytes,
    getAppearance,
    saveAppearance,
    renameAttachment,
    deleteAttachment,
    getPinnedAttachments,
    savePinnedAttachments,
    debugBaseDir,
    debugProbePath,
    debugWriteReadRemove,
  };
}
