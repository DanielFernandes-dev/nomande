// Validação de arquivos de mídia antes de qualquer cópia local.
// A extensão e o MIME type são pistas; a assinatura real é o critério final.

export const MEDIA_LIMITS = Object.freeze({
  imageBytes: 10 * 1024 * 1024,
  pdfBytes: 20 * 1024 * 1024,
  maxAttachmentsPerChat: 100,
  cacheBytes: 100 * 1024 * 1024,
});

const TYPES = Object.freeze({
  jpg: { kind: "image", signature: "jpeg", mime: "image/jpeg", limit: MEDIA_LIMITS.imageBytes },
  jpeg: { kind: "image", signature: "jpeg", mime: "image/jpeg", limit: MEDIA_LIMITS.imageBytes },
  png: { kind: "image", signature: "png", mime: "image/png", limit: MEDIA_LIMITS.imageBytes },
  webp: { kind: "image", signature: "webp", mime: "image/webp", limit: MEDIA_LIMITS.imageBytes },
  pdf: { kind: "pdf", signature: "pdf", mime: "application/pdf", limit: MEDIA_LIMITS.pdfBytes },
});

const SIGNATURE_TO_TYPE = Object.freeze({
  jpeg: { kind: "image", ext: "jpg", mime: "image/jpeg", limit: MEDIA_LIMITS.imageBytes },
  png: { kind: "image", ext: "png", mime: "image/png", limit: MEDIA_LIMITS.imageBytes },
  webp: { kind: "image", ext: "webp", mime: "image/webp", limit: MEDIA_LIMITS.imageBytes },
  pdf: { kind: "pdf", ext: "pdf", mime: "application/pdf", limit: MEDIA_LIMITS.pdfBytes },
});

const ALIASES = Object.freeze({
  "image/jpg": "image/jpeg",
  "application/x-pdf": "application/pdf",
});

function byteArray(bytes) {
  if (bytes instanceof Uint8Array) return bytes;
  if (Array.isArray(bytes)) return Uint8Array.from(bytes);
  if (bytes instanceof ArrayBuffer) return new Uint8Array(bytes);
  return new Uint8Array(0);
}

function ascii(bytes, start, end) {
  let out = "";
  for (let index = start; index < end && index < bytes.length; index += 1) {
    out += String.fromCharCode(bytes[index]);
  }
  return out;
}

export function detectSignature(bytes) {
  const data = byteArray(bytes);
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) {
    return "jpeg";
  }
  if (
    data.length >= 8 &&
    data[0] === 0x89 &&
    ascii(data, 1, 4) === "PNG" &&
    data[4] === 0x0d &&
    data[5] === 0x0a &&
    data[6] === 0x1a &&
    data[7] === 0x0a
  ) {
    return "png";
  }
  if (data.length >= 12 && ascii(data, 0, 4) === "RIFF" && ascii(data, 8, 12) === "WEBP") {
    return "webp";
  }
  if (data.length >= 5 && ascii(data, 0, 5) === "%PDF-") {
    return "pdf";
  }
  return null;
}

function normalizeMime(value) {
  const raw = String(value ?? "").trim().toLowerCase().split(";")[0];
  if (!raw) return "";
  return ALIASES[raw] || raw;
}

function extensionFromName(name) {
  const fileName = String(name ?? "");
  if (!fileName.includes(".")) return "";
  return fileName.slice(fileName.lastIndexOf(".") + 1).toLowerCase();
}

export function validateMedia({ name = "", mimeType = "", size = null, bytes = null } = {}) {
  const ext = extensionFromName(name);
  const typeByExt = ext ? TYPES[ext] : null;
  if (ext && !typeByExt) {
    throw new Error("Tipo não suportado. Use JPEG, PNG, WebP ou PDF.");
  }

  const data = byteArray(bytes);
  const signature = detectSignature(data);
  if (!signature) {
    throw new Error("O conteúdo do arquivo não corresponde a uma imagem ou PDF suportado.");
  }

  if (typeByExt && signature !== typeByExt.signature) {
    throw new Error("O conteúdo do arquivo não corresponde ao tipo informado.");
  }

  const resolved = typeByExt
    ? { ...typeByExt, ext }
    : SIGNATURE_TO_TYPE[signature];
  if (!resolved) {
    throw new Error("Tipo não suportado. Use JPEG, PNG, WebP ou PDF.");
  }

  const declaredMime = normalizeMime(mimeType);
  if (declaredMime && declaredMime !== resolved.mime) {
    throw new Error("O tipo informado pelo aparelho não corresponde ao arquivo.");
  }

  const sizeBytes = Number.isFinite(Number(size)) && Number(size) > 0
    ? Number(size)
    : data.byteLength;
  const limitLabel = resolved.kind === "pdf" ? "PDF" : "imagem";
  if (sizeBytes > resolved.limit) {
    throw new Error(
      `${limitLabel} grande demais. Limite de ${
        Math.round(resolved.limit / (1024 * 1024))
      } MB.`
    );
  }

  return {
    kind: resolved.kind,
    ext: resolved.ext,
    mimeType: resolved.mime,
    sizeBytes,
    signature,
  };
}
