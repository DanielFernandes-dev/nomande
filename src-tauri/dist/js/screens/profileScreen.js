import { $, escapeHtml } from "../core/dom.js";
import { createAccountActions } from "./profile/accountActions.js";
import { createBackupPanel } from "./profile/backupPanel.js";
import { statsMarkup } from "./profile/stats.js";
import { createStatusView } from "./profile/status.js";

function avatarMarkup(user) {
  if (user?.avatar_url) {
    return `<img class="profile-avatar" src="${escapeHtml(user.avatar_url)}" alt="">`;
  }
  const initial = (user?.name || user?.email || "N").trim().charAt(0).toUpperCase();
  return `<span class="profile-avatar profile-avatar-initial">${escapeHtml(initial)}</span>`;
}

export function profileScreen({
  storage,
  actions,
  nav,
  ui = null,
  auth = null,
  getSync = () => null,
  onLogout = async () => {},
}) {
  const content = $("#app-content");

  const status = createStatusView({ getSync });
  const backup = createBackupPanel({ actions, nav, getSync });
  const account = createAccountActions({
    ui,
    getSync,
    onLogout,
    renderStatus: status.render,
  });

  return {
    onEnter() {
      const user = auth?.getUser() || null;

      content.innerHTML = `
        <div class="profile-content">
          <div class="profile-card">
            <div class="profile-account">
              ${avatarMarkup(user)}
              <div class="profile-account-text">
                <strong>${escapeHtml(user?.name || "Conta Nômade")}</strong>
                <span>${escapeHtml(user?.email || "")}</span>
              </div>
            </div>

            <div class="profile-sync">
              <span id="sync-state" class="sync-state">…</span>
              <span id="sync-last" class="sync-last"></span>
            </div>

            ${auth && auth.isPersistent && !auth.isPersistent()
              ? `<div class="profile-warning">A sessão não será mantida ao fechar o app.</div>`
              : ""}

            ${statsMarkup(storage)}

            <div class="profile-actions">
              <button id="sync-now-btn" class="btn-primary">Sincronizar agora</button>
              <button id="export-btn" class="btn-secondary">Exportar dados</button>
              <button id="import-btn" class="btn-secondary">Importar dados</button>
              <button id="logout-btn" class="btn-secondary btn-danger">Sair</button>
            </div>
          </div>
        </div>
      `;

      $("#sync-now-btn").addEventListener("click", account.syncNow);
      $("#export-btn").addEventListener("click", backup.exportData);
      $("#import-btn").addEventListener("click", backup.importData);
      $("#logout-btn").addEventListener("click", account.confirmLogout);

      status.render();
      status.start();
    },

    onExit() {
      status.stop();
    },
  };
}
