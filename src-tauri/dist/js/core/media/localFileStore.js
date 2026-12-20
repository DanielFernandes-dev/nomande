import { uid } from "../dom.js";
import { MEDIA_LIMITS } from "./mediaValidator.js";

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
  return parts
    .map(part => String(part).replace(/^[\\/]+|[\\/]+$/g, ""))
    .filter(Boolean)
    .join("/");
}

function toBytes(value) {
  if (value instanceof Uint8Array) return value;
  if (Array.isArray(value)) return Uint8Array.from(value);
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  return new Uint8Array(0);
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

export function createLocalFileStore({ getUserId } = {}) {
  const memory = new Map();
  const appearanceMemory = new Map();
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
      const raw = await run("plugin:fs|read_file", { path });
      const text = new TextDecoder().decode(toBytes(raw));
      const parsed = JSON.parse(text || "null");
      const value = parsed ?? fallback;
      cache.set(key, value);
      return value;
    } catch {
      // Sem arquivo ainda, ou leitura indisponível: usa cache da sessão.
      return cache.get(key) ?? fallback;
    }
  }

  async function writeJson(path, value, cache, key) {
    cache.set(key, value);
    const run = invoke();
    if (typeof run !== "function") return;
    const contents = new TextEncoder().encode(JSON.stringify(value, null, 2));
    await run("plugin:fs|write_file", { path, contents: Array.from(contents) });
  }

  async function readManifest(userId, chatId) {
    const key = manifestKey(userId, chatId);
    const run = invoke();
    if (typeof run !== "function") return memory.get(key) || [];

    try {
      const base = await baseDir();
      const path = await manifestPath(userId, chatId, base);
      const raw = await run("plugin:fs|read_file", { path });
      const text = new TextDecoder().decode(toBytes(raw));
      const parsed = JSON.parse(text || "[]");
      const records = Array.isArray(parsed) ? parsed : [];
      memory.set(key, records);
      return records;
    } catch {
      return memory.get(key) || [];
    }
  }

  async function writeManifest(userId, chatId, records) {
    const memoryKey = manifestKey(userId, chatId);
    memory.set(memoryKey, records);
    const run = invoke();
    if (typeof run !== "function") return;

    const base = await baseDir();
    const path = await manifestPath(userId, chatId, base);
    const contents = new TextEncoder().encode(JSON.stringify(records, null, 2));
    await run("plugin:fs|write_file", { path, contents: Array.from(contents) });
  }

  async function ensureDir(userId, chatId) {
    const run = invoke();
    if (typeof run !== "function") return;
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
    await run("plugin:fs|mkdir", { path: dir, recursive: true });
  }

  async function save({ userId, chatId, bytes, ext, mimeType, sizeBytes, originalName, kind }) {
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

    await ensureDir(owner, chatId);

    const id = `att_${uid()}`;
    const storagePath = `users/${safeSegment(owner)}/chats/${safeSegment(chatId)}/attachments/${id}.${ext}`;
    const now = new Date().toISOString();
    const record = {
      id,
      chatId: safeSegment(chatId),
      originalName: String(originalName || id).slice(0, 180),
      mimeType,
      kind,
      ext,
      sizeBytes: sizeBytes || data.byteLength,
      storagePath,
      createdAt: now,
      updatedAt: now,
    };

    const run = invoke();
    if (typeof run === "function") {
      const base = await baseDir();
      await run("plugin:fs|write_file", {
        path: joinPath(base, "nomande", storagePath),
        contents: Array.from(data),
      });
    }
    const base = await baseDir();
    fileMemory.set(joinPath(base, "nomande", storagePath), data);
    records.push(record);
    await writeManifest(owner, chatId, records);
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

  async function readAttachment(owner, chatId, attachmentId) {
    const record = await getAttachment(owner, chatId, attachmentId);
    if (!record?.storagePath) return null;
    const base = await baseDir();
    const path = joinPath(base, "nomande", record.storagePath);
    let bytes = fileMemory.get(path);
    if (!bytes) {
      const run = invoke();
      if (typeof run !== "function") return null;
      try {
        bytes = toBytes(await run("plugin:fs|read_file", { path }));
      } catch {
        return null;
      }
    }
    if (!bytes?.byteLength) return null;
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

  return {
    save,
    list,
    getAttachment,
    readAttachment,
    getAppearance,
    saveAppearance,
  };
}
