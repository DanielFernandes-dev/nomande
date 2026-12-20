import { showToast } from "../core/toast.js";

// F7.5/F7.6: metadados de aparência por conta/conversa. Nenhum byte entra na
// outbox, no banco ou no localStorage: o editor trabalha com attachment ids
// já copiados para o armazenamento privado pela F7.1.

const COLOR = /^#[0-9a-fA-F]{6}$/;

export function createChatAppearanceActions({
  store,
  getUserId,
  onChanged,
  importImage,
}) {
  const urls = new Map();

  function urlKey(userId, chatId, attachmentId) {
    return `${userId}/${chatId}/${attachmentId}`;
  }

  async function get(chatId) {
    const userId = getUserId?.();
    if (!userId || !chatId) {
      return {
        avatarAttachmentId: null,
        backgroundType: "default",
        backgroundAttachmentId: null,
        backgroundColor: null,
        updatedAt: null,
      };
    }
    return store.getAppearance(userId, chatId);
  }

  async function listImages(chatId) {
    const userId = getUserId?.();
    if (!userId || !chatId) return [];
    const items = await store.list(userId, chatId);
    return Array.isArray(items) ? items : [];
  }

  async function imageUrl(chatId, attachmentId) {
    const userId = getUserId?.();
    if (!userId || !chatId || !attachmentId) return null;
    const key = urlKey(userId, chatId, attachmentId);
    if (urls.has(key)) return urls.get(key);

    const found = await store.readAttachment(userId, chatId, attachmentId);
    if (!found?.bytes?.byteLength) return null;
    const url = URL.createObjectURL(
      new Blob([found.bytes], { type: found.mimeType || "application/octet-stream" })
    );
    urls.set(key, url);
    return url;
  }

  async function requireImage(chatId, attachmentId) {
    const userId = getUserId?.();
    if (!userId || !chatId || !attachmentId) return null;
    const record = await store.getAttachment(userId, chatId, attachmentId);
    if (!record || record.kind !== "image") return null;
    return record;
  }

  async function persist(chatId, patch, message) {
    const userId = getUserId?.();
    if (!userId || !chatId) {
      showToast("Abra uma conversa antes de personalizar.");
      return null;
    }
    try {
      const next = await store.saveAppearance(userId, chatId, patch);
      showToast(message);
      await onChanged?.(next);
      return next;
    } catch (error) {
      showToast(error?.message || "Não foi possível salvar a aparência.");
      return null;
    }
  }

  async function setAvatar(chatId, attachmentId) {
    const record = await requireImage(chatId, attachmentId);
    if (!record) {
      showToast("Escolha uma imagem da conversa.");
      return null;
    }
    return persist(chatId, { avatarAttachmentId: attachmentId }, "Foto da conversa atualizada.");
  }

  async function clearAvatar(chatId) {
    return persist(chatId, { avatarAttachmentId: null }, "Foto padrão restaurada.");
  }

  async function setBackground(chatId, type, value) {
    if (type === "default") {
      return persist(
        chatId,
        {
          backgroundType: "default",
          backgroundAttachmentId: null,
          backgroundColor: null,
        },
        "Fundo padrão restaurado."
      );
    }

    if (type === "color") {
      if (typeof value !== "string" || !COLOR.test(value)) {
        showToast("Cor inválida.");
        return null;
      }
      return persist(
        chatId,
        {
          backgroundType: "color",
          backgroundAttachmentId: null,
          backgroundColor: value,
        },
        "Cor do fundo aplicada."
      );
    }

    if (type === "image") {
      const record = await requireImage(chatId, value);
      if (!record) {
        showToast("Escolha uma imagem da conversa.");
        return null;
      }
      return persist(
        chatId,
        {
          backgroundType: "image",
          backgroundAttachmentId: value,
          backgroundColor: null,
        },
        "Fundo da conversa atualizado."
      );
    }

    showToast("Tipo de fundo não suportado.");
    return null;
  }

  return {
    get,
    listImages,
    imageUrl,
    setAvatar,
    clearAvatar,
    setBackground,
    importImage(chatId) {
      return importImage?.(chatId) || null;
    },
  };
}
