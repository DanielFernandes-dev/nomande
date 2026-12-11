import { createMarkdownEditor } from "../../ui/markdownEditor.js";

export function createComposer({
  storage,
  actions,
  textarea,
  container,
  sendBtn,
  getChatId,
  onSent,
}) {
  const editor = createMarkdownEditor({ container, textarea });
  const draftsSaveDelay = 250;
  let draftTimer = null;

  function autoResize() {
    const maxHeight = Math.max(56, Math.round(window.innerHeight * 0.32));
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

  function sendMessage() {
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

  sendBtn.addEventListener("click", sendMessage);

  return {
    restoreDraft,
    saveDraft,
    focus() {
      textarea.focus();
    },
  };
}
