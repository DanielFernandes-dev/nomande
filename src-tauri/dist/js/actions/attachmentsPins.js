import { showToast } from "../core/toast.js";

// Fixações locais de fotos e PDFs, separadas da tabela remota
// `pinned_messages` (que continua restrita a notas Markdown). Os pinos ficam
// em `pinned_attachments.json` no armazenamento privado da conversa.

export function createAttachmentsPinActions({
  store,
  getUserId,
  onChanged = () => {},
  onGoToItem = null,
}) {
  function canonicalId(attachmentId) {
    return `pin-att-${attachmentId}`;
  }

  async function raw(chatId) {
    const userId = getUserId?.();
    if (!userId || !chatId) return [];
    return store.getPinnedAttachments(userId, chatId);
  }

  async function list(chatId) {
    const pins = await raw(chatId);
    const seen = new Set();
    return pins
      .map((pin, index) => ({ pin, index }))
      .sort((a, b) => {
        const byTime = Date.parse(a.pin.created_at) - Date.parse(b.pin.created_at);
        return byTime || a.index - b.index || String(a.pin.attachment_id).localeCompare(String(b.pin.attachment_id));
      })
      .filter(({ pin }) => {
        if (seen.has(pin.attachment_id)) return false;
        seen.add(pin.attachment_id);
        return true;
      })
      .map(({ pin }) => pin);
  }

  async function find(chatId, attachmentId) {
    const pins = await list(chatId);
    return pins.find(pin => pin.attachment_id === attachmentId) || null;
  }

  async function isPinned(chatId, attachmentId) {
    return Boolean(await find(chatId, attachmentId));
  }

  async function availableIds(chatId) {
    const userId = getUserId?.();
    if (!userId || !chatId) return new Set();
    const items = await store.list(userId, chatId);
    return new Set((Array.isArray(items) ? items : []).map(item => item?.id).filter(Boolean));
  }

  async function pin(chatId, attachmentId) {
    const userId = getUserId?.();
    if (!userId || !chatId || !attachmentId) return null;
    if (!(await availableIds(chatId)).has(attachmentId)) return null;

    const current = await raw(chatId);
    const existing = current.find(item => item.attachment_id === attachmentId);
    if (existing) return existing;

    const now = new Date().toISOString();
    const entry = {
      id: canonicalId(attachmentId),
      attachment_id: attachmentId,
      created_at: now,
      updated_at: now,
    };
    const ok = await store.savePinnedAttachments(userId, chatId, [...current, entry]);
    if (!ok) return null;
    await onChanged?.({ chatId });
    return entry;
  }

  async function pinMany(chatId, attachmentIds) {
    const userId = getUserId?.();
    if (!userId || !chatId) return null;
    const ids = Array.isArray(attachmentIds) ? [...new Set(attachmentIds)] : [];
    if (ids.length === 0) return 0;

    const available = await availableIds(chatId);
    const current = await raw(chatId);
    const pinned = new Set(current.map(item => item.attachment_id));
    const now = new Date().toISOString();
    const added = [];

    ids.forEach(attachmentId => {
      if (!available.has(attachmentId) || pinned.has(attachmentId)) return;
      pinned.add(attachmentId);
      added.push({
        id: canonicalId(attachmentId),
        attachment_id: attachmentId,
        created_at: now,
        updated_at: now,
      });
    });

    if (added.length === 0) return 0;
    const ok = await store.savePinnedAttachments(userId, chatId, [...current, ...added]);
    if (!ok) return null;
    await onChanged?.({ chatId });
    return added.length;
  }

  async function unpin(chatId, attachmentId) {
    const userId = getUserId?.();
    if (!userId || !chatId || !attachmentId) return false;
    const current = await raw(chatId);
    const next = current.filter(item => item.attachment_id !== attachmentId);
    if (next.length === current.length) return false;
    const ok = await store.savePinnedAttachments(userId, chatId, next);
    if (!ok) return false;
    await onChanged?.({ chatId });
    return true;
  }

  return {
    list,
    find,
    isPinned,
    pin,
    pinMany,
    unpin,
    async toggle(chatId, attachmentId) {
      if (!chatId || !attachmentId) return undefined;
      if (!(await availableIds(chatId)).has(attachmentId)) return undefined;
      if (await isPinned(chatId, attachmentId)) {
        if (!(await unpin(chatId, attachmentId))) return null;
        showToast("Arquivo desafixado");
        return false;
      }
      if (!(await pin(chatId, attachmentId))) return null;
      showToast("Arquivo fixado");
      return true;
    },
    goToItem(attachmentId) {
      return onGoToItem?.(attachmentId) || false;
    },
  };
}
