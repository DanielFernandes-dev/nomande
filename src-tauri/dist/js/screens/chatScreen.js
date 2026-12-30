import { $ } from "../core/dom.js";
import { openExternal } from "../core/openExternal.js";
import { shareText } from "../core/share.js";
import { showToast } from "../core/toast.js";
import { createViewportManager } from "../core/viewportManager.js";
import { logMedia } from "../core/media/mediaDebug.js";
import { createComposer } from "./chat/composer.js";
import { createMessagesView } from "./chat/messagesView.js";
import { createPinnedBar } from "./chat/pinnedBar.js";

function markdownFor(list) {
  return list
    .map(message => String(message.content ?? "").trim())
    .filter(Boolean)
    .join("\n\n");
}

export function chatScreen({ storage, actions, nav }) {
  const content = $("#app-content");
  const detail = $("#chat-detail");
  const title = $("#chat-detail-title");
  const messagesContainer = $("#chat-messages");
  const pinnedBarContainer = $("#chat-pinned-bar");
  const messageInput = $("#message-input");
  const sendBtn = $("#send-btn");
  const attachBtn = $("#attach-btn");
  const backBtn = $("#chat-back");
  const profileBtn = $("#chat-profile-btn");
  const backgroundBtn = $("#chat-background-btn");
  const shareBtn = $("#chat-share-btn");
  const pinnedBtn = $("#chat-pinned-btn");
  const attachmentsBtn = $("#chat-attachments-btn");
  const headerAvatar = $("#chat-header-avatar");
  const selectionBar = $("#chat-selection-bar");
  const selectionCount = $("#selection-count");
  const selectionShare = $("#selection-share-btn");
  const selectionForward = $("#selection-forward-btn");
  const selectionPin = $("#selection-pin-btn");
  const selectionUnpin = $("#selection-unpin-btn");
  const selectionDelete = $("#selection-delete-btn");
  const selectionAll = $("#selection-all-btn");

  let chatId = null;
  let chatName = "";
  let scrollTop = 0;
  let stickToBottom = true;
  let listenersAttached = false;
  let selectionMode = "share";
  let appearanceToken = 0;
  let messageRenderToken = 0;
  let suppressMessageRenderUntil = 0;
  const viewport = createViewportManager();

  const messages = createMessagesView({
    container: messagesContainer,
    nav,
    getChatId: () => chatId,
    onSelectionChange: updateSelectionBar,
    beforeOverlay: () => composer.blur(),
    getPinnedIds: () =>
      new Set(actions.pins.list(chatId).map(pin => pin.message_id)),
    getPinnedAttachmentIds: () =>
      new Set(pinnedAttachmentIds),
    getAttachmentUrl: attachment =>
      actions.chatAttachments.getUrl(chatId, attachment),
    onOpenAttachment: ({ attachmentId, kind }) => {
      if (!chatId || !attachmentId) return;
      composer.blur();
      if (kind === "pdf") {
        void actions.chatAttachments.openPdf(chatId, attachmentId);
        return;
      }
      nav.dispatch("openAttachmentViewer", { chatId, attachmentId, kind: "image" });
    },
  });

  const pinnedBar = createPinnedBar({
    container: pinnedBarContainer,
    storage,
    actions,
    getChatId: () => chatId,
    messages,
    onOpenList: () => {
      if (!chatId || messages.isSelecting()) return;
      composer.blur();
      nav.dispatch("openPinned", { chatId });
    },
  });

  const composer = createComposer({
    storage,
    actions,
    textarea: messageInput,
    container: $("#composer-editor"),
    sendBtn,
    attachBtn,
    getChatId: () => chatId,
    onSent: () => renderMessages({ scrollToBottom: true }),
    onAttach: () => nav.dispatch("openAttach", { chatId }),
  });

  let attachments = [];
  let pinnedAttachmentIds = new Set();

  async function refreshPinnedAttachmentIds() {
    try {
      const pins = await actions.attachmentsPins?.list?.(chatId);
      pinnedAttachmentIds = new Set((Array.isArray(pins) ? pins : []).map(pin => pin.attachment_id));
    } catch {
      pinnedAttachmentIds = new Set();
    }
  }

  function chatInitial() {
    const text = String(chatName || "?").trim();
    return text ? text.slice(0, 1).toUpperCase() : "?";
  }

  async function refreshAppearance() {
    if (!chatId) return;
    const token = ++appearanceToken;
    let appearance = null;
    try {
      appearance = await actions.chatAppearance?.get?.(chatId);
    } catch {
      appearance = null;
    }
    if (token !== appearanceToken || !chatId) return;
    detail.classList.toggle("has-custom-bg", appearance?.backgroundType && appearance.backgroundType !== "default");

    // Avatar do cabeçalho.
    headerAvatar.textContent = chatInitial();
    headerAvatar.style.backgroundImage = "";
    headerAvatar.classList.remove("has-image");
    const avatarId = appearance?.avatarAttachmentId;
    if (avatarId) {
      try {
        const url = await actions.chatAppearance?.imageUrl?.(chatId, avatarId);
        if (token === appearanceToken && url) {
          headerAvatar.style.backgroundImage = `url("${url}")`;
          headerAvatar.classList.add("has-image");
          headerAvatar.textContent = "";
        }
      } catch {}
    }

    // Fundo por imagem.
    detail.style.removeProperty("--chat-bg-image");
    detail.style.removeProperty("--chat-bg-color");
    if (appearance?.backgroundType === "color" && appearance.backgroundColor) {
      detail.dataset.bg = "color";
      detail.style.setProperty("--chat-bg-color", appearance.backgroundColor);
    } else if (appearance?.backgroundType === "image" && appearance.backgroundAttachmentId) {
      detail.dataset.bg = "image";
      try {
        const url = await actions.chatAppearance?.imageUrl?.(chatId, appearance.backgroundAttachmentId);
        if (token === appearanceToken && url) {
          detail.style.setProperty("--chat-bg-image", `url("${url}")`);
        }
      } catch {}
    } else {
      detail.dataset.bg = "default";
    }
  }

  function sameAttachments(a, b) {
    if (a === b) return true;
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, index) => {
      const other = b[index];
      const sizeA = item?.sizeBytes ?? item?.size_bytes;
      const sizeB = other?.sizeBytes ?? other?.size_bytes;
      const timeA = item?.createdAt ?? item?.created_at ?? item?.updatedAt ?? item?.updated_at;
      const timeB = other?.createdAt ?? other?.created_at ?? other?.updatedAt ?? other?.updated_at;
      return item?.id === other?.id && sizeA === sizeB && timeA === timeB && item?.kind === other?.kind;
    });
  }

  async function loadAttachments() {
    let loaded = [];
    if (chatId) {
      try {
        loaded = await actions.chatAttachments.list(chatId);
      } catch {
        loaded = [];
      }
    }
    if (!Array.isArray(loaded)) loaded = [];
    const changed = !sameAttachments(attachments, loaded);
    attachments = loaded;
    return changed;
  }

  function renderMessages(options = {}) {
    if (!chatId) return;
    messages.render({ messages: storage.getMessages(chatId), attachments }, options);
  }

  async function refreshAttachments(options = {}) {
    await refreshPinnedAttachmentIds();
    const changed = await loadAttachments();
    // Evita redesenhar sem necessidade: isso apagaria o destaque de "ir para
    // nota" e disputaria a rolagem preservada pelo fluxo de paginação.
    if (changed) {
      logMedia(null, "ui.render", { chatId, attachments: attachments.length, messages: storage.getMessages(chatId).length });
      renderMessages(options);
    }
  }

  function updateSelectionBar(ids = messages.selectedIds(), fileIds = [], info = {}) {
    const files = (info.target || (selectionMode === "files" ? "attachments" : "notes")) === "attachments";
    const count = files ? fileIds.length : ids.length;
    const pinning = selectionMode === "pin";
    if (selectionCount) {
      selectionCount.textContent = count
        ? files
          ? `${count} ${count === 1 ? "arquivo selecionado" : "arquivos selecionados"}`
          : `${count} ${count === 1 ? "nota selecionada" : "notas selecionadas"}`
        : files
          ? "Selecione arquivos"
          : "Selecione notas";
    }
    if (selectionAll) {
      selectionAll.textContent = files ? "Todos" : "Todas";
      selectionAll.classList.toggle("hidden", files && pinning);
    }
    if (selectionShare) {
      selectionShare.classList.toggle("hidden", pinning || files);
      selectionShare.disabled = count === 0;
    }
    if (selectionForward) {
      selectionForward.classList.toggle("hidden", pinning || files);
      selectionForward.disabled = count === 0;
    }
    if (selectionPin) {
      selectionPin.classList.toggle("hidden", files ? false : !pinning);
      selectionPin.disabled = count === 0;
      selectionPin.textContent = files
        ? `Fixar ${count} ${count === 1 ? "arquivo" : "arquivos"}`
        : `Fixar ${count} ${count === 1 ? "nota" : "notas"}`;
    }
    if (selectionUnpin) {
      selectionUnpin.classList.toggle("hidden", !files);
      selectionUnpin.disabled = count === 0;
    }
    if (selectionDelete) {
      selectionDelete.classList.toggle("hidden", !files);
      selectionDelete.disabled = count === 0;
    }
  }

  function setSelectionMode(enabled, mode = "share", target = null) {
    const files = mode === "files";
    if (enabled) selectionMode = mode;
    detail.classList.toggle("is-selecting", enabled);
    selectionBar.classList.toggle("hidden", !enabled);
    title.textContent = enabled
      ? files
        ? "Selecionar arquivos"
        : selectionMode === "pin"
          ? "Fixar notas"
          : "Selecionar notas"
      : chatName;
    if (enabled) composer.blur();
    messages.setSelectionMode(
      enabled,
      files ? "share" : selectionMode,
      target || (files ? "attachments" : "notes")
    );
    updateSelectionBar();

    // Overlay sem DOM: Escape e o botão do header precisam cancelar a seleção.
    if (enabled) document.addEventListener("keydown", handleSelectionKey);
    else document.removeEventListener("keydown", handleSelectionKey);
  }

  function handleSelectionKey(event) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    nav.dispatch("dismiss");
  }

  function clearSelection() {
    messages.clearSelection();
    updateSelectionBar();
  }

  function sortedMessages(targetChatId, ids = null) {
    const list = storage.getMessages(targetChatId);
    const filtered = ids ? list.filter(message => ids.includes(message.id)) : list;
    return [...filtered].sort(
      (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)
    );
  }

  async function shareConversation(targetChatId = chatId) {
    if (!targetChatId) return false;
    const chat = storage.getChats().find(item => item.id === targetChatId);
    const text = markdownFor(sortedMessages(targetChatId));
    if (!text) {
      showToast("Nenhuma nota para compartilhar.");
      return false;
    }
    return shareText({ title: chat ? chat.name : "", text });
  }

  async function shareSelected() {
    if (!chatId) return;
    const ids = messages.selectedIds();
    if (ids.length === 0) {
      showToast("Selecione ao menos uma nota.");
      return;
    }

    const text = markdownFor(sortedMessages(chatId, ids));
    const shared = await shareText({ title: chatName, text });
    // Cancelou o chooser ou não há app: preserva a seleção para encaminhar.
    if (!shared) return;
    setSelectionMode(false);
    clearSelection();
    nav.dispatch("dismiss");
  }

  function forwardSelected() {
    if (!chatId) return;
    const ids = messages.selectedIds();
    if (ids.length === 0) {
      showToast("Selecione ao menos uma nota.");
      return;
    }
    nav.dispatch("forward", { chatId, messageIds: ids });
  }

  function pinSelected() {
    if (!chatId) return;
    const ids = messages.selectedIds();
    if (ids.length === 0) {
      showToast("Selecione ao menos uma nota.");
      return;
    }

    const count = actions.pins.pinMany(chatId, ids);
    if (count === null) return; // A falha de gravação já mostra o toast.
    if (count === 0) {
      showToast("Nenhuma nota nova para fixar");
      return;
    }

    showToast(`${count} ${count === 1 ? "nota fixada" : "notas fixadas"}`);
    setSelectionMode(false);
    clearSelection();
    pinnedBar.render();
    nav.dispatch("dismiss");
  }

  async function pinSelectedFiles() {
    if (!chatId) return;
    const ids = messages.selectedIds();
    if (ids.length === 0) {
      showToast("Selecione ao menos um arquivo.");
      return;
    }
    const count = await actions.attachmentsPins?.pinMany?.(chatId, ids);
    if (count === null) return;
    if (count === 0) {
      showToast("Nenhum arquivo novo para fixar");
      return;
    }
    showToast(`${count} ${count === 1 ? "arquivo fixado" : "arquivos fixados"}`);
    setSelectionMode(false);
    clearSelection();
    nav.dispatch("dismiss");
  }

  async function unpinSelectedFiles() {
    if (!chatId) return;
    const ids = messages.selectedIds();
    if (ids.length === 0) {
      showToast("Selecione ao menos um arquivo.");
      return;
    }
    let count = 0;
    for (const id of ids) {
      if (await actions.attachmentsPins?.unpin?.(chatId, id)) count += 1;
    }
    showToast(count
      ? `${count} ${count === 1 ? "arquivo desafixado" : "arquivos desafixados"}`
      : "Nenhum arquivo fixado na seleção");
    setSelectionMode(false);
    clearSelection();
    nav.dispatch("dismiss");
  }

  function deleteSelectedFiles() {
    if (!chatId) return;
    const ids = messages.selectedIds();
    if (ids.length === 0) {
      showToast("Selecione ao menos um arquivo.");
      return;
    }
    nav.dispatch("confirmDeleteAttachment", { chatId, attachmentIds: ids });
  }

  function captureStick() {
    if (chatId) stickToBottom = messages.isNearBottom();
  }

  function handleViewportResize() {
    if (!chatId) return;
    if (stickToBottom) messages.scrollToBottom();
  }

  function attachViewportListeners() {
    if (listenersAttached) return;
    listenersAttached = true;
    viewport.start();
    messagesContainer.addEventListener("scroll", captureStick, { passive: true });
    messageInput.addEventListener("focusin", captureStick);
    window.addEventListener("resize", handleViewportResize);
    window.visualViewport?.addEventListener("resize", handleViewportResize);
  }

  function detachViewportListeners() {
    if (!listenersAttached) return;
    listenersAttached = false;
    viewport.stop();
    messagesContainer.removeEventListener("scroll", captureStick);
    messageInput.removeEventListener("focusin", captureStick);
    window.removeEventListener("resize", handleViewportResize);
    window.visualViewport?.removeEventListener("resize", handleViewportResize);
  }

  messagesContainer.addEventListener("click", event => {
    const link = event.target.closest("a[href]");
    if (!link) return;
    event.preventDefault();
    if (messages.isSelecting()) return;
    openExternal(link.getAttribute("href"));
  });

  backBtn.addEventListener("click", () => {
    if (messages.isSelecting()) {
      nav.dispatch("dismiss");
      return;
    }
    nav.dispatch("back");
  });
  profileBtn.addEventListener("click", () => {
    if (!chatId || messages.isSelecting()) return;
    composer.blur();
    nav.dispatch("openProfile", { chatId });
  });
  backgroundBtn.addEventListener("click", () => {
    if (!chatId || messages.isSelecting()) return;
    composer.blur();
    nav.dispatch("openBackground", { chatId });
  });
  shareBtn.addEventListener("click", () => {
    if (messages.isSelecting()) return;
    composer.blur();
    nav.dispatch("openShare", { chatId });
  });
  pinnedBtn.addEventListener("click", () => {
    if (messages.isSelecting()) return;
    composer.blur();
    clearSelection();
    nav.dispatch("openPinNotes", { chatId });
  });
  attachmentsBtn.addEventListener("click", () => {
    if (!chatId || messages.isSelecting()) return;
    composer.blur();
    nav.dispatch("openAttachments", { chatId });
  });
  selectionShare.addEventListener("click", shareSelected);
  selectionForward.addEventListener("click", forwardSelected);
  selectionPin.addEventListener("click", () => {
    if (selectionMode === "files") void pinSelectedFiles();
    else pinSelected();
  });
  selectionUnpin.addEventListener("click", () => void unpinSelectedFiles());
  selectionDelete.addEventListener("click", deleteSelectedFiles);
  selectionAll.addEventListener("click", () => {
    if (!messages.isSelecting()) return;
    messages.selectAll();
  });

  attachViewportListeners();

  return {
    onEnter(params = {}, meta = {}) {
      const nextChatId = params.chatId || chatId;
      const chat = storage.getChats().find(item => item.id === nextChatId);
      if (!chat) {
        nav.dispatch("back");
        return;
      }

      const reentering = meta.reenter === true;
      const sameChat = chatId === nextChatId;
      const previousTop = messages.scrollTop();

      if (!sameChat) {
        // Nenhum anexo da conversa anterior pode vazar na renderização inicial.
        attachments = [];
        messages.reset(nextChatId);
      }

      chatId = nextChatId;
      chatName = chat.name;
      if (!detail.classList.contains("is-selecting")) title.textContent = chat.name;

      content.style.display = "none";
      detail.classList.remove("hidden");
      detail.classList.remove("is-selecting");
      selectionBar.classList.add("hidden");

      // Ao voltar de uma seleção/encaminhamento o estado não pode vazar.
      if (messages.isSelecting()) messages.setSelectionMode(false);
      messages.clearSelection();
      selectionMode = "share";
      updateSelectionBar();
      title.textContent = chat.name;

      renderMessages();
      pinnedBar.render();
      refreshAppearance();
      composer.restoreDraft();
      attachViewportListeners();
      // Invalida atualizações assíncronas iniciadas antes da navegação para
      // não apagar o destaque de "ir para anexo/nota" recém-aplicado.
      messageRenderToken += 1;
      const renderToken = messageRenderToken;
      suppressMessageRenderUntil =
        params.attachmentId || params.messageId ? Date.now() + 2000 : 0;

      if (params.attachmentId) {
        // Anexos são carregados do armazenamento privado; só é possível
        // localizar e destacar o arquivo depois que a lista estiver pronta.
        void (async () => {
          await refreshAttachments({ preserveScroll: true });
          if (renderToken !== messageRenderToken || !chatId) return;
          const found = messages.goToAttachment(params.attachmentId);
          if (!found) showToast("Arquivo não encontrado na janela atual");
        })();
      } else {
        // Carrega anexos locais sem disputar a posição de rolagem definida abaixo.
        refreshAttachments({ preserveScroll: true });
        if (params.messageId) {
          const found = messages.goToMessage(params.messageId);
          if (!found) showToast("Nota não encontrada");
        } else if (sameChat) {
          // Reentrada por overlay (editar/encaminhar): preserva a rolagem atual.
          messages.setScrollTop(previousTop);
          stickToBottom = messages.isNearBottom();
        } else if (reentering) {
          messages.setScrollTop(scrollTop);
          stickToBottom = messages.isNearBottom();
        } else {
          messages.scrollToBottom();
          stickToBottom = true;
        }
      }

      // Sem autofoco: o teclado só abre no toque explícito no composer.
    },

    onExit() {
      composer.saveDraft();
      if (chatId) messages.save(chatId);
      scrollTop = messages.scrollTop();
      stickToBottom = true;
      messages.setSelectionMode(false);
      messages.clearSelection();
      detachViewportListeners();
      detail.classList.remove("is-selecting");
      detail.dataset.bg = "default";
      detail.style.removeProperty("--chat-bg-image");
      detail.style.removeProperty("--chat-bg-color");
      detail.classList.remove("has-custom-bg");
      headerAvatar.style.backgroundImage = "";
      headerAvatar.classList.remove("has-image");
      headerAvatar.textContent = "";
      actions.chatAttachments.revokeUrls?.();
      pinnedAttachmentIds = new Set();
      chatId = null;
      chatName = "";
      detail.classList.add("hidden");
      content.style.display = "";
    },

    // Usado pelos overlays de compartilhamento/fixadas.
    hideKeyboard() {
      composer.blur();
    },
    refreshPinnedBar() {
      if (!chatId) return;
      const token = messageRenderToken;
      void refreshPinnedAttachmentIds().then(() => {
        if (token !== messageRenderToken) return;
        if (Date.now() >= suppressMessageRenderUntil) {
          renderMessages({ preserveScroll: true });
        }
        pinnedBar.render();
      });
    },
    refreshFromSync() {
      if (!chatId) return;
      renderMessages({ preserveScroll: true });
      pinnedBar.render();
      refreshAppearance();
      if (nav.current().overlay === "pinnedNotes") {
        nav.dispatch("refresh", { chatId });
      }
    },
    refreshAttachments,
    refreshAppearance,
    setSelectionMode,
    clearSelection,
    selectedIds() {
      return messages.selectedIds();
    },
    shareConversation,
  };
}
