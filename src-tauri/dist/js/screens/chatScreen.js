import { $, formatTime } from "../core/dom.js";
import { render } from "../core/markdown/markdownRenderer.js";
import { openExternal } from "../core/openExternal.js";
import { showToast } from "../core/toast.js";
import { attachLongPress } from "../ui/longPress.js";
import { createMarkdownEditor } from "../ui/markdownEditor.js";

export function chatScreen({ storage, actions, nav }) {
  const content = $("#app-content");
  const detail = $("#chat-detail");
  const title = $("#chat-detail-title");
  const messagesContainer = $("#chat-messages");
  const tagsContainer = $("#chat-tags");
  const messageInput = $("#message-input");
  const sendBtn = $("#send-btn");
  const backBtn = $("#chat-back");
  const summaryBtn = $("#chat-summary-btn");

  const editor = createMarkdownEditor({
    container: $("#composer-editor"),
    textarea: messageInput,
  });

  const draftsSaveDelay = 250;
  const pageSize = 50;
  const windows = new Map();
  let draftTimer = null;
  let chatId = null;
  let scrollTop = 0;
  let windowSize = pageSize;

  function autoResize() {
    const maxHeight = Math.max(56, Math.round(window.innerHeight * 0.32));
    messageInput.style.height = "auto";
    const next = Math.min(messageInput.scrollHeight, maxHeight);
    messageInput.style.height = `${next}px`;
    messageInput.style.overflowY = messageInput.scrollHeight > maxHeight ? "auto" : "hidden";
  }

  function persistDraft() {
    if (!chatId) return;
    storage.saveDraft(chatId, messageInput.value);
  }

  function scheduleDraftSave() {
    if (draftTimer) clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      draftTimer = null;
      persistDraft();
    }, draftsSaveDelay);
  }

  function saveDraft() {
    if (draftTimer) {
      clearTimeout(draftTimer);
      draftTimer = null;
    }
    persistDraft();
  }

  function restoreDraft() {
    messageInput.value = chatId ? storage.getDraft(chatId) : "";
    editor.reset();
    autoResize();
  }

  function sendMessage() {
    if (!chatId) return;
    const text = messageInput.value.trim();
    if (!text) return;

    if (!actions.messages.send(chatId, text)) return;

    messageInput.value = "";
    storage.saveDraft(chatId, "");
    editor.reset();
    autoResize();
    renderMessages({ scrollToBottom: true });
  }

  function renderMessages({ scrollToBottom = false, preserveScroll = false } = {}) {
    const messages = storage.getMessages(chatId);

    if (messages.length === 0) {
      messagesContainer.innerHTML = `
        <div class="empty-state">
          <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
            <path d="M12 20h9"></path>
            <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
          </svg>
          <p>Nenhuma nota ainda</p>
          <p class="label">Escreva sua primeira nota abaixo</p>
        </div>`;
      messagesContainer.scrollTop = 0;
      return;
    }

    const start = Math.max(0, messages.length - windowSize);
    const visible = messages.slice(start);
    const previousHeight = messagesContainer.scrollHeight;
    const previousTop = messagesContainer.scrollTop;
    const older = start > 0
      ? `<button class="load-older-btn" type="button">Carregar ${Math.min(pageSize, start)} nota(s) anterior(es)</button>`
      : "";

    messagesContainer.innerHTML = older + visible.map(message => `
      <div class="message-bubble ${message.is_own ? "own" : "other"}" data-msg-id="${escapeAttr(message.id)}">
        <div class="message-text markdown-body">${render(message.content)}</div>
        <div class="message-meta">
          <span class="message-time">${formatTime(message.created_at)}</span>
          <div class="message-actions">
            <button class="msg-edit-btn" data-msg-id="${escapeAttr(message.id)}">Editar</button>
            <button class="msg-delete-btn" data-msg-id="${escapeAttr(message.id)}">Excluir</button>
          </div>
        </div>
      </div>
    `).join("");

    const olderButton = messagesContainer.querySelector(".load-older-btn");
    if (olderButton) {
      olderButton.addEventListener("click", () => {
        windowSize += pageSize;
        renderMessages({ preserveScroll: true });
      });
    }

    messagesContainer.querySelectorAll(".msg-edit-btn").forEach(button => {
      button.addEventListener("click", () => {
        nav.dispatch("editNote", { chatId, messageId: button.dataset.msgId });
      });
    });

    messagesContainer.querySelectorAll(".msg-delete-btn").forEach(button => {
      button.addEventListener("click", () => {
        nav.dispatch("deleteNote", { chatId, messageId: button.dataset.msgId });
      });
    });

    messagesContainer.querySelectorAll(".message-bubble").forEach(bubble => {
      attachLongPress(bubble, () => {
        nav.dispatch("openNoteMenu", { chatId, messageId: bubble.dataset.msgId });
      });
    });

    if (preserveScroll) {
      messagesContainer.scrollTop =
        previousTop + (messagesContainer.scrollHeight - previousHeight);
    } else if (scrollToBottom) {
      messagesContainer.scrollTop = messagesContainer.scrollHeight;
    }
  }

  function escapeAttr(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function renderTags() {
    const tags = storage.getTags(chatId);

    tagsContainer.innerHTML = tags.map(tag => `
      <span class="tag-chip" data-tag-id="${escapeAttr(tag.id)}">
        ${escapeText(tag.name)}
        <button data-tag-id="${escapeAttr(tag.id)}">&times;</button>
      </span>
    `).join("");

    const addBtn = document.createElement("button");
    addBtn.textContent = "+";
    addBtn.className = "tag-chip";
    addBtn.title = "Criar tag";
    addBtn.addEventListener("click", createTag);
    tagsContainer.appendChild(addBtn);

    tagsContainer.querySelectorAll(".tag-chip button").forEach(button => {
      button.addEventListener("click", event => {
        event.stopPropagation();
        actions.tags.delete(chatId, button.dataset.tagId);
        renderTags();
      });
    });
  }

  function escapeText(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function createTag() {
    if (!chatId) return;
    const name = prompt("Nome da tag:");
    if (!name || !name.trim()) return;

    if (actions.tags.create(chatId, name)) {
      renderTags();
    }
  }

  function generateSummary() {
    if (!chatId) return;
    showToast("Gerando resumo...");

    const chat = storage.getChats().find(item => item.id === chatId);
    const messages = storage.getMessages(chatId);
    const name = chat ? chat.name : "Conversa";

    let summary;
    if (messages.length === 0) {
      summary = `Nenhuma nota no chat "${name}" ainda.`;
    } else {
      const preview = messages.map(message => message.content).join(" ");
      summary = `O chat "${name}" tem ${messages.length} ${messages.length === 1 ? "nota" : "notas"}. Prévia: ${preview.length > 200 ? preview.slice(0, 200) + "..." : preview}`;
    }

    showToast(summary);
  }

  function handleInputKeydown(event) {
    if (event.key !== "Enter") return;
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    sendMessage();
  }

  messagesContainer.addEventListener("click", event => {
    const link = event.target.closest("a[href]");
    if (!link) return;
    event.preventDefault();
    openExternal(link.getAttribute("href"));
  });

  messageInput.addEventListener("input", () => {
    autoResize();
    scheduleDraftSave();
  });
  sendBtn.addEventListener("click", sendMessage);
  messageInput.addEventListener("keydown", handleInputKeydown);
  backBtn.addEventListener("click", () => nav.dispatch("back"));
  summaryBtn.addEventListener("click", generateSummary);

  return {
    onEnter(params = {}, meta = {}) {
      const nextChatId = params.chatId;
      const chat = storage.getChats().find(item => item.id === nextChatId);
      if (!chat) {
        nav.dispatch("back");
        return;
      }

      const reentering = meta.reenter === true;
      chatId = nextChatId;
      windowSize = windows.get(chatId) || pageSize;

      content.style.display = "none";
      detail.classList.remove("hidden");
      title.textContent = chat.name;

      renderMessages();
      renderTags();
      restoreDraft();

      if (reentering) {
        messagesContainer.scrollTop = scrollTop;
      } else {
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
        messageInput.focus();
      }
    },

    onExit() {
      saveDraft();
      if (chatId) windows.set(chatId, windowSize);
      scrollTop = messagesContainer.scrollTop;
      chatId = null;
      detail.classList.add("hidden");
      content.style.display = "";
    },
  };
}
