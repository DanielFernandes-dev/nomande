import { createMarkdownEditor } from "../../ui/markdownEditor.js";

export function createComposer({
  storage,
  actions,
  textarea,
  container,
  sendBtn,
  attachBtn = null,
  getChatId,
  onSent,
  onAttach,
}) {
  const editor = createMarkdownEditor({ container, textarea });
  const draftsSaveDelay = 250;
  let draftTimer = null;
  let focusOnSend = false;

  function autoResize() {
    const height = window.visualViewport?.height || window.innerHeight;
    const maxHeight = Math.max(56, Math.round(height * 0.32));
    textarea.style.height = "auto";
    const next = Math.min(textarea.scrollHeight, maxHeight);
    textarea.style.height = `${next}px`;
    textarea.style.overflowY = textarea.scrollHeight > maxHeight ? "auto" : "hidden";
  }

  function persistDraft() {
    const chatId = getChatId();
    if (!chatId) return;
    storage.saveDraft(chatId, textarea.value);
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
    const chatId = getChatId();
    textarea.value = chatId ? storage.getDraft(chatId) : "";
    editor.reset();
    autoResize();
  }

  function sendMessage(keepFocus = document.activeElement === textarea) {
    const chatId = getChatId();
    if (!chatId) return false;
    const text = textarea.value.trim();
    if (!text) return false;
    if (!actions.messages.send(chatId, text)) return false;

    textarea.value = "";
    storage.saveDraft(chatId, "");
    editor.reset();
    autoResize();
    onSent?.();
    // Tocar no botão não deve abrir o teclado de quem nunca focou o campo.
    if (keepFocus) textarea.focus({ preventScroll: true });
    return true;
  }

  textarea.addEventListener("input", () => {
    autoResize();
    scheduleDraftSave();
  });

  textarea.addEventListener("keydown", event => {
    if (event.key !== "Enter") return;
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    sendMessage();
  });

  // Captura o foco antes de o navegador deslocá-lo para o botão no toque.
  sendBtn.addEventListener("pointerdown", () => {
    focusOnSend = document.activeElement === textarea;
  });
  sendBtn.addEventListener("click", () => sendMessage(focusOnSend));

  // Abrir a folha de anexos fecha o teclado antes do SAF e não mexe no rascunho.
  attachBtn?.addEventListener("click", () => {
    textarea.blur();
    onAttach?.();
  });

  window.addEventListener("resize", autoResize);
  window.visualViewport?.addEventListener("resize", autoResize);

  return {
    restoreDraft,
    saveDraft,
    autoResize,
    focus() {
      textarea.focus();
    },
    blur() {
      textarea.blur();
    },
    isFocused() {
      return document.activeElement === textarea;
    },
  };
}
