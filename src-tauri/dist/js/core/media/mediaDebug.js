const MAX_LOGS = 80;
const state = {
  logs: [],
  lastError: null,
  lastImport: null,
};

function now() {
  return new Date().toISOString();
}

function safePreview(value) {
  if (value == null) return value;
  if (typeof value === "string") {
    return value.length > 240 ? `${value.slice(0, 240)}…` : value;
  }
  if (value instanceof ArrayBuffer) return { type: "ArrayBuffer", byteLength: value.byteLength };
  if (value instanceof Uint8Array) return { type: "Uint8Array", byteLength: value.byteLength };
  if (Array.isArray(value)) return { type: "Array", length: value.length, sample: value.slice(0, 8) };
  if (typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === "bytes" || k === "data" || k === "contents" || k === "raw") {
        out[k] = safePreview(v);
      } else if (typeof v === "string" && v.length > 240) {
        out[k] = `${v.slice(0, 240)}…`;
      } else {
        out[k] = v;
      }
    }
    return out;
  }
  return value;
}

export function createMediaAttempt(kind) {
  const id = `imp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const startedAt = Date.now();
  const ctx = { id, kind, startedAt };
  logMedia(ctx, "start", { kind });
  return ctx;
}

export function logMedia(ctx, stage, details = {}, level = "info") {
  const entry = {
    ts: now(),
    level,
    id: ctx?.id || null,
    kind: ctx?.kind || null,
    stage,
    ms: ctx?.startedAt ? Date.now() - ctx.startedAt : null,
    details: safePreview(details),
  };
  state.logs.push(entry);
  if (state.logs.length > MAX_LOGS) state.logs.splice(0, state.logs.length - MAX_LOGS);
  if (level === "error") state.lastError = entry;
  state.lastImport = entry;
  const prefix = `[nomande][media][${entry.id || "?"}][${stage}]`;
  if (level === "error") console.error(prefix, entry.details);
  else if (level === "warn") console.warn(prefix, entry.details);
  else console.info(prefix, entry.details);
  try {
    globalThis.__nomandeMediaDebug = {
      logs: state.logs.slice(),
      lastError: state.lastError,
      lastImport: state.lastImport,
    };
  } catch {
    // ignore
  }
  return entry;
}

export function mediaError(ctx, stage, error, extra = {}) {
  const details = {
    ...extra,
    message: error?.message || String(error),
    name: error?.name || "Error",
    stack: typeof error?.stack === "string" ? error.stack.split("\n").slice(0, 6).join("\n") : null,
    cause: error?.cause?.message || error?.cause || null,
  };
  logMedia(ctx, stage, details, "error");
  const err = error instanceof Error ? error : new Error(details.message);
  err.mediaStage = stage;
  err.mediaAttemptId = ctx?.id || null;
  if (!err.message.includes(`[${stage}]`)) {
    err.message = `[${stage}] ${err.message}`;
  }
  return err;
}

export function getMediaDebug() {
  return { ...state, logs: state.logs.slice() };
}
