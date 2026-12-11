// Rascunhos do compositor por conversa.
//
// Ficam separados de `nomande.data` (não são conteúdo salvo), são isolados por
// conta e removidos no logout. O texto é Markdown puro, nunca HTML.

import { draftsKey } from "./keys.js";

function readMap(ns) {
  if (!ns) return {};
  try {
    const parsed = JSON.parse(localStorage.getItem(draftsKey(ns)));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : {};
  } catch {
    return {};
  }
}

export function createDraftsStore(ctx, { reportWriteError }) {
  function writeMap(map, ns = ctx.namespace) {
    if (!ns) return false;

    try {
      const clean = Object.fromEntries(
        Object.entries(map).filter(
          ([chatId, text]) =>
            typeof chatId === "string" &&
            chatId &&
            typeof text === "string" &&
            text.trim()
        )
      );

      if (Object.keys(clean).length === 0) {
        localStorage.removeItem(draftsKey(ns));
      } else {
        localStorage.setItem(draftsKey(ns), JSON.stringify(clean));
      }
      return true;
    } catch (error) {
      reportWriteError("Não foi possível salvar o rascunho.", error);
      return false;
    }
  }

  return {
    getDraft(chatId) {
      if (!chatId) return "";
      const value = readMap(ctx.namespace)[chatId];
      return typeof value === "string" ? value : "";
    },

    saveDraft(chatId, value) {
      if (!chatId) return false;
      const map = readMap(ctx.namespace);
      if (typeof value === "string" && value.trim()) map[chatId] = value;
      else delete map[chatId];
      return writeMap(map);
    },

    clearDrafts(ns = ctx.namespace) {
      if (!ns) return;
      localStorage.removeItem(draftsKey(ns));
    },
  };
}
