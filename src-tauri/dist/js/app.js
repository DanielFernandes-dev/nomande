let currentView = "chats";
let currentChatId = null;
let searchQuery = "";
let modalCallback = null;

function $(sel) { return document.querySelector(sel); }
function $$(sel) { return document.querySelectorAll(sel); }

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

function formatTime(dateStr) {
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

const Store = {
  _data: null,
  
  _getDefault() {
    return { chats: [], messages: {}, tags: {} };
  },
  
  _migrate() {
    const oldChats = localStorage.getItem("nomande.chats");
    if (!oldChats) return;
    
    try {
      const data = this._getDefault();
      data.chats = JSON.parse(oldChats);
      
      data.chats.forEach(chat => {
        const msgs = localStorage.getItem(`nomande.messages.${chat.id}`);
        if (msgs) data.messages[chat.id] = JSON.parse(msgs);
        
        const tags = localStorage.getItem(`nomande.tags.${chat.id}`);
        if (tags) data.tags[chat.id] = JSON.parse(tags);
      });
      
      localStorage.setItem("nomande.data", JSON.stringify(data));
      
      Object.keys(localStorage).forEach(key => {
        if (key.startsWith("nomande.") && key !== "nomande.data") {
          localStorage.removeItem(key);
        }
      });
    } catch (e) {
      console.error("Migration failed:", e);
    }
  },
  
  _load() {
    if (!this._data) {
      this._migrate();
      try {
        const raw = localStorage.getItem("nomande.data");
        this._data = raw ? JSON.parse(raw) : this._getDefault();
      } catch {
        this._data = this._getDefault();
      }
    }
    return this._data;
  },
  
  _save() {
    localStorage.setItem("nomande.data", JSON.stringify(this._data));
  },
  
  getChats() {
    return this._load().chats;
  },
  
  saveChats(chats) {
    this._load().chats = chats;
    this._save();
  },
  
  getMessages(chatId) {
    return this._load().messages[chatId] || [];
  },
  
  saveMessages(chatId, messages) {
    this._load().messages[chatId] = messages;
    this._save();
  },
  
  getTags(chatId) {
    return this._load().tags[chatId] || [];
  },
  
  saveTags(chatId, tags) {
    this._load().tags[chatId] = tags;
    this._save();
  },
  
  getTotalMessages() {
    const data = this._load();
    return Object.values(data.messages).reduce((sum, msgs) => sum + msgs.length, 0);
  },
  
  export() {
    return JSON.stringify(this._load(), null, 2);
  },
  
  import(json) {
    try {
      this._data = JSON.parse(json);
      this._save();
      return true;
    } catch {
      return false;
    }
  }
};

function showToast(msg) {
  const toast = $("#toast");
  toast.textContent = msg;
  toast.classList.remove("hidden");
  setTimeout(() => toast.classList.add("hidden"), 2500);
}

function showView(view) {
  currentView = view;
  const content = $("#app-content");
  const detail = $("#chat-detail");
  const fab = $("#new-chat-fab");
  const searchInput = $("#search-input");
  const menuBtn = $("#menu-btn");
  const headerBack = $("#header-back");
  const searchContainer = $("#search-container");

  detail.classList.add("hidden");
  content.style.display = "";
  fab.classList.remove("hidden");

  if (view === "profile") {
    fab.classList.add("hidden");
    menuBtn.classList.add("hidden");
    headerBack.classList.remove("hidden");
    searchContainer.classList.add("hidden");
    loadProfile();
  } else {
    menuBtn.classList.remove("hidden");
    headerBack.classList.add("hidden");
    searchContainer.classList.remove("hidden");
    loadChats();
  }
}

function showChatDetail(chatId, chatName) {
  currentChatId = chatId;
  $("#app-content").style.display = "none";
  $("#new-chat-fab").classList.add("hidden");
  $("#chat-detail").classList.remove("hidden");
  $("#chat-detail-title").textContent = chatName;
  loadMessages(chatId);
  loadTags(chatId);
  $("#message-input").focus();
}

function showChatList() {
  currentChatId = null;
  $("#chat-detail").classList.add("hidden");
  $("#app-content").style.display = "";
  $("#new-chat-fab").classList.remove("hidden");
  showView("chats");
}

function loadChats(query = "") {
  const chats = Store.getChats();
  const container = $("#app-content");
  const q = query.trim().toLowerCase();

  let filtered = chats;
  if (q) {
    filtered = chats.filter(c => c.name.toLowerCase().includes(q));
  }

  const sorted = filtered.sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));

  if (sorted.length === 0) {
    const msg = q ? "Nenhuma conversa encontrada" : "Nenhuma conversa ainda";
    const sub = q ? "" : "Toque em + para começar";
    container.innerHTML = `
      <div class="empty-state">
        <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
        </svg>
        <p>${msg}</p>
        ${sub ? `<p class="label">${sub}</p>` : ""}
      </div>`;
    return;
  }

  container.innerHTML = sorted.map(c => `
    <div class="chat-list-item" data-id="${escapeHtml(c.id)}">
      <div class="chat-main" data-id="${escapeHtml(c.id)}">
        <div class="chat-avatar">
          <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
          </svg>
        </div>
        <div class="chat-info">
          <div class="chat-name">${escapeHtml(c.name)}</div>
        </div>
        <span class="chat-time">${formatTime(c.updated_at)}</span>
      </div>
      <div class="chat-actions">
        <button class="chat-edit-btn" data-id="${escapeHtml(c.id)}" title="Editar">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
          </svg>
        </button>
        <button class="chat-delete-btn" data-id="${escapeHtml(c.id)}" title="Excluir">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="3 6 5 6 21 6"></polyline>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
          </svg>
        </button>
      </div>
    </div>
  `).join("");

  container.querySelectorAll(".chat-main").forEach(item => {
    item.addEventListener("click", () => {
      const id = item.dataset.id;
      const chat = Store.getChats().find(c => c.id === id);
      if (chat) {
        showChatDetail(chat.id, chat.name);
      }
    });
  });

  container.querySelectorAll(".chat-edit-btn").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      editChatPrompt(btn.dataset.id);
    });
  });

  container.querySelectorAll(".chat-delete-btn").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      deleteChatPrompt(btn.dataset.id);
    });
  });

  container.querySelectorAll(".chat-list-item").forEach(item => {
    attachLongPress(item, () => {
      const chatId = item.dataset.id;
      const chat = Store.getChats().find(c => c.id === chatId);
      if (!chat) return;
      openActionSheet(chat.name, [
        {
          label: "Editar conversa",
          onClick: () => editChatPrompt(chatId),
        },
        {
          label: "Excluir conversa",
          danger: true,
          onClick: () => deleteChatPrompt(chatId),
        },
      ], { showCancel: false });
    });
  });
}

function loadMessages(chatId) {
  const messages = Store.getMessages(chatId);
  const container = $("#chat-messages");

  if (messages.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M12 20h9"></path>
          <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
        </svg>
        <p>Nenhuma nota ainda</p>
        <p class="label">Escreva sua primeira nota abaixo</p>
      </div>`;
    return;
  }

  container.innerHTML = messages.map(m => `
    <div class="message-bubble ${m.is_own ? "own" : "other"}" data-msg-id="${m.id}">
      <div class="message-text">${escapeHtml(m.content)}</div>
      <div class="message-meta">
        <span class="message-time">${formatTime(m.created_at)}</span>
        <div class="message-actions">
          <button class="msg-edit-btn" data-msg-id="${m.id}">Editar</button>
          <button class="msg-delete-btn" data-msg-id="${m.id}">Excluir</button>
        </div>
      </div>
    </div>
  `).join("");

  container.querySelectorAll(".msg-edit-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      editMessagePrompt(chatId, btn.dataset.msgId);
    });
  });

  container.querySelectorAll(".msg-delete-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      deleteMessagePrompt(chatId, btn.dataset.msgId);
    });
  });

  container.querySelectorAll(".message-bubble").forEach(bubble => {
    attachLongPress(bubble, () => {
      const msgId = bubble.dataset.msgId;
      const message = Store.getMessages(chatId).find(m => m.id === msgId);
      if (!message) return;
      const preview = message.content.length > 80
        ? message.content.slice(0, 80) + "…"
        : message.content;
      openActionSheet(preview, [
        {
          label: "Editar nota",
          onClick: () => editMessagePrompt(chatId, msgId),
        },
        {
          label: "Excluir nota",
          danger: true,
          onClick: () => deleteMessagePrompt(chatId, msgId),
        },
      ], { showCancel: false });
    });
  });

  container.scrollTop = container.scrollHeight;
}

function loadTags(chatId) {
  const tags = Store.getTags(chatId);
  const container = $("#chat-tags");

  container.innerHTML = tags.map(t => `
    <span class="tag-chip" data-tag-id="${escapeHtml(t.id)}">
      ${escapeHtml(t.name)}
      <button data-tag-id="${escapeHtml(t.id)}">&times;</button>
    </span>
  `).join("");

  const addBtn = document.createElement("button");
  addBtn.textContent = "+";
  addBtn.className = "tag-chip";
  addBtn.title = "Criar tag";
  addBtn.addEventListener("click", createTag);
  container.appendChild(addBtn);

  container.querySelectorAll(".tag-chip button").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const tagId = btn.dataset.tagId;
      deleteTag(chatId, tagId);
    });
  });
}

function sendMessage() {
  const input = $("#message-input");
  const text = input.value.trim();
  if (!text || !currentChatId) return;

  input.value = "";
  const messages = Store.getMessages(currentChatId);
  messages.push({
    id: uid(),
    content: text,
    is_own: true,
    created_at: new Date().toISOString(),
  });
  Store.saveMessages(currentChatId, messages);

  const chats = Store.getChats();
  const chat = chats.find(c => c.id === currentChatId);
  if (chat) {
    chat.updated_at = new Date().toISOString();
    Store.saveChats(chats);
  }

  loadMessages(currentChatId);
}

function createChat(name) {
  if (!name || !name.trim()) return null;

  const chats = Store.getChats();
  const now = new Date().toISOString();
  const chat = {
    id: uid(),
    name: name.trim(),
    created_at: now,
    updated_at: now,
  };
  chats.push(chat);
  Store.saveChats(chats);
  showToast("Conversa criada");
  return chat.id;
}

function updateChat(chatId, name) {
  if (!name || !name.trim()) return;

  const chats = Store.getChats();
  const chat = chats.find(c => c.id === chatId);
  if (chat) {
    chat.name = name.trim();
    chat.updated_at = new Date().toISOString();
    Store.saveChats(chats);
    showToast("Conversa atualizada");
  }
}

function deleteChat(chatId) {
  const chats = Store.getChats().filter(c => c.id !== chatId);
  Store.saveChats(chats);
  Store._load().messages[chatId] = [];
  Store._load().tags[chatId] = [];
  Store._save();
  showToast("Conversa excluida");
}

function openChat(chatId) {
  const chats = Store.getChats();
  const chat = chats.find(c => c.id === chatId);
  if (chat) {
    showChatDetail(chat.id, chat.name);
  }
}

function deleteMessage(chatId, messageId) {
  const messages = Store.getMessages(chatId).filter(m => m.id !== messageId);
  Store.saveMessages(chatId, messages);
  loadMessages(chatId);
  showToast("Nota excluida");
}

function editMessage(chatId, messageId, newContent) {
  if (!newContent || !newContent.trim()) return;

  const messages = Store.getMessages(chatId);
  const message = messages.find(m => m.id === messageId);
  if (message) {
    message.content = newContent.trim();
    Store.saveMessages(chatId, messages);
    loadMessages(chatId);
    showToast("Nota atualizada");
  }
}

function editChatPrompt(chatId) {
  const chat = Store.getChats().find(c => c.id === chatId);
  if (!chat) return;

  openModal("Editar Conversa", "Nome da conversa...", (name) => {
    updateChat(chatId, name);
    loadChats(searchQuery);
  }, { value: chat.name, confirmLabel: "Salvar" });
}

function deleteChatPrompt(chatId) {
  const chat = Store.getChats().find(c => c.id === chatId);
  if (!chat) return;

  confirmAction(`Excluir a conversa "${chat.name}"?`, "Excluir conversa", () => {
    deleteChat(chatId);
    if (currentChatId === chatId) {
      showChatList();
    } else {
      loadChats(searchQuery);
    }
  });
}

function editMessagePrompt(chatId, messageId) {
  const message = Store.getMessages(chatId).find(m => m.id === messageId);
  if (!message) return;

  openModal("Editar Nota", "Conteudo da nota...", (newContent) => {
    editMessage(chatId, messageId, newContent);
  }, { value: message.content, confirmLabel: "Salvar" });
}

function deleteMessagePrompt(chatId, messageId) {
  confirmAction("Excluir esta nota?", "Excluir nota", () => {
    deleteMessage(chatId, messageId);
  });
}

function createTag() {
  const name = prompt("Nome da tag:");
  if (!name || !name.trim() || !currentChatId) return;

  const tags = Store.getTags(currentChatId);
  tags.push({
    id: uid(),
    name: name.trim(),
    created_at: new Date().toISOString(),
  });
  Store.saveTags(currentChatId, tags);
  loadTags(currentChatId);
  showToast("Tag criada");
}

function deleteTag(chatId, tagId) {
  const tags = Store.getTags(chatId).filter(t => t.id !== tagId);
  Store.saveTags(chatId, tags);
  loadTags(currentChatId);
  showToast("Tag removida");
}

function generateSummary() {
  if (!currentChatId) return;
  showToast("Gerando resumo...");

  const chat = Store.getChats().find(c => c.id === currentChatId);
  const messages = Store.getMessages(currentChatId);
  const name = chat ? chat.name : "Conversa";

  let summary;
  if (messages.length === 0) {
    summary = `Nenhuma nota no chat "${name}" ainda.`;
  } else {
    const preview = messages.map(m => m.content).join(" ");
    summary = `O chat "${name}" tem ${messages.length} ${messages.length === 1 ? "nota" : "notas"}. Prévia: ${preview.length > 200 ? preview.slice(0, 200) + "..." : preview}`;
  }

  showToast(summary);
}

function loadProfile() {
  const chats = Store.getChats();
  const totalMessages = Store.getTotalMessages();
  const container = $("#app-content");

  container.innerHTML = `
    <div class="profile-content">
      <div class="profile-card">
        <h2>Perfil</h2>
        <div class="profile-stats">
          <div class="stat">
            <span class="stat-value">${chats.length}</span>
            <span class="stat-label">Conversas</span>
          </div>
          <div class="stat">
            <span class="stat-value">${totalMessages}</span>
            <span class="stat-label">Notas</span>
          </div>
        </div>
        <div class="profile-actions">
          <button id="export-btn" class="btn-secondary">Exportar dados</button>
          <button id="import-btn" class="btn-secondary">Importar dados</button>
        </div>
      </div>
    </div>
  `;

  $("#export-btn").addEventListener("click", () => {
    const data = Store.export();
    const blob = new Blob([data], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "nomande-backup.json";
    a.click();
    URL.revokeObjectURL(url);
    showToast("Dados exportados");
  });

  $("#import-btn").addEventListener("click", () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json";
    input.onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        if (Store.import(ev.target.result)) {
          showToast("Dados importados com sucesso");
          showView("chats");
        } else {
          showToast("Erro ao importar dados");
        }
      };
      reader.readAsText(file);
    };
    input.click();
  });
}

const LONG_PRESS_MS = 500;
const LONG_PRESS_MOVE_TOLERANCE = 10;

function attachLongPress(el, onLongPress) {
  let timer = null;
  let startX = 0;
  let startY = 0;
  let suppressClick = false;
  let suppressTimer = null;

  const cancel = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    el.classList.remove("pressing");
  };

  el.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.target.closest("button, input, textarea, a")) return;

    cancel();
    startX = e.clientX;
    startY = e.clientY;
    el.classList.add("pressing");

    timer = setTimeout(() => {
      timer = null;
      el.classList.remove("pressing");
      suppressClick = true;
      if (suppressTimer) clearTimeout(suppressTimer);
      suppressTimer = setTimeout(() => { suppressClick = false; }, 800);
      onLongPress();
    }, LONG_PRESS_MS);
  });

  el.addEventListener("pointermove", (e) => {
    if (!timer) return;
    if (Math.abs(e.clientX - startX) > LONG_PRESS_MOVE_TOLERANCE ||
        Math.abs(e.clientY - startY) > LONG_PRESS_MOVE_TOLERANCE) {
      cancel();
    }
  });

  ["pointerup", "pointercancel", "pointerleave"].forEach(type => {
    el.addEventListener(type, cancel);
  });

  el.addEventListener("click", (e) => {
    if (suppressClick) {
      e.preventDefault();
      e.stopPropagation();
      suppressClick = false;
    }
  }, true);

  el.addEventListener("contextmenu", (e) => e.preventDefault());
}

function openActionSheet(title, actions, { showCancel = true } = {}) {
  const overlay = $("#action-sheet-overlay");
  const sheet = $("#action-sheet");
  const openedAt = Date.now();

  sheet.innerHTML = `
    <div class="action-sheet-title">${escapeHtml(title)}</div>
    ${actions.map((action, index) => `
      <button class="action-sheet-btn${action.danger ? " danger" : ""}" data-action-index="${index}">
        ${escapeHtml(action.label)}
      </button>
    `).join("")}
    ${showCancel ? `<button class="action-sheet-btn cancel" data-action-cancel>Cancelar</button>` : ""}
  `;

  overlay.classList.remove("hidden");

  const close = () => {
    overlay.classList.add("hidden");
    sheet.innerHTML = "";
  };

  sheet.querySelectorAll("[data-action-index]").forEach(btn => {
    btn.addEventListener("click", () => {
      const action = actions[Number(btn.dataset.actionIndex)];
      close();
      if (action && action.onClick) action.onClick();
    });
  });

  const cancelBtn = sheet.querySelector("[data-action-cancel]");
  if (cancelBtn) cancelBtn.addEventListener("click", close);

  overlay.onclick = (e) => {
    if (e.target === overlay && Date.now() - openedAt > 250) {
      close();
    }
  };
}

function confirmAction(title, confirmLabel, onConfirm) {
  openActionSheet(title, [
    { label: confirmLabel, danger: true, onClick: onConfirm },
  ]);
}

function openModal(title, placeholder, callback, options = {}) {
  const overlay = $("#modal-overlay");
  const titleEl = $("#modal-title");
  const input = $("#modal-input");
  const confirmBtn = $("#modal-confirm");
  const cancelBtn = $("#modal-cancel");
  const { value = "", confirmLabel = "Salvar" } = options;

  titleEl.textContent = title;
  input.value = value;
  input.placeholder = placeholder || "";
  confirmBtn.textContent = confirmLabel;
  overlay.classList.remove("hidden");
  input.focus();

  modalCallback = callback;

  const close = () => {
    overlay.classList.add("hidden");
    modalCallback = null;
  };

  const confirm = () => {
    const value = input.value.trim();
    if (value && modalCallback) {
      modalCallback(value);
    }
    close();
  };

  cancelBtn.onclick = close;
  confirmBtn.onclick = confirm;
  
  input.onkeydown = (e) => {
    if (e.key === "Enter") confirm();
    if (e.key === "Escape") close();
  };
}

document.addEventListener("DOMContentLoaded", () => {
  showView("chats");

  $("#menu-btn").addEventListener("click", () => {
    $("#sidebar-overlay").classList.remove("hidden");
  });

  $("#sidebar-close").addEventListener("click", () => {
    $("#sidebar-overlay").classList.add("hidden");
  });

  $("#header-back").addEventListener("click", () => {
    showView("chats");
  });

  $("#sidebar-profile").addEventListener("click", () => {
    $("#sidebar-overlay").classList.add("hidden");
    showView("profile");
  });

  $("#sidebar-overlay").addEventListener("click", (e) => {
    if (e.target === $("#sidebar-overlay")) {
      $("#sidebar-overlay").classList.add("hidden");
    }
  });

  $("#new-chat-fab").addEventListener("click", () => {
    openModal("Nova Conversa", "Nome da conversa...", (name) => {
      const chatId = createChat(name);
      if (chatId) {
        openChat(chatId);
      }
    }, { confirmLabel: "Criar" });
  });

  $("#chat-back").addEventListener("click", showChatList);

  $("#send-btn").addEventListener("click", sendMessage);

  $("#message-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") sendMessage();
  });

  $("#chat-summary-btn").addEventListener("click", generateSummary);

  $("#search-input").addEventListener("input", (e) => {
    searchQuery = e.target.value;
    if (currentView !== "chats") {
      currentView = "chats";
    }
    loadChats(searchQuery);
  });
});
