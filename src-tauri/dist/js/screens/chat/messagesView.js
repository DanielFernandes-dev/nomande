import { formatTime } from "../../core/dom.js";
import { render } from "../../core/markdown/markdownRenderer.js";
import { attachLongPress } from "../../ui/longPress.js";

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

const HIGHLIGHT_MS = 1500;

export function createMessagesView({
  container,
  nav,
  getChatId,
  pageSize = 50,
  onSelectionChange = () => {},
  beforeOverlay = () => {},
  getPinnedIds = () => new Set(),
}) {
  const windows = new Map();
  let windowSize = pageSize;
  let lastMessages = [];
  let selecting = false;
  let selectionMode = "share";
  const selected = new Set();
  let highlightTimer = null;

  function emitSelection() {
    onSelectionChange([...selected]);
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

    container.querySelectorAll(".message-bubble").forEach(bubble => {
      if (selecting) {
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
  }

  function renderMessages(
    messages,
    { scrollToBottom: toBottom = false, preserveScroll = false, scrollToMessage = null } = {}
  ) {
    lastMessages = messages;

    if (messages.length === 0) {
      container.innerHTML = emptyMessages();
      container.scrollTop = 0;
      return;
    }

    const start = Math.max(0, messages.length - windowSize);
    const visible = messages.slice(start);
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
        .map(message => {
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
        renderMessages(messages, { preserveScroll: true });
      });
    }

    bindActions();

    if (preserveScroll) {
      container.scrollTop = previousTop + (container.scrollHeight - previousHeight);
    } else if (toBottom) {
      scrollToBottom();
    }

    if (scrollToMessage) {
      const target = [...container.querySelectorAll(".message-bubble")].find(
        bubble => bubble.dataset.msgId === scrollToMessage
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
    if (!selecting || !messageId) return;
    // No modo de fixar, uma nota já fixada aparece travada e não alterna.
    if (selectionMode === "pin" && getPinnedIds().has(messageId)) return;
    if (selected.has(messageId)) selected.delete(messageId);
    else selected.add(messageId);
    emitSelection();
    renderMessages(lastMessages, { preserveScroll: true });
  }

  return {
    pageSize,

    reset(chatId) {
      windowSize = windows.get(chatId) || pageSize;
      lastMessages = [];
      selecting = false;
      selected.clear();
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

    setSelectionMode(enabled, mode = "share") {
      selecting = Boolean(enabled);
      selectionMode = mode;
      renderMessages(lastMessages, { preserveScroll: true });
      emitSelection();
    },

    clearSelection() {
      selected.clear();
      emitSelection();
      if (selecting) renderMessages(lastMessages, { preserveScroll: true });
    },

    selectAll() {
      const pinnedIds =
        selecting && selectionMode === "pin" ? getPinnedIds() : new Set();
      lastMessages.forEach(message => {
        if (!pinnedIds.has(message.id)) selected.add(message.id);
      });
      emitSelection();
      if (selecting) renderMessages(lastMessages, { preserveScroll: true });
    },

    toggleSelection,
    selectedIds() {
      return [...selected];
    },
    selectionCount() {
      return selected.size;
    },

    goToMessage(messageId) {
      if (!messageId) return false;
      const index = lastMessages.findIndex(message => message.id === messageId);
      if (index < 0) return false;

      const needed = lastMessages.length - index;
      if (needed > windowSize) windowSize = needed;
      renderMessages(lastMessages, { scrollToMessage: messageId });
      return true;
    },

    render: renderMessages,
  };
}
