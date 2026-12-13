// Store dos dados do usuário (`nomande.data*`). O cache é invalidado ao trocar
// de namespace; toda gravação é conferida e relida.

import {
  defaultData,
  hasContent,
  normalizeData,
  summarizeData,
} from "./model.js";
import { DATA_KEY } from "./keys.js";
import { deserializeData, serializeData } from "./serializer.js";
import { prepareImportedData } from "./importIds.js";
import { writeVerified } from "./verified.js";

export function createDataStore(ctx, { reportWriteError }) {
  let lastImportReport = null;

  function load() {
    if (!ctx.cache) {
      const parsed = deserializeData(localStorage.getItem(ctx.dataKey()));
      ctx.cache = parsed || defaultData();
    }
    return ctx.cache;
  }

  function persist(next, key = ctx.dataKey()) {
    return writeVerified(
      key,
      serializeData(next),
      deserializeData,
      next,
      "Falha ao confirmar a gravação dos dados."
    );
  }

  function save() {
    try {
      ctx.cache = persist(ctx.cache);
      return true;
    } catch (error) {
      // Volta ao que está em disco para que a próxima leitura não devolva o
      // objeto parcial que acabou de falhar.
      ctx.cache = deserializeData(localStorage.getItem(ctx.dataKey())) || defaultData();
      reportWriteError(
        "Não foi possível salvar os dados. A alteração não foi aplicada.",
        error
      );
      return false;
    }
  }

  return {
    hasData(ns = ctx.namespace) {
      return localStorage.getItem(ctx.dataKey(ns)) !== null;
    },

    hasPreAccountData() {
      return hasContent(deserializeData(localStorage.getItem(DATA_KEY)));
    },

    readPreAccountData() {
      return deserializeData(localStorage.getItem(DATA_KEY)) || defaultData();
    },

    countPreAccountData() {
      return summarizeData(deserializeData(localStorage.getItem(DATA_KEY)));
    },

    adoptPreAccountData() {
      if (!ctx.namespace) return false;

      const raw = localStorage.getItem(DATA_KEY);
      const parsed = deserializeData(raw);
      if (raw !== null && !parsed) return false;

      try {
        ctx.cache = persist(parsed || defaultData());
        return true;
      } catch (error) {
        ctx.cache = null;
        reportWriteError("Não foi possível adotar os dados do aparelho.", error);
        return false;
      }
    },

    discardPreAccountData() {
      localStorage.removeItem(DATA_KEY);
    },

    getAll() {
      return load();
    },

    replaceAll(next) {
      const parsed = normalizeData(next);
      if (!parsed) return null;

      try {
        ctx.cache = persist(parsed);
        return ctx.cache;
      } catch (error) {
        ctx.cache = null;
        reportWriteError("Não foi possível substituir os dados.", error);
        return null;
      }
    },

    getChats() {
      return load().chats;
    },

    saveChats(chats) {
      load().chats = chats;
      return save();
    },

    getMessages(chatId) {
      return load().messages[chatId] || [];
    },

    saveMessages(chatId, messages) {
      load().messages[chatId] = messages;
      return save();
    },

    getTags(chatId) {
      return load().tags[chatId] || [];
    },

    saveTags(chatId, tags) {
      load().tags[chatId] = tags;
      return save();
    },

    getPinned(chatId) {
      return load().pinned_messages[chatId] || [];
    },

    savePinned(chatId, pins) {
      load().pinned_messages[chatId] = pins;
      return save();
    },

    getTotalMessages() {
      return summarizeData(load()).messages;
    },

    export() {
      return serializeData(load(), 2);
    },

    import(json) {
      lastImportReport = null;

      try {
        const parsed = normalizeData(JSON.parse(json));
        if (!parsed) return false;

        const prepared = prepareImportedData(parsed, ctx.namespace);
        if (!prepared) return false;

        ctx.cache = persist(prepared.data);
        lastImportReport = { remapped: prepared.remapped };
        return true;
      } catch (error) {
        ctx.cache = null;
        reportWriteError("Erro ao importar dados", error);
        return false;
      }
    },

    getLastImportReport() {
      return lastImportReport;
    },
  };
}
