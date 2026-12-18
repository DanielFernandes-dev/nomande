import { showToast } from "../core/toast.js";

// F7.1: selecionar, validar e copiar para o armazenamento privado.
// A inclusão do anexo no histórico e na biblioteca vem nas próximas entregas.

export function createAttachmentActions({
  picker,
  validator,
  store,
  getUserId,
  getChatId,
}) {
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
      return record;
    } catch (error) {
      showToast(error?.message || "Não foi possível importar o arquivo.");
      return null;
    }
  }

  return { importSelected };
}
