import { $ } from "../core/dom.js";
import { showToast } from "../core/toast.js";

export function profileScreen({ storage, actions, nav }) {
  const content = $("#app-content");

  function exportData() {
    const data = actions.backup.export();
    const blob = new Blob([data], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "nomande-backup.json";
    link.click();
    URL.revokeObjectURL(url);
    showToast("Dados exportados");
  }

  function importData() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json";
    input.onchange = event => {
      const file = event.target.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = readEvent => {
        if (actions.backup.import(readEvent.target.result)) {
          showToast("Dados importados com sucesso");
          nav.dispatch("imported");
        } else {
          showToast("Erro ao importar dados");
        }
      };
      reader.readAsText(file);
    };
    input.click();
  }

  return {
    onEnter() {
      const chats = storage.getChats();
      const totalMessages = storage.getTotalMessages();

      content.innerHTML = `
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

      $("#export-btn").addEventListener("click", exportData);
      $("#import-btn").addEventListener("click", importData);
    },
  };
}
