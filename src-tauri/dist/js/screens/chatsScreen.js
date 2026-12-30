import { $, escapeHtml, formatTime } from "../core/dom.js";
import { attachLongPress } from "../ui/longPress.js";

export function chatsScreen({ storage, actions, nav }) {
  const content = $("#app-content");
  const searchInput = $("#search-input");

  let searchQuery = "";
  let scrollTop = 0;
  const appearances = new Map();

  function initial(name) {
    const text = String(name || "?").trim();
    return text ? text.slice(0, 1).toUpperCase() : "?";
  }

  async function avatarMarkup(chat) {
    const id = appearances.get(chat.id)?.avatarAttachmentId;
    const fallback = `<span class="chat-avatar-fallback" aria-hidden="true">${escapeHtml(initial(chat.name))}</span>`;
    if (!id) return fallback;
    try {
      const url = await actions.chatAppearance?.imageUrl?.(chat.id, id);
      if (!url) return fallback;
      return `<img class="chat-avatar-image" src="${escapeHtml(url)}" alt="">`;
    } catch (error) {
      console.warn("[nomande] Falha ao carregar foto de perfil na lista:", error);
      return fallback;
    }
  }

  async function render() {
    const chats = storage.getChats();
    const query = searchQuery.trim().toLowerCase();

    let filtered = chats;
    if (query) {
      filtered = chats.filter(chat => chat.name.toLowerCase().includes(query));
    }

    const sorted = [...filtered].sort(
      (a, b) => new Date(b.updated_at) - new Date(a.updated_at)
    );

    if (sorted.length === 0) {
      const message = query ? "Nenhuma conversa encontrada" : "Nenhuma conversa ainda";
      const sub = query ? "" : "Toque em + para começar";
      content.innerHTML = `
        <div class="empty-state">
          <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
          </svg>
          <p>${message}</p>
          ${sub ? `<p class="label">${sub}</p>` : ""}
        </div>`;
      return;
    }

    const avatars = await Promise.all(sorted.map(chat => avatarMarkup(chat)));
    content.innerHTML = sorted.map((chat, index) => `
      <div class="chat-list-item" data-id="${escapeHtml(chat.id)}">
        <div class="chat-main" data-id="${escapeHtml(chat.id)}">
          <div class="chat-avatar">${avatars[index]}</div>
          <div class="chat-info">
            <div class="chat-name">${escapeHtml(chat.name)}</div>
          </div>
          <span class="chat-time">${formatTime(chat.updated_at)}</span>
        </div>
        <div class="chat-actions">
          <button class="chat-edit-btn" data-id="${escapeHtml(chat.id)}" title="Editar">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
            </svg>
          </button>
          <button class="chat-delete-btn" data-id="${escapeHtml(chat.id)}" title="Excluir">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="3 6 5 6 21 6"></polyline>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
            </svg>
          </button>
        </div>
      </div>
    `).join("");

    content.querySelectorAll(".chat-main").forEach(item => {
      item.addEventListener("click", () => {
        nav.dispatch("openChat", { chatId: item.dataset.id });
      });
    });

    content.querySelectorAll(".chat-edit-btn").forEach(button => {
      button.addEventListener("click", event => {
        event.stopPropagation();
        nav.dispatch("editChat", { chatId: button.dataset.id });
      });
    });

    content.querySelectorAll(".chat-delete-btn").forEach(button => {
      button.addEventListener("click", event => {
        event.stopPropagation();
        nav.dispatch("deleteChat", { chatId: button.dataset.id });
      });
    });

    content.querySelectorAll(".chat-list-item").forEach(item => {
      attachLongPress(item, () => {
        nav.dispatch("openChatMenu", { chatId: item.dataset.id });
      });
    });
  }

  function handleSearch(event) {
    searchQuery = event.target.value;
    render();
  }

  async function loadAppearance() {
    const chats = storage.getChats();
    await Promise.all(chats.map(async chat => {
      try {
        const appearance = await actions.chatAppearance?.get?.(chat.id);
        appearances.set(chat.id, appearance || null);
      } catch (error) {
        console.warn("[nomande] Falha ao carregar aparência da conversa:", error);
        appearances.set(chat.id, null);
      }
    }));
  }

  return {
    onEnter(params = {}) {
      if (typeof params.search === "string") searchQuery = params.search;
      searchInput.value = searchQuery;
      searchInput.addEventListener("input", handleSearch);
      Promise.resolve()
        .then(() => loadAppearance())
        .then(() => render())
        .then(() => { content.scrollTop = scrollTop; })
        .catch(() => { render(); content.scrollTop = scrollTop; });
    },

    onExit() {
      scrollTop = content.scrollTop;
      searchInput.removeEventListener("input", handleSearch);
    },

    async refreshAppearance(chatId) {
      if (!chatId) return;
      const previousId = appearances.get(chatId)?.avatarAttachmentId;
      try {
        const appearance = await actions.chatAppearance?.get?.(chatId);
        appearances.set(chatId, appearance || null);
        if (previousId && previousId !== appearance?.avatarAttachmentId) {
          actions.chatAppearance?.revokeUrl?.(chatId, previousId);
        }
      } catch (error) {
        console.warn("[nomande] Falha ao atualizar aparência da conversa:", error);
      }
      // Se a lista estiver visível, atualiza para refletir avatar novo.
      if (nav.current().screen === "chats") await render();
    },

    clearAppearanceUrls() {
      appearances.clear();
    },
  };
}
