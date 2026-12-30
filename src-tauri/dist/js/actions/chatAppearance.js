import { showToast } from "../core/toast.js";
import { getAttachmentObjectUrl, revokeAttachmentUrl } from "../core/media/attachmentUrls.js";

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

  function revokeUrl(chatId, attachmentId) {
    const userId = getUserId?.();
    urls.delete(urlKey(userId, chatId, attachmentId));
    revokeAttachmentUrl({ userId, chatId, attachmentId });
  }

  function revokeUrls() {
    urls.clear();
  }

  // Compartilha o cache de URLs/blob: com avatar e fundo passam a usar a mesma
  // fonte de bytes dos anexos, sem duplicar cópias em memória.
  async function imageUrl(chatId, attachmentId) {
    const userId = getUserId?.();
    if (!userId || !chatId || !attachmentId) return null;
    const record = await store.getAttachment(userId, chatId, attachmentId);
    if (!record) return null;
    const url = await getAttachmentObjectUrl({ store, userId, chatId, attachment: record });
    if (url) urls.set(urlKey(userId, chatId, attachmentId), url);
    return url;
  }

  // Restaura automaticamente o padrão quando o anexo excluído era perfil ou
  // fundo; não emite toast próprio porque a exclusão já confirma a ação.
  async function clearAttachmentReference(chatId, attachmentId) {
    const userId = getUserId?.();
    if (!userId || !chatId || !attachmentId) return false;
    const current = await get(chatId);
    const isAvatar = current.avatarAttachmentId === attachmentId;
    const isBackground = current.backgroundType === "image" &&
      current.backgroundAttachmentId === attachmentId;
    if (!isAvatar && !isBackground) return false;

    const patch = {};
    if (isAvatar) patch.avatarAttachmentId = null;
    if (isBackground) {
      patch.backgroundType = "default";
      patch.backgroundAttachmentId = null;
    }
    await store.saveAppearance(userId, chatId, patch);
    revokeUrl(chatId, attachmentId);
    return true;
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
    revokeUrl,
    revokeUrls,
    clearAttachmentReference,
    setAvatar,
    clearAvatar,
    setBackground,
    importImage(chatId) {
      return importImage?.(chatId) || null;
    },
  };
}
