import { render } from "../core/markdown/markdownRenderer.js";

const WRAP_ACTIONS = {
  bold: { before: "**", after: "**", placeholder: "texto" },
  italic: { before: "*", after: "*", placeholder: "texto" },
  strike: { before: "~~", after: "~~", placeholder: "texto" },
  code: { before: "`", after: "`", placeholder: "código" },
  link: { before: "[", after: "](https://)", placeholder: "texto" },
};

const LINE_ACTIONS = {
  heading: { prefix: "## ", pattern: /^#{1,6} / },
  list: { prefix: "- ", pattern: /^[-*] / },
  quote: { prefix: "> ", pattern: /^> / },
};

function lineBounds(value, selectionStart, selectionEnd) {
  const start = value.lastIndexOf("\n", Math.max(0, selectionStart - 1)) + 1;
  const nextBreak = value.indexOf("\n", selectionEnd);
  const end = nextBreak === -1 ? value.length : nextBreak;
  return { start, end };
}

// Controlador compartilhado entre o composer e a edição de nota.
// Espera um container com: [data-mode] (abas), [data-toolbar] (barra),
// .note-editor-write (área de escrita) e [data-preview] (prévia).
export function createMarkdownEditor({ container, textarea }) {
  const tabs = Array.from(container.querySelectorAll("[data-mode]"));
  const toolbar = container.querySelector("[data-toolbar]");
  const writePane = container.querySelector(".note-editor-write");
  const previewPane = container.querySelector("[data-preview]");
  let mode = "write";

  function updateValue(value, selectionStart, selectionEnd) {
    textarea.value = value;
    textarea.focus();
    textarea.setSelectionRange(selectionStart, selectionEnd);
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function wrapSelection({ before, after, placeholder }) {
    const value = textarea.value;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = value.slice(start, end) || placeholder;
    const next =
      value.slice(0, start) + before + selected + after + value.slice(end);
    const selectionStart = start + before.length;
    updateValue(next, selectionStart, selectionStart + selected.length);
  }

  function prefixLines({ prefix, pattern }) {
    const value = textarea.value;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const bounds = lineBounds(value, start, end);
    const block = value.slice(bounds.start, bounds.end);
    const lines = block.split("\n");

    const shouldRemove = lines.every(line => pattern.test(line));
    const nextLines = lines.map(line => {
      if (shouldRemove) return line.replace(pattern, "");
      return `${prefix}${line}`;
    });
    const nextBlock = nextLines.join("\n");
    const next = value.slice(0, bounds.start) + nextBlock + value.slice(bounds.end);
    const delta = nextBlock.length - block.length;
    updateValue(next, Math.max(bounds.start, start + delta), Math.max(bounds.start, end + delta));
  }

  function applyAction(action) {
    if (mode === "preview") setMode("write");
    if (WRAP_ACTIONS[action]) {
      wrapSelection(WRAP_ACTIONS[action]);
      return;
    }
    if (LINE_ACTIONS[action]) {
      prefixLines(LINE_ACTIONS[action]);
    }
  }

  function refreshPreview() {
    if (!previewPane) return;
    const html = render(textarea.value);
    previewPane.innerHTML = html;
    previewPane.classList.toggle("is-empty", !html);
  }

  function setMode(nextMode) {
    mode = nextMode === "preview" ? "preview" : "write";
    const previewing = mode === "preview";

    if (writePane) writePane.classList.toggle("hidden", previewing);
    if (previewPane) previewPane.classList.toggle("hidden", !previewing);
    tabs.forEach(tab => {
      const selected = tab.dataset.mode === mode;
      tab.classList.toggle("is-active", selected);
      tab.setAttribute("aria-selected", String(selected));
    });

    if (previewing) refreshPreview();
  }

  tabs.forEach(tab => {
    tab.addEventListener("click", () => setMode(tab.dataset.mode));
  });

  toolbar?.addEventListener("click", event => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    event.preventDefault();
    applyAction(button.dataset.action);
  });

  textarea.addEventListener("input", () => {
    if (mode === "preview") refreshPreview();
  });

  setMode("write");

  return {
    setMode,
    refreshPreview,
    focus() {
      if (mode === "preview") setMode("write");
      textarea.focus();
    },
    reset() {
      setMode("write");
      if (previewPane) {
        previewPane.innerHTML = "";
        previewPane.classList.remove("is-empty");
      }
    },
  };
}
