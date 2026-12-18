import { uid } from "../dom.js";
import { MEDIA_LIMITS } from "./mediaValidator.js";

// Cópia privada dos anexos. Os bytes ficam fora do localStorage e fora da
// outbox; aqui só existe um manifesto pequeno, isolado por conta e conversa.
// No navegador (testes headless) o manifesto fica em memória e os bytes não
// são gravados em disco.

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

export function createLocalFileStore({ getUserId } = {}) {
  const memory = new Map();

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
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      if (String(error?.message || error).includes("not found")) return [];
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
    records.push(record);
    await writeManifest(owner, chatId, records);
    return record;
  }

  async function list(userId, chatId) {
    const owner = userId || getUserId?.();
    if (!owner || !chatId) return [];
    return readManifest(owner, chatId);
  }

  async function readFile(record) {
    const run = invoke();
    if (typeof run !== "function") return new Uint8Array(0);
    const base = await baseDir();
    return toBytes(
      await run("plugin:fs|read_file", {
        path: joinPath(base, "nomande", record.storagePath),
      })
    );
  }

  return {
    save,
    list,
    readFile,
    // Exposto para o seletor ler o arquivo escolhido pelo SAF no Android.
    readBytes(path) {
      const run = invoke();
      if (typeof run !== "function") return Promise.resolve(new Uint8Array(0));
      return run("plugin:fs|read_file", { path: String(path) }).then(toBytes);
    },
  };
}
