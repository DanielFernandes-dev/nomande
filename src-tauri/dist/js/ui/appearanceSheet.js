import { escapeHtml } from "../core/dom.js";

// Editor de aparência da conversa. A folha só manipula um "rascunho" de
// metadados; a persistência acontece quando o usuário confirma.

const COLORS = ["#101415", "#263238", "#1A237E", "#4A148C", "#004D40", "#3E2723"];

function formatBytes(size) {
  const n = Number(size);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function createAppearanceSheet() {
  const overlay = document.querySelector("#appearance-overlay");
  const sheet = document.querySelector("#appearance-sheet");

  let state = null;
  let previousFocus = null;

  function currentAttachment() {
    if (!state?.attachments) return null;
    if (state.draft.type === "clear" || state.draft.type === "default") return null;
    if (state.draft.type === "attachment") {
      return state.attachments.find(item => item.id === state.draft.attachmentId) || null;
    }
    const id = state.mode === "avatar"
      ? state.appearance?.avatarAttachmentId
      : state.appearance?.backgroundType === "image"
        ? state.appearance?.backgroundAttachmentId
        : null;
    return id ? state.attachments.find(item => item.id === id) || null : null;
  }

  async function previewMarkup() {
    if (!state) return "";
    if (state.mode === "avatar") {
      const attachment = currentAttachment();
      const url = attachment ? await state.imageUrl(attachment.id) : null;
      if (url) {
        return `<img class="appearance-avatar-preview" src="${escapeHtml(url)}" alt="Prévia da foto">`;
      }
      return `<div class="appearance-avatar-placeholder" aria-label="Sem foto">${escapeHtml(initial(state.chatName))}</div>`;
    }

    if (state.draft.type === "default" ||
      (state.draft.type === "keep" && state.appearance?.backgroundType === "default")) {
      return `<div class="appearance-bg-preview is-default">Fundo padrão</div>`;
    }

    if (state.draft.type === "color") {
      return `<div class="appearance-bg-preview is-color" style="--preview-color:${escapeHtml(state.draft.color)}">Cor escolhida</div>`;
    }
    if (state.draft.type === "keep" && state.appearance?.backgroundType === "color") {
      return `<div class="appearance-bg-preview is-color" style="--preview-color:${escapeHtml(state.appearance.backgroundColor || "#101415")}">Cor atual</div>`;
    }

    const attachment = currentAttachment();
    const url = attachment ? await state.imageUrl(attachment.id) : null;
    if (url) {
      return `<div class="appearance-bg-preview is-image" style="--preview-image:url('${escapeHtml(url)}')">Imagem escolhida</div>`;
    }
    return `<div class="appearance-bg-preview is-default">Fundo padrão</div>`;
  }

  function initial(name) {
    const text = String(name || "?").trim();
    return text ? text.slice(0, 1).toUpperCase() : "?";
  }

  async function render() {
    if (!state) return;
    if (typeof state.getAttachments === "function") {
      state.attachments = await state.getAttachments();
      if (!state) return;
    }
    const isAvatar = state.mode === "avatar";
    const current = currentAttachment();
    const preview = await previewMarkup();
    const images = state.attachments.filter(item => item.kind === "image");
    const pdfs = state.attachments.filter(item => item.kind === "pdf");

    const library = images.length
      ? images.map(item => `
          <button type="button" class="appearance-library-item${current?.id === item.id ? " is-selected" : ""}"
            data-attachment="${escapeHtml(item.id)}">
            <span class="appearance-library-name">${escapeHtml(item.originalName || "Imagem")}</span>
            <span class="appearance-library-meta">${escapeHtml(formatBytes(item.sizeBytes))}</span>
          </button>`).join("")
      : `<p class="appearance-empty">Nenhuma imagem importada nesta conversa.</p>`;

    const pdfNote = pdfs.length
      ? `<p class="appearance-pdf-note">${
          pdfs.length
        } PDF${pdfs.length > 1 ? "s" : ""} na biblioteca não ${
          pdfs.length > 1 ? "podem" : "pode"
        } ser usado${pdfs.length > 1 ? "s" : ""} como imagem.</p>`
      : "";

    const colors = !isAvatar ? `
      <div class="appearance-colors" role="group" aria-label="Cores do fundo">
        ${COLORS.map(color => `
          <button type="button" class="appearance-color${state.draft.type === "color" && state.draft.color === color ? " is-selected" : ""}"
            data-color="${color}" aria-label="Cor ${color}" style="--swatch:${color}"></button>`).join("")}
      </div>` : "";

    sheet.innerHTML = `
      <div class="appearance-sheet-head">
        <h3>${isAvatar ? "Foto da conversa" : "Fundo da conversa"}</h3>
        <button type="button" class="appearance-close" data-close aria-label="Fechar">×</button>
      </div>
      <div class="appearance-preview-frame${isAvatar ? " is-avatar" : ""}">${preview}</div>
      <p class="appearance-hint">${
        isAvatar
          ? "A foto é exibida em um quadrado e recortada para o círculo. Os bytes originais não são alterados."
          : "Escolha uma cor ou imagem. Uma camada escura mantém o texto legível."
      }</p>
      <div class="appearance-actions-row">
        ${isAvatar ? `
          <button type="button" class="btn-secondary" data-device>Arquivo do aparelho</button>
          <button type="button" class="btn-secondary" data-clear ${current ? "" : "disabled"}>Remover foto</button>
        ` : `
          <button type="button" class="btn-secondary" data-default>Padrão</button>
          <button type="button" class="btn-secondary" data-device>Imagem do aparelho</button>
        `}
      </div>
      ${colors}
      <div class="appearance-section-title">Arquivos da conversa</div>
      <div class="appearance-library">${library}</div>
      ${pdfNote}
      <div class="appearance-sheet-actions">
        <button type="button" class="btn-secondary" data-cancel>Cancelar</button>
        <button type="button" class="btn-primary" data-confirm>${isAvatar ? "Salvar foto" : "Aplicar fundo"}</button>
      </div>`;

    sheet.querySelectorAll("[data-close], [data-cancel]").forEach(button => {
      button.addEventListener("click", () => state?.onCancel?.());
    });
    sheet.querySelector("[data-confirm]")?.addEventListener("click", () => state?.onConfirm?.({ ...state.draft }));
    sheet.querySelector("[data-device]")?.addEventListener("click", async () => {
      sheet.innerHTML = `<div class="appearance-busy">Abrindo seletor de arquivos…</div>`;
      try {
        const record = await state.onDevice?.();
        if (record?.id) state.draft = { type: "attachment", attachmentId: record.id };
      } catch (error) {
        console.error("[nomande] Falha ao importar imagem para aparência:", error);
      }
      await render();
    });
    sheet.querySelector("[data-clear]")?.addEventListener("click", () => {
      state.draft = { type: "clear" };
      render();
    });
    sheet.querySelector("[data-default]")?.addEventListener("click", () => {
      state.draft = { type: "default" };
      render();
    });
    sheet.querySelectorAll("[data-color]").forEach(button => {
      button.addEventListener("click", () => {
        state.draft = { type: "color", color: button.dataset.color };
        render();
      });
    });
    sheet.querySelectorAll("[data-attachment]").forEach(button => {
      button.addEventListener("click", () => {
        state.draft = { type: "attachment", attachmentId: button.dataset.attachment };
        render();
      });
    });
  }

  function close() {
    if (!state) return;
    state = null;
    overlay.classList.add("hidden");
    sheet.innerHTML = "";
    if (previousFocus && document.body.contains(previousFocus)) previousFocus.focus?.();
    previousFocus = null;
  }

  function handleKey(event) {
    if (!state || overlay.classList.contains("hidden")) return;
    if (event.key !== "Escape") return;
    event.preventDefault();
    state.onCancel?.();
  }

  overlay.addEventListener("keydown", handleKey);

  return {
    open(options) {
      close();
      previousFocus = document.activeElement;
      state = {
        ...options,
        draft: options.draft || { type: "keep" },
        attachments: Array.isArray(options.attachments) ? options.attachments : [],
      };
      state.getAttachments = options.getAttachments;
      overlay.classList.remove("hidden");
      render();
      sheet.querySelector("[data-cancel]")?.focus();
    },
    close,
  };
}
