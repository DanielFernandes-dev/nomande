import { $ } from "../core/dom.js";
import { createMarkdownEditor } from "./markdownEditor.js";

export function createModal() {
  const overlay = $("#modal-overlay");
  const titleEl = $("#modal-title");
  const input = $("#modal-input");
  const confirmBtn = $("#modal-confirm");
  const cancelBtn = $("#modal-cancel");
  const editorRoot = $("#modal-editor");
  const tabsEl = $("#modal-editor-tabs");
  const toolbarEl = $("#modal-editor-toolbar");

  const editor = createMarkdownEditor({ container: editorRoot, textarea: input });

  let onConfirm = null;
  let onCancel = null;
  let markdown = false;

  function setMarkdownMode(enabled) {
    markdown = enabled;
    tabsEl.classList.toggle("hidden", !enabled);
    toolbarEl.classList.toggle("hidden", !enabled);
    input.rows = enabled ? 6 : 1;
    editorRoot.classList.toggle("is-markdown", enabled);
    editor.reset();
  }

  function close({ silent = true } = {}) {
    const cancel = onCancel;
    onConfirm = null;
    onCancel = null;
    overlay.classList.add("hidden");
    if (!silent && cancel) cancel();
  }

  function confirm() {
    const value = input.value.trim();
    const callback = onConfirm;
    if (callback) callback(value);
    close();
  }

  function focusableElements() {
    return [input, ...overlay.querySelectorAll("button")].filter(
      element => !element.disabled && !element.closest(".hidden")
    );
  }

  cancelBtn.addEventListener("click", () => close({ silent: false }));
  confirmBtn.addEventListener("click", confirm);

  input.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      close({ silent: false });
      return;
    }

    if (event.key !== "Enter") return;

    const submit = markdown ? event.ctrlKey || event.metaKey : !event.shiftKey;
    if (submit) {
      event.preventDefault();
      confirm();
    }
  });

  overlay.addEventListener("keydown", event => {
    if (overlay.classList.contains("hidden")) return;

    if (event.key === "Escape") {
      event.preventDefault();
      close({ silent: false });
      return;
    }

    if (event.key !== "Tab") return;

    const focusable = focusableElements();
    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  return {
    open({
      title,
      placeholder,
      value = "",
      confirmLabel = "Salvar",
      multiline = false,
      onConfirm: callback,
      onCancel: cancel,
    }) {
      setMarkdownMode(multiline);
      titleEl.textContent = title;
      input.setAttribute("aria-label", multiline ? "Conteúdo da nota" : title);
      input.value = value;
      input.placeholder = placeholder || "";
      confirmBtn.textContent = confirmLabel;
      onConfirm = callback || null;
      onCancel = cancel || null;
      overlay.classList.remove("hidden");
      input.focus();

      if (multiline) {
        const end = input.value.length;
        input.setSelectionRange(end, end);
      } else {
        input.select();
      }
    },

    close() {
      close({ silent: true });
    },
  };
}
