export function statsMarkup(storage) {
  const chats = storage.getChats();
  const totalMessages = storage.getTotalMessages();

  return `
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
  `;
}
