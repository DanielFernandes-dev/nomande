import { showToast } from "../core/toast.js";

// F7.1/F7.3: selecionar, validar e copiar para o armazenamento privado.
// Metadados ficam em manifesto local (fora do localStorage/outbox); os bytes
// ficam só no armazenamento privado do app.

export function createAttachmentActions({
  picker,
  validator,
  store,
  getUserId,
  getChatId,
  onImported,
}) {
  async function list(chatId = getChatId?.()) {
    const userId = getUserId?.();
    if (!userId || !chatId) return [];
    try {
      return await store.list(userId, chatId);
    } catch {
      return [];
    }
  }

  async function importSelected(kind) {
    const chatId = getChatId?.();
    const userId = getUserId?.();
    if (!chatId || !userId) {
      showToast("Abra uma conversa antes de anexar arquivos.");
      return null;
    }

    let picked;
    try {
      picked = await picker.pick(kind);
    } catch {
      showToast("Não foi possível abrir o seletor de arquivos.");
      return null;
    }
    if (!picked) return null;

    try {
      const bytes = await picker.read(picked);
      const validated = validator.validate({
        name: picked.name,
        mimeType: picked.mimeType,
        size: picked.size,
        bytes,
      });
      const record = await store.save({
        userId,
        chatId,
        bytes,
        originalName: picked.name,
        ...validated,
      });
      showToast(kind === "pdf" ? "PDF importado." : "Imagem importada.");
      try {
        await onImported?.(record);
      } catch {
        // A importação já foi persistida; a UI será atualizada no próximo refresh.
      }
      return record;
    } catch (error) {
      showToast(error?.message || "Não foi possível importar o arquivo.");
      return null;
    }
  }

  return { importSelected, list };
}
