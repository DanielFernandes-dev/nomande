import { $, escapeHtml } from "../core/dom.js";

// Folha de destinos do encaminhamento: busca por nome, seleção múltipla e
// confirmação explícita. Não conhece persistência; devolve os ids escolhidos.

export function createForwardSheet() {
  const overlay = $("#forward-overlay");
  const sheet = overlay.querySelector(".forward-sheet");
  const title = $("#forward-title");
  const search = $("#forward-search");
  const list = $("#forward-list");
  const confirmBtn = $("#forward-confirm");
  const cancelBtn = $("#forward-cancel");

  let chats = [];
  let selected = new Set();
  let noteCount = 0;
  let onConfirm = null;
  let onCancel = null;
  let previousFocus = null;

  function label() {
    const notes = noteCount === 1 ? "1 nota" : `${noteCount} notas`;
    const total = selected.size;
    if (total === 0) return `Encaminhar ${notes}`;
    return `Encaminhar ${notes} para ${total} ${total === 1 ? "conversa" : "conversas"}`;
  }

  function render() {
    const query = search.value.trim().toLowerCase();
    const filtered = chats
      .filter(chat => !query || chat.name.toLowerCase().includes(query))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

    if (chats.length === 0) {
      list.innerHTML = `<div class="forward-empty">Nenhuma outra conversa disponível.<br>Crie uma conversa para encaminhar.</div>`;
    } else if (filtered.length === 0) {
      list.innerHTML = `<div class="forward-empty">Nenhuma conversa encontrada.</div>`;
    } else {
      list.innerHTML = filtered
        .map(
          chat => `
          <button class="forward-item${selected.has(chat.id) ? " selected" : ""}" type="button"
            data-chat-id="${escapeHtml(chat.id)}" aria-pressed="${selected.has(chat.id)}">
            <span class="forward-item-name">${escapeHtml(chat.name)}</span>
            <span class="forward-item-check" aria-hidden="true">✓</span>
          </button>`
        )
        .join("");
    }

    list.querySelectorAll("[data-chat-id]").forEach(button => {
      button.addEventListener("click", () => {
        const id = button.dataset.chatId;
        if (selected.has(id)) selected.delete(id);
        else selected.add(id);
        render();
      });
    });

    confirmBtn.textContent = label();
    confirmBtn.disabled = selected.size === 0;
  }

  function close({ silent = true } = {}) {
    const cancel = onCancel;
    onConfirm = null;
    onCancel = null;
    overlay.classList.add("hidden");
    search.value = "";
    list.innerHTML = "";
    if (silent && previousFocus && document.body.contains(previousFocus)) {
      previousFocus.focus?.();
    }
    previousFocus = null;
    if (!silent && cancel) cancel();
  }

  search.addEventListener("input", render);
  cancelBtn.addEventListener("click", () => close({ silent: false }));
  confirmBtn.addEventListener("click", () => {
    const targets = [...selected];
    if (targets.length === 0) return;
    const callback = onConfirm;
    close({ silent: true });
    callback?.(targets);
  });

  overlay.addEventListener("pointerdown", event => {
    if (event.target === overlay) close({ silent: false });
  });

  overlay.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      event.preventDefault();
      close({ silent: false });
    }
  });

  return {
    open({
      title: heading = "Encaminhar notas",
      chats: available = [],
      count = 0,
      onConfirm: confirm,
      onCancel: cancel,
    }) {
      chats = available;
      selected = new Set();
      noteCount = count;
      onConfirm = confirm || null;
      onCancel = cancel || null;
      previousFocus = document.activeElement;
      title.textContent = heading;
      search.value = "";
      render();
      overlay.classList.remove("hidden");
      const first = list.querySelector("button") || cancelBtn;
      first?.focus();
    },

    close() {
      close({ silent: true });
    },
  };
}
