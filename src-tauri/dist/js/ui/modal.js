import { $ } from "../core/dom.js";

export function createModal() {
  const overlay = $("#modal-overlay");
  const titleEl = $("#modal-title");
  const input = $("#modal-input");
  const confirmBtn = $("#modal-confirm");
  const cancelBtn = $("#modal-cancel");

  let onConfirm = null;
  let onCancel = null;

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

  cancelBtn.addEventListener("click", () => close({ silent: false }));
  confirmBtn.addEventListener("click", confirm);

  input.addEventListener("keydown", event => {
    if (event.key === "Enter") confirm();
    if (event.key === "Escape") close({ silent: false });
  });

  overlay.addEventListener("keydown", event => {
    if (overlay.classList.contains("hidden")) return;

    if (event.key === "Escape") {
      event.preventDefault();
      close({ silent: false });
      return;
    }

    if (event.key !== "Tab") return;

    const focusable = [input, cancelBtn, confirmBtn].filter(el => !el.disabled);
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
    open({ title, placeholder, value = "", confirmLabel = "Salvar", onConfirm: callback, onCancel: cancel }) {
      titleEl.textContent = title;
      input.value = value;
      input.placeholder = placeholder || "";
      confirmBtn.textContent = confirmLabel;
      onConfirm = callback || null;
      onCancel = cancel || null;
      overlay.classList.remove("hidden");
      input.focus();
      input.select();
    },

    close() {
      close({ silent: true });
    },
  };
}
