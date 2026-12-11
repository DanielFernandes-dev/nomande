import { $ } from "../core/dom.js";
import { openExternal } from "../core/openExternal.js";
import { showToast } from "../core/toast.js";
import { createComposer } from "./chat/composer.js";
import { createMessagesView } from "./chat/messagesView.js";
import { createTagsView } from "./chat/tagsView.js";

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

  let chatId = null;
  let scrollTop = 0;

  const messages = createMessagesView({
    container: messagesContainer,
    nav,
    getChatId: () => chatId,
  });

  const tags = createTagsView({
    container: tagsContainer,
    storage,
    actions,
    getChatId: () => chatId,
  });

  const composer = createComposer({
    storage,
    actions,
    textarea: messageInput,
    container: $("#composer-editor"),
    sendBtn,
    getChatId: () => chatId,
    onSent: () => renderMessages({ scrollToBottom: true }),
  });

  function renderMessages(options = {}) {
    if (!chatId) return;
    messages.render(storage.getMessages(chatId), options);
  }

  function generateSummary() {
    if (!chatId) return;
    showToast("Gerando resumo...");

    const chat = storage.getChats().find(item => item.id === chatId);
    const list = storage.getMessages(chatId);
    const name = chat ? chat.name : "Conversa";

    let summary;
    if (list.length === 0) {
      summary = `Nenhuma nota no chat "${name}" ainda.`;
    } else {
      const preview = list.map(message => message.content).join(" ");
      summary = `O chat "${name}" tem ${list.length} ${list.length === 1 ? "nota" : "notas"}. Prévia: ${preview.length > 200 ? `${preview.slice(0, 200)}...` : preview}`;
    }

    showToast(summary);
  }

  messagesContainer.addEventListener("click", event => {
    const link = event.target.closest("a[href]");
    if (!link) return;
    event.preventDefault();
    openExternal(link.getAttribute("href"));
  });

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
      messages.reset(chatId);

      content.style.display = "none";
      detail.classList.remove("hidden");
      title.textContent = chat.name;

      renderMessages();
      tags.render();
      composer.restoreDraft();

      if (reentering) {
        messages.setScrollTop(scrollTop);
      } else {
        messages.setScrollTop(messagesContainer.scrollHeight);
        composer.focus();
      }
    },

    onExit() {
      composer.saveDraft();
      if (chatId) messages.save(chatId);
      scrollTop = messages.scrollTop();
      chatId = null;
      detail.classList.add("hidden");
      content.style.display = "";
    },
  };
}
