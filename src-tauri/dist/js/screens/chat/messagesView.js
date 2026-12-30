import { formatTime, escapeHtml } from "../../core/dom.js";
import { render } from "../../core/markdown/markdownRenderer.js";
import { attachLongPress } from "../../ui/longPress.js";
import { getAttachmentUrlGeneration } from "../../core/media/attachmentUrls.js";

function escapeAttr(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function emptyMessages() {
  return `
    <div class="empty-state">
      <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <path d="M12 20h9"></path>
        <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
      </svg>
      <p>Nenhuma nota ainda</p>
      <p class="label">Escreva sua primeira nota abaixo</p>
    </div>`;
}

function formatBytes(size) {
  const n = Number(size);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function itemTime(item) {
  return item?.created_at || item?.createdAt || "";
}

function isMessage(item) {
  return item?.type === "message" || (!item?.type && typeof item?.content === "string");
}

function isAttachment(item) {
  return item?.type === "attachment" || item?.kind === "image" || item?.kind === "pdf";
}

const HIGHLIGHT_MS = 1500;

export function createMessagesView({
  container,
  nav,
  getChatId,
  pageSize = 50,
  onSelectionChange = () => {},
  beforeOverlay = () => {},
  getPinnedIds = () => new Set(),
  getPinnedAttachmentIds = () => new Set(),
  getAttachmentUrl = null,
  onOpenAttachment = null,
}) {
  const windows = new Map();
  let windowSize = pageSize;
  let lastMessages = [];
  let selecting = false;
  let selectionMode = "share";
  let selectionTarget = "notes";
  const selected = new Set();
  const selectedAttachments = new Set();
  let highlightTimer = null;
  let previewGeneration = 0;

  function emitSelection() {
    onSelectionChange([...selected], [...selectedAttachments], {
      target: selectionTarget,
      mode: selectionMode,
    });
  }

  function isNearBottom(threshold = 48) {
    return (
      container.scrollHeight - container.scrollTop - container.clientHeight <=
      threshold
    );
  }

  function scrollToBottom() {
    container.scrollTop = container.scrollHeight;
  }

  function bindActions() {
    container.querySelectorAll(".msg-edit-btn").forEach(button => {
      button.addEventListener("click", () => {
        beforeOverlay();
        nav.dispatch("editNote", {
          chatId: getChatId(),
          messageId: button.dataset.msgId,
        });
      });
    });

    container.querySelectorAll(".msg-delete-btn").forEach(button => {
      button.addEventListener("click", () => {
        beforeOverlay();
        nav.dispatch("deleteNote", {
          chatId: getChatId(),
          messageId: button.dataset.msgId,
        });
      });
    });

    container.querySelectorAll("[data-open-attachment]").forEach(button => {
      button.addEventListener("click", () => {
        if (selecting && selectionTarget === "attachments") return;
        const id = button.dataset.openAttachment;
        const kind = button.dataset.attachmentKind || "file";
        onOpenAttachment?.({ chatId: getChatId(), attachmentId: id, kind });
      });
    });

    container.querySelectorAll(".message-bubble[data-msg-id]").forEach(bubble => {
      if (selecting && selectionTarget === "notes") {
        bubble.addEventListener("click", () => {
          toggleSelection(bubble.dataset.msgId);
        });
        bubble.addEventListener("keydown", event => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          toggleSelection(bubble.dataset.msgId);
        });
        return;
      }

      attachLongPress(bubble, () => {
        beforeOverlay();
        nav.dispatch("openNoteMenu", {
          chatId: getChatId(),
          messageId: bubble.dataset.msgId,
        });
      });
    });

    container.querySelectorAll(".attachment-bubble[data-attachment-id]").forEach(bubble => {
      const id = bubble.dataset.attachmentId;
      if (selecting && selectionTarget === "attachments") {
        bubble.addEventListener("click", () => toggleAttachmentSelection(id));
        bubble.addEventListener("keydown", event => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          toggleAttachmentSelection(id);
        });
        return;
      }

      attachLongPress(
        bubble,
        () => {
          beforeOverlay();
          nav.dispatch("openAttachmentMenu", {
            chatId: getChatId(),
            attachmentId: id,
            origin: "chat",
          });
        },
        { allowButtons: true }
      );
    });
  }

  function normalizeItems(input) {
    if (Array.isArray(input)) {
      return input.map((item, index) => ({
        ...item,
        type: isAttachment(item) ? "attachment" : "message",
        _order: index,
      }));
    }
    const messages = Array.isArray(input?.messages) ? input.messages : [];
    const attachments = Array.isArray(input?.attachments) ? input.attachments : [];
    const merged = [
      ...messages.map((message, index) => ({
        ...message,
        type: "message",
        _order: index,
      })),
      ...attachments.map((attachment, index) => ({
        ...attachment,
        type: "attachment",
        _order: messages.length + index,
      })),
    ];
    // Sem anexos, mantém a ordem original das notas (paginação e destaques).
    if (attachments.length === 0) return merged;
    merged.sort((a, b) => {
      const ta = Date.parse(itemTime(a)) || 0;
      const tb = Date.parse(itemTime(b)) || 0;
      if (ta !== tb) return ta - tb;
      return a._order - b._order;
    });
    return merged;
  }

  function renderAttachment(item) {
    const size = escapeHtml(formatBytes(item.sizeBytes ?? item.size_bytes));
    const time = formatTime(itemTime(item));
    const kind = item.kind === "image" ? "image" : "pdf";
    const icon = kind === "image"
      ? `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>`
      : `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>`;
    const label = kind === "image" ? "Foto" : "PDF";
    const media = kind === "image"
      ? `<button type="button" class="attachment-media-btn" data-open-attachment="${escapeAttr(item.id)}" data-attachment-kind="image" aria-label="Abrir foto">
           <div class="attachment-preview-loading" data-attachment-preview="${escapeAttr(item.id)}">Carregando imagem…</div>
           <img class="attachment-preview hidden" data-attachment-img="${escapeAttr(item.id)}" alt="Foto" decoding="async" />
         </button>`
      : `<button type="button" class="attachment-doc-btn" data-open-attachment="${escapeAttr(item.id)}" data-attachment-kind="pdf" aria-label="Abrir PDF">
           <div class="attachment-card">
             <div class="attachment-icon" aria-hidden="true">${icon}</div>
             <div class="attachment-body">
               <div class="attachment-kind">${label}${size ? ` • ${size}` : ""}</div>
             </div>
             <div class="attachment-open-label">Abrir</div>
           </div>
         </button>`;
    const selectingFiles = selecting && selectionTarget === "attachments";
    const isSelected = selectingFiles && selectedAttachments.has(item.id);
    const isPinned = getPinnedAttachmentIds().has(item.id);
    return `
        <div class="message-bubble own attachment-bubble ${kind === "image" ? "attachment-image" : "attachment-doc"}${
          selectingFiles ? " selectable" : ""
        }${isSelected ? " selected" : ""}" data-attachment-id="${escapeAttr(item.id)}" data-attachment-kind="${escapeAttr(kind)}"${
          selectingFiles
            ? ` role="checkbox" aria-checked="${isSelected}" tabindex="0"`
            : ""
        }>
          ${
            selectingFiles
              ? `<span class="message-select-mark" aria-hidden="true">
                   <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                     <polyline points="20 6 9 17 4 12"></polyline>
                   </svg>
                 </span>`
              : ""
          }
          ${media}
          <div class="message-meta">
            ${isSelected ? `<span class="attachment-pin-badge">Selecionado</span>` : ""}
            ${isPinned ? `<span class="message-pin-badge">Fixada</span>` : ""}
            <span class="message-time">${time}</span>
          </div>
        </div>`;
  }

  async function hydrateAttachmentPreviews(items) {
    if (typeof getAttachmentUrl !== "function") return;
    const token = ++previewGeneration;
    for (const item of items) {
      if (item?.kind !== "image" || !item?.id) continue;
      const img = container.querySelector(`[data-attachment-img="${CSS.escape(item.id)}"]`);
      const loading = container.querySelector(`[data-attachment-preview="${CSS.escape(item.id)}"]`);
      if (!img || img.dataset.loaded === "1") continue;
      img.dataset.loaded = "1";
      const urlGeneration = getAttachmentUrlGeneration();
      try {
        const url = await getAttachmentUrl(item);
        if (
          token !== previewGeneration ||
          urlGeneration !== getAttachmentUrlGeneration() ||
          !img.isConnected
        ) continue;
        if (!url) {
          img.dataset.loaded = "";
          if (loading) {
            loading.textContent = "Arquivo indisponível.";
            loading.classList.remove("hidden");
          }
          continue;
        }
        img.onload = () => {
          if (token !== previewGeneration || !img.isConnected) return;
          img.classList.remove("hidden");
          loading?.classList.add("hidden");
        };
        img.onerror = () => {
          if (token !== previewGeneration || !img.isConnected) return;
          img.dataset.loaded = "";
          if (loading) {
            loading.textContent = "Não foi possível abrir esta imagem.";
            loading.classList.remove("hidden");
          }
        };
        img.src = url;
        if (img.complete && img.naturalWidth > 0) {
          img.classList.remove("hidden");
          loading?.classList.add("hidden");
        }
      } catch {
        if (token !== previewGeneration || !img.isConnected) continue;
        img.dataset.loaded = "";
        if (loading) {
          loading.textContent = "Não foi possível carregar esta imagem.";
          loading.classList.remove("hidden");
        }
      }
    }
  }

  function renderMessages(
    input,
    { scrollToBottom: toBottom = false, preserveScroll = false, scrollToMessage = null } = {}
  ) {
    lastMessages = normalizeItems(input);

    if (lastMessages.length === 0) {
      container.innerHTML = emptyMessages();
      container.scrollTop = 0;
      return;
    }

    const start = Math.max(0, lastMessages.length - windowSize);
    const visible = lastMessages.slice(start);
    const previousHeight = container.scrollHeight;
    const previousTop = container.scrollTop;
    const older =
      start > 0
        ? `<button class="load-older-btn" type="button">Carregar ${Math.min(pageSize, start)} nota(s) anterior(es)</button>`
        : "";
    const pinnedIds =
      selecting && selectionMode === "pin" ? getPinnedIds() : new Set();

    container.innerHTML =
      older +
      visible
        .map(item => {
          if (isAttachment(item)) return renderAttachment(item);
          const message = item;
          const isPinned = pinnedIds.has(message.id);
          const isSelected =
            selecting && !isPinned && selected.has(message.id);
          return `
        <div class="message-bubble ${message.is_own ? "own" : "other"}${
          selecting ? " selectable" : ""
        }${isPinned ? " pin-locked" : ""}${
          isSelected ? " selected" : ""
        }" data-msg-id="${escapeAttr(message.id)}"${
          selecting
            ? ` role="checkbox" aria-checked="${
                isPinned || isSelected
              }" aria-disabled="${isPinned}" tabindex="${isPinned ? -1 : 0}"`
            : ""
        }>
          ${
            selecting
              ? `<span class="message-select-mark" aria-hidden="true">
                   ${
                     isPinned
                       ? `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M12 17v5"></path>
                            <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"></path>
                          </svg>`
                       : `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                            <polyline points="20 6 9 17 4 12"></polyline>
                          </svg>`
                   }
                 </span>`
              : ""
          }
          <div class="message-text markdown-body">${render(message.content)}</div>
          <div class="message-meta">
            ${isPinned ? `<span class="message-pin-badge">Fixada</span>` : ""}
            <span class="message-time">${formatTime(message.created_at)}</span>
            <div class="message-actions">
              <button class="msg-edit-btn" type="button" data-msg-id="${escapeAttr(message.id)}">Editar</button>
              <button class="msg-delete-btn" type="button" data-msg-id="${escapeAttr(message.id)}">Excluir</button>
            </div>
          </div>
        </div>
      `;
        })
        .join("");

    const olderButton = container.querySelector(".load-older-btn");
    if (olderButton) {
      olderButton.addEventListener("click", () => {
        windowSize += pageSize;
        renderMessages(lastMessages, { preserveScroll: true });
      });
    }

    bindActions();
    hydrateAttachmentPreviews(visible.filter(isAttachment));

    if (preserveScroll) {
      container.scrollTop = previousTop + (container.scrollHeight - previousHeight);
    } else if (toBottom) {
      scrollToBottom();
    }

    if (scrollToMessage) {
      const target = [...container.querySelectorAll(".message-bubble")].find(
        bubble =>
          bubble.dataset.msgId === scrollToMessage ||
          bubble.dataset.attachmentId === scrollToMessage
      );
      if (target) {
        target.scrollIntoView({ block: "center", inline: "nearest" });
        target.classList.add("highlight");
        if (highlightTimer) clearTimeout(highlightTimer);
        highlightTimer = setTimeout(() => {
          target.classList.remove("highlight");
          highlightTimer = null;
        }, HIGHLIGHT_MS);
      }
    }
  }

  function toggleSelection(messageId) {
    if (!selecting || selectionTarget !== "notes" || !messageId) return;
    // No modo de fixar, uma nota já fixada aparece travada e não alterna.
    if (selectionMode === "pin" && getPinnedIds().has(messageId)) return;
    if (selected.has(messageId)) selected.delete(messageId);
    else selected.add(messageId);
    emitSelection();
    renderMessages(lastMessages, { preserveScroll: true });
  }

  function toggleAttachmentSelection(attachmentId) {
    if (!selecting || selectionTarget !== "attachments" || !attachmentId) return;
    if (selectedAttachments.has(attachmentId)) selectedAttachments.delete(attachmentId);
    else selectedAttachments.add(attachmentId);
    emitSelection();
    renderMessages(lastMessages, { preserveScroll: true });
  }

  function goToItem(itemId, kind) {
    if (!itemId) return false;
    const index = lastMessages.findIndex(item =>
      kind === "attachment" ? isAttachment(item) && item.id === itemId
        : isMessage(item) && item.id === itemId
    );
    if (index < 0) return false;

    const needed = lastMessages.length - index;
    if (needed > windowSize) windowSize = needed;
    renderMessages(lastMessages, { scrollToMessage: itemId });
    return true;
  }

  return {
    pageSize,

    reset(chatId) {
      windowSize = windows.get(chatId) || pageSize;
      lastMessages = [];
      selecting = false;
      selected.clear();
      selectedAttachments.clear();
      emitSelection();
    },

    save(chatId) {
      if (chatId) windows.set(chatId, windowSize);
    },

    scrollTop() {
      return container.scrollTop;
    },

    setScrollTop(value) {
      container.scrollTop = value;
    },

    isNearBottom,
    scrollToBottom,

    isSelecting() {
      return selecting;
    },

    setSelectionMode(enabled, mode = "share", target = "notes") {
      selecting = Boolean(enabled);
      selectionMode = mode;
      selectionTarget = target;
      if (!selecting || target !== "notes") selected.clear();
      if (!selecting || target !== "attachments") selectedAttachments.clear();
      renderMessages(lastMessages, { preserveScroll: true });
      emitSelection();
    },

    clearSelection() {
      selected.clear();
      selectedAttachments.clear();
      emitSelection();
      if (selecting) renderMessages(lastMessages, { preserveScroll: true });
    },

    selectAll() {
      if (selectionTarget === "attachments") {
        lastMessages.forEach(item => {
          if (isAttachment(item)) selectedAttachments.add(item.id);
        });
      } else {
        const pinnedIds =
          selecting && selectionMode === "pin" ? getPinnedIds() : new Set();
        lastMessages.forEach(item => {
          if (!isMessage(item)) return;
          if (!pinnedIds.has(item.id)) selected.add(item.id);
        });
      }
      emitSelection();
      if (selecting) renderMessages(lastMessages, { preserveScroll: true });
    },

    toggleSelection,
    selectedIds() {
      return selectionTarget === "attachments"
        ? [...selectedAttachments]
        : [...selected];
    },

    goToMessage(messageId) {
      return goToItem(messageId, "message");
    },

    goToAttachment(attachmentId) {
      return goToItem(attachmentId, "attachment");
    },

    render: renderMessages,
  };
}
