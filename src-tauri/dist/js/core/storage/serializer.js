// Serialização do armazenamento local. Converte entre os objetos já validados
// pelo modelo e o texto gravado no `localStorage`.

import {
  parseCursors,
  parseData,
  parseOutbox,
  versionedData,
} from "./model.js";

export function serializeData(data, space = 0) {
  return JSON.stringify(versionedData(data), null, space);
}

export function deserializeData(raw) {
  return parseData(raw);
}

export function serializeOutbox(outbox) {
  return JSON.stringify(outbox);
}

export function deserializeOutbox(raw) {
  return parseOutbox(raw);
}

export function serializeCursors(cursors) {
  return JSON.stringify(cursors);
}

export function deserializeCursors(raw) {
  return parseCursors(raw);
}
