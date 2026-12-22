// Seleção de arquivos com SAF no Android (via plugin dialog) e fallback por
// <input type="file"> no navegador. Nenhum caminho original é persistido: o
// arquivo escolhido é apenas a origem da cópia privada.

import { createLocalFs, toBytes } from "./localFs.js";
import { logMedia, mediaError } from "./mediaDebug.js";

export const PICKER_FILTERS = Object.freeze({
  image: [
    {
      name: "Imagens",
      extensions: [
        "image/jpeg",
        "image/png",
        "image/webp",
        "jpg",
        "jpeg",
        "png",
        "webp",
      ],
    },
  ],
  pdf: [
    {
      name: "Documentos PDF",
      extensions: ["application/pdf", "pdf"],
    },
  ],
});

const ACCEPT = Object.freeze({
  image: "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp",
  pdf: "application/pdf,.pdf",
});

function baseName(path) {
  const value = String(path ?? "");
  const segment = value.split(/[\\/]/).pop() || value;
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function mimeFromName(name) {
  const ext = String(name).split(".").pop()?.toLowerCase();
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  if (ext === "pdf") return "application/pdf";
  return "";
}

function pickWithInput(kind, ctx) {
  return new Promise(resolve => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ACCEPT[kind] || "";
    input.style.display = "none";
    document.body.appendChild(input);

    let settled = false;
    function finish(value) {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(value);
    }

    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (!file) {
        logMedia(ctx, "picker.cancelled", { source: "input" });
        return finish(null);
      }
      const result = {
        source: "file",
        file,
        name: file.name,
        mimeType: file.type || mimeFromName(file.name),
        size: file.size,
        path: null,
      };
      logMedia(ctx, "picker.selected", { source: "file", name: result.name, mimeType: result.mimeType, size: result.size });
      finish(result);
    });
    input.click();
  });
}

function selectionShape(selected) {
  if (selected == null) return { type: "null" };
  if (Array.isArray(selected)) return { type: "array", length: selected.length, first: selectionShape(selected[0]) };
  if (typeof selected === "string") return { type: "string", prefix: selected.slice(0, 32), length: selected.length };
  if (typeof selected === "object") {
    return {
      type: "object",
      keys: Object.keys(selected).slice(0, 20),
      pathType: typeof selected.path,
      fileType: typeof selected.file,
      uriType: typeof selected.uri,
      urlType: typeof selected.url,
      name: selected.name ?? null,
      mimeType: selected.mimeType ?? selected.mime_type ?? null,
      size: selected.size ?? null,
    };
  }
  return { type: typeof selected };
}

function normalizeNativeSelection(selected) {
  if (selected == null) return null;
  const value = Array.isArray(selected) ? selected[0] : selected;
  if (value == null) return null;
  if (typeof value === "string") return { path: value, name: baseName(value), raw: value };
  if (typeof value === "object") {
    const path = value.path || value.file || value.uri || value.url || "";
    if (!path) return null;
    return {
      path: String(path),
      name: String(value.name || baseName(path)),
      mimeType: String(value.mimeType || value.mime_type || ""),
      size: Number.isFinite(Number(value.size)) ? Number(value.size) : null,
      rawKeys: Object.keys(value).slice(0, 20),
    };
  }
  return null;
}

function pathPrefix(value) {
  const s = String(value || "");
  const idx = s.indexOf(":");
  if (idx > 0 && idx < 20) return s.slice(0, idx + 1);
  return s.slice(0, 1) === "/" ? "/" : "";
}

export function createFilePicker({ store, fs } = {}) {
  const localFs = fs || createLocalFs();

  function invoke() {
    return globalThis.__TAURI__?.core?.invoke;
  }

  async function pick(kind, ctx) {
    const run = invoke();
    if (typeof run !== "function") {
      logMedia(ctx, "picker.mode", { mode: "html-input" });
      return pickWithInput(kind, ctx);
    }

    logMedia(ctx, "picker.open", { mode: "tauri-dialog", kind });
    let selected;
    try {
      selected = await run("plugin:dialog|open", {
        options: {
          title: kind === "pdf" ? "Selecionar documento PDF" : "Selecionar imagem",
          multiple: false,
          directory: false,
          filters: PICKER_FILTERS[kind] || [],
        },
      });
    } catch (error) {
      throw mediaError(ctx, "picker.open", error, { kind });
    }

    logMedia(ctx, "picker.result", { shape: selectionShape(selected) });
    const normalized = normalizeNativeSelection(selected);
    if (!normalized) {
      logMedia(ctx, "picker.cancelled", { reason: "empty-or-unrecognized" });
      return null;
    }
    const name = normalized.name || (kind === "pdf" ? "documento.pdf" : "imagem");
    const result = {
      source: "native",
      path: normalized.path,
      name,
      mimeType: normalized.mimeType || mimeFromName(name),
      size: normalized.size ?? null,
    };
    logMedia(ctx, "picker.normalized", {
      source: result.source,
      pathPrefix: pathPrefix(result.path),
      hasContentUri: String(result.path).startsWith("content://"),
      name: result.name,
      mimeType: result.mimeType,
      size: result.size,
      rawKeys: normalized.rawKeys || null,
    });
    return result;
  }

  async function read(picked, ctx) {
    if (!picked) return new Uint8Array(0);
    if (picked.source === "file" && picked.file) {
      try {
        const bytes = new Uint8Array(await picked.file.arrayBuffer());
        logMedia(ctx, "read.done", { api: "File.arrayBuffer", byteLength: bytes.byteLength, head: Array.from(bytes.slice(0, 8)) });
        return bytes;
      } catch (error) {
        throw mediaError(ctx, "read.file", error, { name: picked.name });
      }
    }
    const path = String(picked.path || "");
    logMedia(ctx, "read.start", { pathPrefix: pathPrefix(path), hasContentUri: path.startsWith("content://") });
    try {
      const bytes = toBytes(await localFs.readBytes(path, ctx));
      logMedia(ctx, "read.done", { api: "localFs.readBytes", byteLength: bytes.byteLength, head: Array.from(bytes.slice(0, 8)) });
      if (!bytes.byteLength) throw new Error("Leitura retornou 0 bytes.");
      return bytes;
    } catch (error) {
      if (error?.mediaStage) throw error;
      throw mediaError(ctx, "read.failed", error, { pathPrefix: pathPrefix(path) });
    }
  }

  return { pick, read };
}
