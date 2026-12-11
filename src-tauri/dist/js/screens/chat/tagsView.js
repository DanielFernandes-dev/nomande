function escapeAttr(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeText(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function createTagsView({ container, storage, actions, getChatId }) {
  function render() {
    const chatId = getChatId();
    if (!chatId) return;

    const tags = storage.getTags(chatId);

    container.innerHTML = tags
      .map(
        tag => `
        <span class="tag-chip" data-tag-id="${escapeAttr(tag.id)}">
          ${escapeText(tag.name)}
          <button type="button" data-tag-id="${escapeAttr(tag.id)}" aria-label="Remover tag ${escapeAttr(tag.name)}">&times;</button>
        </span>
      `
      )
      .join("");

    const addBtn = document.createElement("button");
    addBtn.textContent = "+";
    addBtn.className = "tag-chip";
    addBtn.type = "button";
    addBtn.title = "Criar tag";
    addBtn.setAttribute("aria-label", "Criar tag");
    addBtn.addEventListener("click", () => {
      const activeChatId = getChatId();
      if (!activeChatId) return;
      const name = prompt("Nome da tag:");
      if (!name || !name.trim()) return;
      if (actions.tags.create(activeChatId, name)) render();
    });
    container.appendChild(addBtn);

    container.querySelectorAll(".tag-chip button[data-tag-id]").forEach(button => {
      button.addEventListener("click", event => {
        event.stopPropagation();
        if (actions.tags.delete(getChatId(), button.dataset.tagId)) {
          render();
        }
      });
    });
  }

  return { render };
}
