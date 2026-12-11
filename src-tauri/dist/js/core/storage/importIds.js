// Preparação de backups importados.
//
// Os ids são chave primária no Supabase. Um backup de outra conta pode trazer
// um id que já existe no aparelho em outra conta; nesse caso o registro é
// remapeado para um id novo antes de ser gravado. Ids repetidos dentro do
// próprio arquivo são recusados (não há como saber a qual conversa pertencem).

import { uid } from "../dom.js";
import { deserializeData } from "./serializer.js";
import { DATA_KEY } from "./keys.js";

function collectIdsFromOtherAccounts(namespace) {
  const used = {
    chats: new Set(),
    messages: new Set(),
    tags: new Set(),
  };

  Object.keys(localStorage).forEach(key => {
    if (!key.startsWith(`${DATA_KEY}.`)) return;
    const other = key.slice(DATA_KEY.length + 1);
    if (!other || other === namespace) return;

    const parsed = deserializeData(localStorage.getItem(key));
    if (!parsed) return;

    parsed.chats.forEach(chat => used.chats.add(chat.id));
    Object.values(parsed.messages).forEach(list => {
      list.forEach(message => used.messages.add(message.id));
    });
    Object.values(parsed.tags).forEach(list => {
      list.forEach(tag => used.tags.add(tag.id));
    });
  });

  return used;
}

function hasDuplicateIds(values) {
  const seen = new Set();
  for (const value of values) {
    if (seen.has(value)) return true;
    seen.add(value);
  }
  return false;
}

function uniqueId(prefix, used) {
  let id = `${prefix}-${uid()}`;
  while (used.has(id)) id = `${prefix}-${uid()}`;
  used.add(id);
  return id;
}

export function prepareImportedData(data, namespace) {
  const messageIds = Object.values(data.messages).flat().map(message => message.id);
  const tagIds = Object.values(data.tags).flat().map(tag => tag.id);

  if (
    hasDuplicateIds(data.chats.map(chat => chat.id)) ||
    hasDuplicateIds(messageIds) ||
    hasDuplicateIds(tagIds)
  ) {
    return null;
  }

  const used = collectIdsFromOtherAccounts(namespace);
  const chatIds = new Map();
  let remapped = 0;

  const chats = data.chats.map(chat => {
    if (!used.chats.has(chat.id)) return chat;
    const id = uniqueId("c", used.chats);
    chatIds.set(chat.id, id);
    remapped += 1;
    return { ...chat, id };
  });

  const messages = {};
  Object.entries(data.messages).forEach(([chatId, list]) => {
    const targetChatId = chatIds.get(chatId) || chatId;
    messages[targetChatId] = list.map(message => {
      if (!used.messages.has(message.id)) return message;
      remapped += 1;
      return { ...message, id: uniqueId("m", used.messages) };
    });
  });

  const tags = {};
  Object.entries(data.tags).forEach(([chatId, list]) => {
    const targetChatId = chatIds.get(chatId) || chatId;
    tags[targetChatId] = list.map(tag => {
      if (!used.tags.has(tag.id)) return tag;
      remapped += 1;
      return { ...tag, id: uniqueId("t", used.tags) };
    });
  });

  return {
    data: { chats, messages, tags },
    remapped,
  };
}
