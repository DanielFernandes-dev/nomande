// Ponte única para leitura/escrita binária do plugin FS.
// O invoke cru do Tauri 2 devolve ArrayBuffer nas leituras e exige path/options
// nos headers da escrita; a API oficial __TAURI__.fs já faz essa conversão.

import { logMedia, mediaError } from "./mediaDebug.js";

function invoke() {
  return globalThis.__TAURI__?.core?.invoke;
}

export function toBytes(value) {
  if (value instanceof Uint8Array) return value;
  if (Array.isArray(value)) return Uint8Array.from(value);
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (value && typeof value === "object" && typeof value.byteLength === "number" && typeof value.slice === "function") {
    // ArrayBufferLike / Buffer-ish
    try { return new Uint8Array(value); } catch { /* ignore */ }
  }
  return new Uint8Array(0);
}

function asErrorMessage(error) {
  return error?.message || String(error);
}

function isMissingFileError(message) {
  const m = String(message || "").toLowerCase();
  return m.includes("not found") || m.includes("no such file") || m.includes("enoent") || m.includes("does not exist") || m.includes("os error 2");
}

export function createLocalFs() {
  async function readBytes(path, ctx) {
    const target = String(path);
    const attempts = [];
    const fs = globalThis.__TAURI__?.fs;
    if (typeof fs?.readFile === "function") {
      attempts.push({ api: "tauri.fs.readFile", run: () => fs.readFile(target) });
    }
    attempts.push({
      api: "plugin:fs|read_file",
      run: () => {
        const run = invoke();
        if (typeof run !== "function") throw new Error("Tauri invoke indisponível.");
        return run("plugin:fs|read_file", { path: target });
      },
    });

    const errors = [];
    for (const attempt of attempts) {
      try {
        logMedia(ctx, "fs.read.start", { api: attempt.api, pathPrefix: target.slice(0, 32) });
        const raw = await attempt.run();
        const bytes = toBytes(raw);
        logMedia(ctx, "fs.read.done", {
          api: attempt.api,
          rawType: raw instanceof ArrayBuffer ? "ArrayBuffer" : Array.isArray(raw) ? "Array" : raw?.constructor?.name || typeof raw,
          byteLength: bytes.byteLength,
        });
        if (bytes.byteLength > 0 || attempts.length === 1) return bytes;
        errors.push({ api: attempt.api, message: "0 bytes" });
      } catch (error) {
        const message = asErrorMessage(error);
        errors.push({ api: attempt.api, message });
        logMedia(ctx, "fs.read.failed_attempt", { api: attempt.api, message }, isMissingFileError(message) ? "warn" : "error");
      }
    }
    const msg = `Falha ao ler arquivo. ${errors.map(e => `${e.api}: ${e.message}`).join(" | ")}`;
    const missing = errors.length > 0 && errors.every(e => isMissingFileError(e.message));
    const err = new Error(msg);
    if (missing) {
      logMedia(ctx, "fs.read.missing", { pathPrefix: target.slice(0, 32), message: msg }, "warn");
      err.mediaStage = "fs.read";
      err.mediaAttemptId = ctx?.id || null;
      throw err;
    }
    throw mediaError(ctx, "fs.read", err, { pathPrefix: target.slice(0, 32) });
  }

  async function writeBytes(path, bytes, ctx) {
    const target = String(path);
    const data = toBytes(bytes);
    const attempts = [];
    const fs = globalThis.__TAURI__?.fs;
    if (typeof fs?.writeFile === "function") {
      attempts.push({ api: "tauri.fs.writeFile", run: () => fs.writeFile(target, data) });
    }
    attempts.push({
      api: "plugin:fs|write_file",
      run: () => {
        const run = invoke();
        if (typeof run !== "function") throw new Error("Tauri invoke indisponível.");
        return run("plugin:fs|write_file", data, {
          headers: { path: encodeURIComponent(target) },
        });
      },
    });

    const errors = [];
    for (const attempt of attempts) {
      try {
        logMedia(ctx, "fs.write.start", { api: attempt.api, path: target, byteLength: data.byteLength });
        const result = await attempt.run();
        logMedia(ctx, "fs.write.done", { api: attempt.api, path: target, byteLength: data.byteLength });
        return result;
      } catch (error) {
        const message = asErrorMessage(error);
        errors.push({ api: attempt.api, message });
        logMedia(ctx, "fs.write.failed_attempt", { api: attempt.api, path: target, message }, "error");
      }
    }
    throw mediaError(ctx, "fs.write", new Error(`Falha ao gravar arquivo. ${errors.map(e => `${e.api}: ${e.message}`).join(" | ")}`), { path: target, byteLength: data.byteLength });
  }

  async function mkdirSafe(path, ctx) {
    const target = String(path);
    const run = invoke();
    const fs = globalThis.__TAURI__?.fs;
    const attempts = [];
    if (typeof fs?.mkdir === "function") {
      attempts.push({ api: "tauri.fs.mkdir", run: () => fs.mkdir(target, { recursive: true }) });
    }
    if (typeof run === "function") {
      attempts.push({ api: "plugin:fs|mkdir(options)", run: () => run("plugin:fs|mkdir", { path: target, options: { recursive: true } }) });
      attempts.push({ api: "plugin:fs|mkdir(flat)", run: () => run("plugin:fs|mkdir", { path: target, recursive: true }) });
    }
    if (!attempts.length) return;
    const errors = [];
    for (const attempt of attempts) {
      try {
        logMedia(ctx, "fs.mkdir.start", { api: attempt.api, path: target });
        await attempt.run();
        logMedia(ctx, "fs.mkdir.done", { api: attempt.api, path: target });
        return;
      } catch (error) {
        const message = asErrorMessage(error);
        errors.push({ api: attempt.api, message });
        logMedia(ctx, "fs.mkdir.failed_attempt", { api: attempt.api, path: target, message }, "error");
      }
    }
    throw mediaError(ctx, "fs.mkdir", new Error(`Falha ao criar pasta. ${errors.map(e => `${e.api}: ${e.message}`).join(" | ")}`), { path: target });
  }

  async function existsSafe(path, ctx) {
    const target = String(path);
    const fs = globalThis.__TAURI__?.fs;
    if (typeof fs?.exists === "function") {
      try {
        const value = await fs.exists(target);
        logMedia(ctx, "fs.exists", { api: "tauri.fs.exists", path: target, exists: !!value });
        return !!value;
      } catch (error) {
        logMedia(ctx, "fs.exists.failed", { api: "tauri.fs.exists", path: target, message: asErrorMessage(error) }, "error");
      }
    }
    const run = invoke();
    if (typeof run === "function") {
      try {
        const value = await run("plugin:fs|exists", { path: target });
        logMedia(ctx, "fs.exists", { api: "plugin:fs|exists", path: target, exists: !!value });
        return !!value;
      } catch (error) {
        logMedia(ctx, "fs.exists.failed", { api: "plugin:fs|exists", path: target, message: asErrorMessage(error) }, "error");
      }
    }
    return null;
  }

  async function removeSafe(path, ctx) {
    const target = String(path);
    const fs = globalThis.__TAURI__?.fs;
    if (typeof fs?.remove === "function") {
      await fs.remove(target);
      return;
    }
    const run = invoke();
    if (typeof run === "function") await run("plugin:fs|remove", { path: target });
  }

  return { readBytes, writeBytes, mkdirSafe, existsSafe, removeSafe };
}
