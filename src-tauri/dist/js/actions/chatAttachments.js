import { showToast } from "../core/toast.js";
import { createMediaAttempt, logMedia, mediaError } from "../core/media/mediaDebug.js";

// F7.1/F7.3: selecionar, validar e copiar para o armazenamento privado.
// Metadados ficam em manifesto local (fora do localStorage/outbox); os bytes
// ficam só no armazenamento privado do app.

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
    const ctx = createMediaAttempt(kind);
    const chatId = getChatId?.();
    const userId = getUserId?.();
    if (!chatId || !userId) {
      logMedia(ctx, "precondition.missing_context", { hasChatId: !!chatId, hasUserId: !!userId }, "error");
      showToast("Abra uma conversa antes de anexar arquivos.");
      return null;
    }
    logMedia(ctx, "precondition.ok", { chatId, kind });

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
      logMedia(ctx, "store.saved", { id: record?.id, storagePath: record?.storagePath, sizeBytes: record?.sizeBytes });
      showToast(kind === "pdf" ? "PDF importado." : "Imagem importada.");
      try {
        await onImported?.(record);
        logMedia(ctx, "ui.refreshed", { id: record?.id });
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

  return { importSelected, list, diagnoseStorage };
}
