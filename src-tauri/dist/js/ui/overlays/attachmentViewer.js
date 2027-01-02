import { logMedia } from "../../core/media/mediaDebug.js";

function formatBytes(size) {
  const n = Number(size);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

// Visualizador ampliado de imagem (e destino de abertura de PDF) para anexos
// da conversa. Os bytes vêm do armazenamento privado via id do anexo; a URL
// blob: é temporária e liberada ao fechar.

export function attachmentViewerOverlay({ actions, nav }) {
  const overlay = document.querySelector("#attachment-viewer-overlay");
  const img = document.querySelector("#attachment-viewer-img");
  const title = document.querySelector("#attachment-viewer-title");
  const meta = document.querySelector("#attachment-viewer-meta");
  const loading = document.querySelector("#attachment-viewer-loading");
  const errorBox = document.querySelector("#attachment-viewer-error");
  const closeBtn = document.querySelector("#attachment-viewer-close");
  const actionsBar = document.querySelector("#attachment-viewer-actions");
  const renameBtn = document.querySelector("#attachment-viewer-rename");
  const pinBtn = document.querySelector("#attachment-viewer-pin");
  const deleteBtn = document.querySelector("#attachment-viewer-delete");
  const menuBtn = document.querySelector("#attachment-viewer-menu");

  let currentChatId = null;
  let currentAttachmentId = null;
  let generation = 0;

  function emitAttachmentEvent(event, extra = {}) {
    if (!currentChatId || !currentAttachmentId) return;
    nav.dispatch(event, {
      chatId: currentChatId,
      attachmentId: currentAttachmentId,
      origin: "viewer",
      ...extra,
    });
  }

  function showError(message) {
    if (loading) loading.classList.add("hidden");
    if (img) img.classList.add("hidden");
    if (errorBox) {
      errorBox.textContent = message;
      errorBox.classList.remove("hidden");
    }
  }

  function dismiss(reason) {
    logMedia(null, "ui.viewer.dismiss", { reason, chatId: currentChatId });
    nav.dispatch("dismiss", { chatId: currentChatId });
  }

  function handleKey(event) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    dismiss("escape");
  }

  function close() {
    generation += 1;
    overlay?.classList.add("hidden");
    document.removeEventListener("keydown", handleKey);
    if (img) {
      img.onload = null;
      img.onerror = null;
      img.removeAttribute("src");
      img.classList.add("hidden");
    }
    actionsBar?.classList.add("hidden");
    currentChatId = null;
    currentAttachmentId = null;
  }

  closeBtn?.addEventListener("click", () => {
    dismiss("closeBtn");
  });
  overlay?.addEventListener("click", event => {
    if (event.target === overlay) dismiss(`overlayClick:${event.target.id || event.target.className}`);
  });

  renameBtn?.addEventListener("click", () => emitAttachmentEvent("renameAttachment"));
  deleteBtn?.addEventListener("click", () => emitAttachmentEvent("confirmDeleteAttachment"));
  menuBtn?.addEventListener("click", () => emitAttachmentEvent("openAttachmentMenu"));
  pinBtn?.addEventListener("click", async () => {
    if (!currentChatId || !currentAttachmentId) return;
    const changed = await actions.attachmentsPins?.toggle?.(currentChatId, currentAttachmentId);
    if (typeof changed === "boolean") {
      pinBtn.textContent = changed ? "Desafixar" : "Fixar";
      nav.dispatch("pinChanged", { chatId: currentChatId });
    }
  });

  async function open({ chatId, attachmentId, kind = "image" }) {
    const token = ++generation;
    currentChatId = chatId || null;
    currentAttachmentId = attachmentId || null;
    actionsBar?.classList.add("hidden");
    overlay?.classList.remove("hidden");
    document.addEventListener("keydown", handleKey);
    if (title) title.textContent = "Carregando arquivo…";
    if (meta) meta.textContent = "";
    if (errorBox) errorBox.classList.add("hidden");
    if (img) img.classList.add("hidden");
    if (loading) loading.classList.remove("hidden");

    if (!chatId || !attachmentId) {
      showError("Anexo inválido.");
      return;
    }

    let record;
    try {
      record = await actions.chatAttachments.getRecord(chatId, attachmentId);
    } catch (error) {
      logMedia(null, "ui.viewer.failed", { attachmentId, message: error?.message || String(error) }, "error");
      showError("Não foi possível ler os dados do anexo.");
      return;
    }
    if (token !== generation) return;
    if (!record) {
      logMedia(null, "ui.viewer.missing", { chatId, attachmentId }, "warn");
      showError("Arquivo não encontrado nesta conversa.");
      return;
    }

    const size = formatBytes(record.sizeBytes ?? record.size_bytes);
    if (title) title.textContent = record.kind === "pdf" ? "PDF" : "Foto";
    if (meta) meta.textContent = `${record.kind === "pdf" ? "PDF" : "Foto"}${size ? ` · ${size}` : ""}`;
    if (img) img.dataset.attachmentId = attachmentId;
    actionsBar?.classList.remove("hidden");
    const pinned = await actions.attachmentsPins?.isPinned?.(chatId, attachmentId);
    if (token === generation && pinBtn) pinBtn.textContent = pinned ? "Desafixar" : "Fixar";

    if (kind === "pdf" || record.kind === "pdf") {
      const opened = await actions.chatAttachments.openPdf(chatId, attachmentId);
      if (token !== generation) return;
      if (opened) {
        dismiss("pdfOpened");
      } else {
        showError("Não foi possível abrir o PDF. Verifique o arquivo e tente novamente.");
      }
      return;
    }

    let url = null;
    try {
      url = await actions.chatAttachments.getUrl(chatId, record);
    } catch (error) {
      logMedia(null, "ui.viewer.failed", { attachmentId, message: error?.message || String(error) }, "error");
    }
    if (token !== generation) return;
    if (!url || !img) {
      showError("Não foi possível carregar esta imagem.");
      return;
    }

    img.onload = () => {
      if (token !== generation) return;
      if (loading) loading.classList.add("hidden");
      if (errorBox) errorBox.classList.add("hidden");
      img.classList.remove("hidden");
      logMedia(null, "ui.viewer.image", { attachmentId });
    };
    img.onerror = () => {
      if (token !== generation) return;
      showError("Não foi possível exibir esta imagem.");
    };
    img.src = url;
    if (img.complete && img.naturalWidth > 0) img.onload();
  }

  return {
    attachmentViewer: {
      onEnter(params = {}) {
        void open(params);
      },
      onExit: close,
    },
  };
}
