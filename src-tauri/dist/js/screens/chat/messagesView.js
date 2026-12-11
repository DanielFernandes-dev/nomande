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

export function createMessagesView({ container, nav, getChatId, pageSize = 50 }) {
  const windows = new Map();
  let windowSize = pageSize;

  function bindActions() {
    container.querySelectorAll(".msg-edit-btn").forEach(button => {
      button.addEventListener("click", () => {
        nav.dispatch("editNote", {
          chatId: getChatId(),
          messageId: button.dataset.msgId,
        });
      });
    });

    container.querySelectorAll(".msg-delete-btn").forEach(button => {
      button.addEventListener("click", () => {
        nav.dispatch("deleteNote", {
          chatId: getChatId(),
          messageId: button.dataset.msgId,
        });
      });
    });

    container.querySelectorAll(".message-bubble").forEach(bubble => {
      attachLongPress(bubble, () => {
        nav.dispatch("openNoteMenu", {
          chatId: getChatId(),
          messageId: bubble.dataset.msgId,
        });
      });
    });
  }

  function renderMessages(messages, { scrollToBottom = false, preserveScroll = false } = {}) {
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

    container.innerHTML =
      older +
      visible
        .map(
          message => `
        <div class="message-bubble ${message.is_own ? "own" : "other"}" data-msg-id="${escapeAttr(message.id)}">
          <div class="message-text markdown-body">${render(message.content)}</div>
          <div class="message-meta">
            <span class="message-time">${formatTime(message.created_at)}</span>
            <div class="message-actions">
              <button class="msg-edit-btn" type="button" data-msg-id="${escapeAttr(message.id)}">Editar</button>
              <button class="msg-delete-btn" type="button" data-msg-id="${escapeAttr(message.id)}">Excluir</button>
            </div>
          </div>
        </div>
      `
        )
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
    } else if (scrollToBottom) {
      container.scrollTop = container.scrollHeight;
    }
  }

  return {
    pageSize,

    reset(chatId) {
      windowSize = windows.get(chatId) || pageSize;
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

    render: renderMessages,
  };
}
