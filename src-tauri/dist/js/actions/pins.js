import { uid } from "../core/dom.js";
import { showToast } from "../core/toast.js";

// Fixações são referências à nota (`message_id`), não cópias do texto. A UI
// sempre lê o `content` atual, então editar a nota atualiza a prévia.

export function createPinActions(storage, changes = { record() {} }) {
  function canonicalId(messageId) {
    return `pin-${messageId}`;
  }

  // Deduplica por `message_id`: dois aparelhos offline podem criar ids
  // diferentes para a mesma nota antes do pull.
  function list(chatId) {
    if (!chatId) return [];
    const seen = new Set();
    return [...storage.getPinned(chatId)]
      .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
      .filter(pin => {
        if (seen.has(pin.message_id)) return false;
        seen.add(pin.message_id);
        return true;
      });
  }

  function find(chatId, messageId) {
    return list(chatId).find(pin => pin.message_id === messageId) || null;
  }

  function isPinned(chatId, messageId) {
    return Boolean(find(chatId, messageId));
  }

  function nextId(messageId) {
    const canonical = canonicalId(messageId);
    // Se o id canônico já tem revisão remota, ele pertence a uma fixação
    // anterior (talvez com tombstone). Um re-pin usa um id novo para não
    // ressuscitar a exclusão por engano.
    return storage.getRevision("pinned_messages", canonical) === null
      ? canonical
      : `pin-${uid()}`;
  }

  function pin(chatId, messageId) {
    if (!chatId || !messageId) return null;

    const message = storage.getMessages(chatId).find(item => item.id === messageId);
    if (!message) return null;

    const existing = find(chatId, messageId);
    if (existing) return existing;

    const now = new Date().toISOString();
    const entry = {
      id: nextId(messageId),
      message_id: messageId,
      created_at: now,
      updated_at: now,
    };
    const next = [...list(chatId), entry];
    if (!storage.savePinned(chatId, next)) return null;
    changes.record("pinned_messages", "upsert", entry.id, now);
    return entry;
  }

  // Fixa várias notas numa única gravação para não deixar lote parcial. Só
  // enfileira a outbox depois que o estado local foi confirmado.
  function pinMany(chatId, messageIds) {
    if (!chatId) return null;

    const ids = Array.isArray(messageIds) ? [...new Set(messageIds)] : [];
    if (ids.length === 0) return 0;

    const byId = new Map(
      storage.getMessages(chatId).map(message => [message.id, message])
    );
    const current = list(chatId);
    const pinned = new Set(current.map(pin => pin.message_id));
    const now = new Date().toISOString();
    const added = [];

    ids.forEach(messageId => {
      if (!byId.has(messageId) || pinned.has(messageId)) return;
      pinned.add(messageId);
      added.push({
        id: nextId(messageId),
        message_id: messageId,
        created_at: now,
        updated_at: now,
      });
    });

    if (added.length === 0) return 0;
    if (!storage.savePinned(chatId, [...current, ...added])) return null;
    added.forEach(entry => {
      changes.record("pinned_messages", "upsert", entry.id, entry.updated_at);
    });
    return added.length;
  }

  function unpin(chatId, messageId) {
    if (!chatId || !messageId) return false;

    const pins = list(chatId);
    const removed = pins.filter(item => item.message_id === messageId);
    if (removed.length === 0) return false;

    const next = pins.filter(item => item.message_id !== messageId);
    if (!storage.savePinned(chatId, next)) return false;
    removed.forEach(item => changes.record("pinned_messages", "delete", item.id));
    return true;
  }

  function removeByMessage(chatId, messageId) {
    const pins = list(chatId);
    const removed = pins.filter(item => item.message_id === messageId);
    if (removed.length === 0) return [];
    const next = pins.filter(item => item.message_id !== messageId);
    if (!storage.savePinned(chatId, next)) return [];
    removed.forEach(item => changes.record("pinned_messages", "delete", item.id));
    return removed;
  }

  function removeByChat(chatId) {
    if (!chatId) return [];
    const removed = list(chatId);
    if (removed.length === 0) return [];
    if (!storage.savePinned(chatId, [])) return [];
    removed.forEach(item => changes.record("pinned_messages", "delete", item.id));
    return removed;
  }

  return {
    list,
    find,
    isPinned,
    pin,
    pinMany,
    unpin,
    removeByMessage,
    removeByChat,
    toggle(chatId, messageId) {
      if (find(chatId, messageId)) {
        if (!unpin(chatId, messageId)) return null;
        showToast("Nota desafixada");
        return false;
      }

      if (!pin(chatId, messageId)) return null;
      showToast("Nota fixada");
      return true;
    },
  };
}
