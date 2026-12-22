// Seleção de arquivos com SAF no Android (via plugin dialog) e fallback por
// <input type="file"> no navegador. Nenhum caminho original é persistido: o
// arquivo escolhido é apenas a origem da cópia privada.

import { createLocalFs, toBytes } from "./localFs.js";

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

function pickWithInput(kind) {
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
      if (!file) return finish(null);
      finish({
        source: "file",
        file,
        name: file.name,
        mimeType: file.type || mimeFromName(file.name),
        size: file.size,
        path: null,
      });
    });
    input.click();
  });
}

function normalizeNativeSelection(selected) {
  if (selected == null) return null;
  const value = Array.isArray(selected) ? selected[0] : selected;
  if (value == null) return null;
  if (typeof value === "string") return { path: value, name: baseName(value) };
  if (typeof value === "object") {
    const path = value.path || value.file || value.uri || value.url || "";
    if (!path) return null;
    return {
      path: String(path),
      name: String(value.name || baseName(path)),
      mimeType: String(value.mimeType || value.mime_type || ""),
      size: Number.isFinite(Number(value.size)) ? Number(value.size) : null,
    };
  }
  return null;
}

export function createFilePicker({ store, fs } = {}) {
  const localFs = fs || createLocalFs();

  function invoke() {
    return globalThis.__TAURI__?.core?.invoke;
  }

  async function pick(kind) {
    const run = invoke();
    if (typeof run !== "function") return pickWithInput(kind);

    const selected = await run("plugin:dialog|open", {
      options: {
        title: kind === "pdf" ? "Selecionar documento PDF" : "Selecionar imagem",
        multiple: false,
        directory: false,
        filters: PICKER_FILTERS[kind] || [],
      },
    });
    const normalized = normalizeNativeSelection(selected);
    if (!normalized) return null;
    const name = normalized.name || (kind === "pdf" ? "documento.pdf" : "imagem");
    return {
      source: "native",
      path: normalized.path,
      name,
      mimeType: normalized.mimeType || mimeFromName(name),
      size: normalized.size ?? null,
    };
  }

  async function read(picked) {
    if (!picked) return new Uint8Array(0);
    if (picked.source === "file" && picked.file) {
      return new Uint8Array(await picked.file.arrayBuffer());
    }
    if (typeof localFs?.readBytes === "function") {
      return toBytes(await localFs.readBytes(picked.path));
    }
    if (typeof store?.readBytes === "function") return toBytes(await store.readBytes(picked.path));
    return new Uint8Array(0);
  }

  return { pick, read };
}
