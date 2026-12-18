// Seleção de arquivos com SAF no Android (via plugin dialog) e fallback por
// <input type="file"> no navegador. Nenhum caminho original é persistido: o
// arquivo escolhido é apenas a origem da cópia privada.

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

export function createFilePicker({ store } = {}) {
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
        fileAccessMode: "copy",
        filters: PICKER_FILTERS[kind] || [],
      },
    });
    if (!selected || Array.isArray(selected)) return null;
    const path = String(selected);
    const name = baseName(path);
    return {
      source: "native",
      path,
      name,
      mimeType: mimeFromName(name),
      size: null,
    };
  }

  async function read(picked) {
    if (!picked) return new Uint8Array(0);
    if (picked.source === "file" && picked.file) {
      return new Uint8Array(await picked.file.arrayBuffer());
    }
    if (typeof store?.readBytes === "function") return store.readBytes(picked.path);
    const run = invoke();
    if (typeof run !== "function") return new Uint8Array(0);
    const raw = await run("plugin:fs|read_file", { path: String(picked.path) });
    if (raw instanceof Uint8Array) return raw;
    if (Array.isArray(raw)) return Uint8Array.from(raw);
    return new Uint8Array(0);
  }

  return { pick, read };
}
