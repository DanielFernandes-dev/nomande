import { showToast } from "../core/toast.js";
import { createMediaAttempt, logMedia, mediaError } from "../core/media/mediaDebug.js";
import {
  getAttachmentObjectUrl,
  revokeAttachmentUrl,
  revokeAttachmentUrls,
} from "../core/media/attachmentUrls.js";

// F7.1/F7.3/F7.16: selecionar, validar, copiar para o armazenamento privado e
// recuperar bytes/URLs para exibir anexos na timeline. Metadados ficam em
// manifesto local (fora do localStorage/outbox); os bytes ficam só no privado.

function shortMessage(error) {
  const msg = error?.message || String(error || "Erro desconhecido");
  return msg.length > 180 ? `${msg.slice(0, 177)}...` : msg;
}

export function createAttachmentActions({
  picker,
  validator,
  store,
  getUserId,
  getChatId,
  onImported,
  onChanged,
  nav,
}) {
  async function list(chatId = getChatId?.()) {
    const userId = getUserId?.();
    if (!userId || !chatId) return [];
    try {
      const records = await store.list(userId, chatId);
      logMedia(null, "ui.list", { chatId, count: Array.isArray(records) ? records.length : 0 });
      return records;
    } catch (error) {
      logMedia(null, "ui.list.failed", { chatId, message: error?.message || String(error) }, "warn");
      return [];
    }
  }

  async function importSelected(kind, explicitChatId = null) {
    const ctx = createMediaAttempt(kind);
    const chatId = explicitChatId || getChatId?.();
    const userId = getUserId?.();
    if (!chatId || !userId) {
      logMedia(ctx, "precondition.missing_context", { hasChatId: !!chatId, hasUserId: !!userId }, "error");
      showToast("Abra uma conversa antes de anexar arquivos.");
      return null;
    }
    logMedia(ctx, "precondition.ok", { chatId, explicitChatId: !!explicitChatId, kind });

    let picked;
    try {
      picked = await picker.pick(kind, ctx);
    } catch (error) {
      const err = error?.mediaStage ? error : mediaError(ctx, "picker", error);
      console.error("[nomande] Falha ao importar arquivo:", err);
      showToast(`Importação falhou (${err.mediaStage || "picker"}): ${shortMessage(err)}`, 8000);
      return null;
    }
    if (!picked) {
      logMedia(ctx, "cancelled", {});
      return null;
    }

    try {
      logMedia(ctx, "read.invoke", { source: picked.source, name: picked.name, mimeType: picked.mimeType, size: picked.size });
      const bytes = await picker.read(picked, ctx);
      logMedia(ctx, "validate.start", { name: picked.name, mimeType: picked.mimeType, declaredSize: picked.size, byteLength: bytes?.byteLength || 0 });
      const validated = validator.validate({
        name: picked.name,
        mimeType: picked.mimeType,
        size: picked.size,
        bytes,
      });
      logMedia(ctx, "validate.ok", validated);
      const record = await store.save({
        userId,
        chatId,
        bytes,
        originalName: picked.name,
        ...validated,
        ctx,
      });
      logMedia(ctx, "store.saved", { id: record?.id, chatId: record?.chatId, storagePath: record?.storagePath, sizeBytes: record?.sizeBytes });
      showToast(kind === "pdf" ? "PDF importado." : "Imagem importada.");
      try {
        await onImported?.(record);
        logMedia(ctx, "ui.refreshed", { id: record?.id, chatId: record?.chatId });
      } catch (error) {
        logMedia(ctx, "ui.refresh_failed", { message: error?.message || String(error) }, "error");
        // A importação já foi persistida; a UI será atualizada no próximo refresh.
      }
      logMedia(ctx, "done", { id: record?.id });
      return record;
    } catch (error) {
      const err = error?.mediaStage ? error : mediaError(ctx, "import", error);
      console.error("[nomande] Falha ao importar arquivo:", err);
      showToast(`Importação falhou (${err.mediaStage || "import"}): ${shortMessage(err)}`, 8000);
      return null;
    }
  }

  async function diagnoseStorage() {
    const ctx = createMediaAttempt("diagnostic");
    const chatId = getChatId?.();
    const userId = getUserId?.();
    const report = { ok: false, id: ctx.id, steps: [] };
    const step = (name, ok, details = {}) => { report.steps.push({ name, ok, ...details }); logMedia(ctx, name, details, ok ? "info" : "error"); };
    try {
      if (!chatId || !userId) {
        step("precondition", false, { message: "Abra uma conversa antes do diagnóstico." });
        showToast("Abra uma conversa antes do diagnóstico.");
        return report;
      }
      step("precondition", true, { chatId, userIdPresent: true });

      const base = await store.debugBaseDir?.();
      step("baseDir", !!base, { baseDir: base || null });

      const probePath = await store.debugProbePath?.(userId, chatId, ctx.id);
      step("probePath", !!probePath, { probePath: probePath || null });

      const sample = new Uint8Array([78, 77, 68, 49, 10, 1, 2, 3]); // "NMD1" + bytes
      await store.debugWriteReadRemove?.(probePath, sample, ctx);
      step("writeReadRemove", true, { byteLength: sample.byteLength });
      report.ok = true;
      showToast("Diagnóstico de armazenamento: OK.");
      return report;
    } catch (error) {
      const err = error?.mediaStage ? error : mediaError(ctx, "diagnostic", error);
      step(err.mediaStage || "diagnostic", false, { message: err.message });
      console.error("[nomande] Diagnóstico de armazenamento falhou:", err);
      showToast(`Diagnóstico falhou (${err.mediaStage || "diagnostic"}): ${shortMessage(err)}`, 8000);
      return report;
    }
  }

  async function getRecord(chatId, attachmentId) {
    const userId = getUserId?.();
    if (!userId || !chatId || !attachmentId) return null;
    return store.getAttachment(userId, chatId, attachmentId);
  }

  async function readAttachment(chatId, attachmentId) {
    const userId = getUserId?.();
    if (!userId || !chatId || !attachmentId) return null;
    return store.readAttachment(userId, chatId, attachmentId);
  }

  async function resolvePath(chatId, attachmentId) {
    const userId = getUserId?.();
    if (!userId || !chatId || !attachmentId) return null;
    return store.resolvePath(userId, chatId, attachmentId);
  }

  async function getUrl(chatId, attachment) {
    const userId = getUserId?.();
    if (!userId || !chatId || !attachment?.id) return null;
    return getAttachmentObjectUrl({ store, userId, chatId, attachment });
  }

  async function openPdf(chatId, attachmentId) {
    const resolved = await resolvePath(chatId, attachmentId);
    if (!resolved?.relativePath) {
      logMedia(null, "pdf.open_failed", { chatId, attachmentId, reason: "missing_record" }, "error");
      showToast("PDF não encontrado no armazenamento local.");
      return false;
    }
    const invoke = globalThis.__TAURI__?.core?.invoke;
    if (typeof invoke !== "function") {
      logMedia(null, "pdf.open_failed", { chatId, attachmentId, reason: "no_native_host" }, "warn");
      showToast("Abertura de PDF disponível no Android.");
      return false;
    }
    try {
      logMedia(null, "pdf.open", { chatId, attachmentId, relativePath: resolved.relativePath });
      await invoke("plugin:nomande-files|open_pdf", { relativePath: resolved.relativePath });
      logMedia(null, "pdf.opened", { chatId, attachmentId });
      return true;
    } catch (error) {
      const message = error?.message || String(error);
      logMedia(null, "pdf.open_failed", { chatId, attachmentId, message }, "error");
      const friendly = /aplicativo para abrir/i.test(message)
        ? "Não foi encontrado um aplicativo para abrir este PDF."
        : "Não foi possível abrir o PDF. Verifique o arquivo e tente novamente.";
      showToast(friendly, 8000);
      return false;
    }
  }

  async function rename(chatId, attachmentId, name) {
    const userId = getUserId?.();
    if (!userId || !chatId || !attachmentId) return null;
    try {
      const record = await store.renameAttachment(userId, chatId, attachmentId, name);
      if (!record) {
        showToast("Arquivo não encontrado nesta conversa.");
        return null;
      }
      revokeAttachmentUrl({ userId, chatId, attachmentId });
      logMedia(null, "ui.rename", { chatId, attachmentId, originalName: record.originalName });
      await onChanged?.({ type: "rename", chatId, attachmentId, record });
      showToast("Nome atualizado.");
      return record;
    } catch (error) {
      logMedia(null, "ui.rename.failed", { chatId, attachmentId, message: error?.message || String(error) }, "warn");
      showToast(shortMessage(error));
      return null;
    }
  }

  async function remove(chatId, attachmentId) {
    const userId = getUserId?.();
    if (!userId || !chatId || !attachmentId) return false;
    try {
      const result = await store.deleteAttachment(userId, chatId, attachmentId);
      if (!result) {
        showToast("Arquivo não encontrado nesta conversa.");
        return false;
      }
      revokeAttachmentUrl({ userId, chatId, attachmentId, invalidate: true });
      logMedia(null, "ui.delete", { chatId, attachmentId, fileRemoved: result.fileRemoved });
      await onChanged?.({ type: "delete", chatId, attachmentId, record: result.record });
      showToast("Arquivo excluído.");
      return true;
    } catch (error) {
      logMedia(null, "ui.delete.failed", { chatId, attachmentId, message: error?.message || String(error) }, "error");
      showToast(`Não foi possível excluir o arquivo: ${shortMessage(error)}`, 8000);
      return false;
    }
  }

  function revokeUrls() {
    revokeAttachmentUrls();
  }

  return {
    importSelected,
    list,
    diagnoseStorage,
    getRecord,
    readAttachment,
    resolvePath,
    getUrl,
    openPdf,
    rename,
    remove,
    revokeUrls,
  };
}
