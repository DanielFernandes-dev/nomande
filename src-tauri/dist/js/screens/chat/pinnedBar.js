import { escapeHtml } from "../../core/dom.js";
import { showToast } from "../../core/toast.js";

function escapeAttr(value) {
  return escapeHtml(value).replace(/"/g, "&quot;");
}

function preview(content) {
  const text = String(content ?? "").replace(/\s+/g, " ").trim();
  return text.length > 48 ? `${text.slice(0, 48)}…` : text;
}

const PIN_ICON = `
  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
    <path d="M12 17v5"></path>
    <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"></path>
  </svg>
`;

export function createPinnedBar({
  container,
  storage,
  actions,
  getChatId,
  messages,
  onOpenList,
}) {
  function clear() {
    container.innerHTML = "";
    container.classList.add("hidden");
  }

  function render() {
    const chatId = getChatId();
    if (!chatId) {
      clear();
      return;
    }

    const byId = new Map(
      storage.getMessages(chatId).map(message => [message.id, message])
    );
    // Pins órfãos continuam na folha para permitir desafixar, mas não entram
    // na barra porque não há nota para abrir.
    const items = actions.pins
      .list(chatId)
      .map(pin => ({ pin, message: byId.get(pin.message_id) }))
      .filter(item => item.message);

    if (items.length === 0) {
      clear();
      return;
    }

    const count = items.length;
    const previousScroll = container.scrollLeft;
    container.classList.remove("hidden");
    container.innerHTML = `
      <button class="pinned-bar-count" type="button" aria-label="${count} ${
        count === 1 ? "nota fixada" : "notas fixadas"
      }; abrir lista">
        ${PIN_ICON}
        <span>${count} ${count === 1 ? "fixada" : "fixadas"}</span>
      </button>
      ${items
        .map(({ message }) => {
          const text = preview(message.content) || "Nota sem texto";
          return `
            <button class="pinned-note-chip" type="button" data-msg-id="${escapeAttr(
              message.id
            )}" aria-label="Ir para nota fixada: ${escapeAttr(text)}">
              <span>${escapeHtml(text)}</span>
            </button>
          `;
        })
        .join("")}
    `;

    container.scrollLeft = previousScroll;

    container
      .querySelector(".pinned-bar-count")
      .addEventListener("click", () => onOpenList?.());

    container.querySelectorAll(".pinned-note-chip").forEach(button => {
      button.addEventListener("click", () => {
        if (!messages.goToMessage(button.dataset.msgId)) {
          showToast("Nota não encontrada");
        }
      });
    });
  }

  return { render, clear };
}
