// Desserializadores dos estados que não têm serializer próprio no módulo
// `serializer.js` (revisões e conflitos). Falhas de leitura viram estado vazio
// para não impedir o app de abrir.

import {
  emptyConflicts,
  emptyRevisions,
  normalizeConflicts,
  normalizeRevisions,
} from "./model.js";

export function deserializeRevisions(raw) {
  if (!raw) return emptyRevisions();
  try {
    return normalizeRevisions(JSON.parse(raw));
  } catch {
    return emptyRevisions();
  }
}

export function deserializeConflicts(raw) {
  if (!raw) return emptyConflicts();
  try {
    return normalizeConflicts(JSON.parse(raw));
  } catch {
    return emptyConflicts();
  }
}
