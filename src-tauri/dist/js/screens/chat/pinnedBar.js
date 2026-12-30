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
  let generation = 0;

  function clear() {
    generation += 1;
    container.innerHTML = "";
    container.classList.add("hidden");
  }

  function noteItems(chatId) {
    const byId = new Map(
      storage.getMessages(chatId).map(message => [message.id, message])
    );
    // Pins órfãos continuam na folha para permitir desafixar, mas não entram
    // na barra porque não há nota para abrir.
    return actions.pins
      .list(chatId)
      .map(pin => ({ pin, message: byId.get(pin.message_id) }))
      .filter(item => item.message)
      .map(({ message }) => ({
        kind: "message",
        id: message.id,
        text: preview(message.content) || "Nota sem texto",
        aria: `Ir para nota fixada: ${preview(message.content) || "Nota sem texto"}`,
      }));
  }

  function paint(chatId, items) {
    if (getChatId() !== chatId) return;
    const previousScroll = container.scrollLeft;
    if (items.length === 0) {
      container.innerHTML = "";
      container.classList.add("hidden");
      return;
    }

    const count = items.length;
    container.classList.remove("hidden");
    container.innerHTML = `
      <button class="pinned-bar-count" type="button" aria-label="${count} ${
        count === 1 ? "nota fixada" : "notas fixadas"
      }; abrir lista">
        ${PIN_ICON}
        <span>${count} ${count === 1 ? "fixada" : "fixadas"}</span>
      </button>
      ${items
        .map(item =>
          item.kind === "attachment"
            ? `<button class="pinned-note-chip" type="button" data-attachment-id="${escapeAttr(
                item.id
              )}" aria-label="Ir para anexo fixado: ${escapeAttr(item.text)}">
                <span>${escapeHtml(item.text)}</span>
              </button>`
            : `<button class="pinned-note-chip" type="button" data-msg-id="${escapeAttr(
                item.id
              )}" aria-label="Ir para nota fixada: ${escapeAttr(item.text)}">
                <span>${escapeHtml(item.text)}</span>
              </button>`
        )
        .join("")}
    `;

    container.scrollLeft = previousScroll;

    container
      .querySelector(".pinned-bar-count")
      .addEventListener("click", () => onOpenList?.());

    container.querySelectorAll(".pinned-note-chip").forEach(button => {
      button.addEventListener("click", () => {
        if (button.dataset.msgId) {
          if (!messages.goToMessage(button.dataset.msgId)) {
            showToast("Nota não encontrada");
          }
          return;
        }
        const id = button.dataset.attachmentId;
        if (id && !messages.goToAttachment(id)) {
          showToast("Arquivo não encontrado na janela atual");
        }
      });
    });
  }

  function render() {
    const chatId = getChatId();
    if (!chatId) {
      clear();
      return;
    }
    const token = ++generation;
    const notes = noteItems(chatId);
    paint(chatId, notes);
    if (!actions.attachmentsPins?.list) return;

    void (async () => {
      try {
        const pins = await actions.attachmentsPins.list(chatId);
        if (!Array.isArray(pins) || pins.length === 0) return;
        const records = await actions.chatAttachments.list(chatId);
        const byId = new Map(
          (Array.isArray(records) ? records : []).map(item => [item.id, item])
        );
        const attachmentItems = pins
          .map(pin => byId.get(pin.attachment_id))
          .filter(Boolean)
          .map(record => ({
            kind: "attachment",
            id: record.id,
            text: record.kind === "pdf" ? "PDF" : "Foto",
          }));
        if (token === generation) paint(chatId, [...notes, ...attachmentItems]);
      } catch {
        // A barra de notas permanece visível mesmo se a leitura local falhar.
      }
    })();
  }

  return { render, clear };
}
