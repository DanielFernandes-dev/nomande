// Utilitários de cursor do pull. O cursor é composto por `updated_at` e `id`
// para não perder linhas empatadas na borda de uma página.

const EPOCH = "1970-01-01T00:00:00.000Z";
const PULL_OVERLAP_MS = 10_000;

export function cursorWithOverlap(cursor) {
  const value = typeof cursor === "string" ? cursor : cursor?.updated_at;
  const parsed = value ? Date.parse(value) : NaN;
  if (Number.isNaN(parsed)) return { updated_at: EPOCH, id: null };

  // A sobreposição reabre a janela: o `id` do cursor antigo não vale mais como
  // desempate, então o primeiro pull da rodada usa só `updated_at`.
  return { updated_at: new Date(parsed - PULL_OVERLAP_MS).toISOString(), id: null };
}

// Valores em filtros `or` do PostgREST precisam de aspas quando contêm
// vírgulas, parênteses ou outros caracteres reservados.
export function quoted(value) {
  return `"${String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}
