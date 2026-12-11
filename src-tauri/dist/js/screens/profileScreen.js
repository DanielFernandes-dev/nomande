import { $, escapeHtml } from "../core/dom.js";
import { showToast } from "../core/toast.js";

const STATE_LABEL = {
  local: "Somente neste aparelho",
  idle: "Sincronizado",
  syncing: "Enviando…",
  offline: "Offline",
  error: "Erro ao sincronizar",
};

function formatLastSync(value) {
  if (!value) return "Nunca sincronizado";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Nunca sincronizado";
  return date.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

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
  let unsubscribe = null;

  function renderStatus() {
    const stateEl = $("#sync-state");
    const lastEl = $("#sync-last");
    if (!stateEl || !lastEl) return;

    const sync = getSync();
    const status = sync
      ? sync.getStatus()
      : { state: "local", pending: 0, conflicts: 0, lastSync: null };
    const pending = status.pending ? ` · ${status.pending} pendente(s)` : "";
    const conflicts = status.conflicts ? ` · ${status.conflicts} conflito(s)` : "";

    stateEl.textContent = `${STATE_LABEL[status.state] || status.state}${pending}${conflicts}`;
    stateEl.className = `sync-state sync-${status.state}`;
    lastEl.textContent = `Último sync: ${formatLastSync(status.lastSync)}`;
  }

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
          const sync = getSync();
          const report = actions.backup.lastReport();
          if (sync?.handleImport) sync.handleImport();
          else sync?.enqueueAll();

          const suffix = report?.remapped
            ? " Alguns ids foram ajustados para evitar conflito."
            : "";
          showToast(`Dados importados com sucesso.${suffix}`);
          nav.dispatch("imported");
        } else {
          showToast("Erro ao importar dados");
        }
      };
      reader.readAsText(file);
    };
    input.click();
  }

  async function syncNow() {
    const sync = getSync();
    if (!sync || sync.getStatus().state === "local") {
      showToast("Sincronização não configurada");
      return;
    }

    const button = $("#sync-now-btn");
    if (button) {
      button.disabled = true;
      button.textContent = "Sincronizando…";
    }

    const status = await sync.flush();

    if (button) {
      button.disabled = false;
      button.textContent = "Sincronizar agora";
    }

    renderStatus();
    showToast(
      status.state === "error"
        ? "Erro ao sincronizar"
        : status.pending
          ? "Ainda há alterações pendentes"
          : "Sincronizado"
    );
  }

  async function confirmLogout() {
    const sync = getSync();
    const pending = sync ? sync.getStatus().pending : 0;

    if (pending > 0 && sync) {
      await sync.flush();
    }

    const status = sync ? sync.getStatus() : { pending: 0, conflicts: 0 };
    const remaining = status.pending;
    const conflicts = status.conflicts;

    if (remaining > 0 || conflicts > 0) {
      const reasons = [];
      if (remaining > 0) reasons.push(`${remaining} alteração(ões) não sincronizada(s)`);
      if (conflicts > 0) reasons.push(`${conflicts} conflito(s) sem resolução`);
      const title = `${reasons.join(" e ")}.`;

      if (ui?.actionSheet) {
        ui.actionSheet.open({
          title,
          showCancel: true,
          actions: [
            {
              label: "Sair e guardar alterações",
              onClick: () => onLogout(),
            },
            {
              label: "Sair e descartar alterações",
              danger: true,
              onClick: () => onLogout({ discardPending: true }),
            },
          ],
        });
      } else if (
        window.confirm(`${title} Sair e guardar para a próxima sessão?`)
      ) {
        await onLogout();
      }
      return;
    }

    if (ui?.actionSheet) {
      ui.actionSheet.open({
        title: "Sair da conta? O cache local deste aparelho será apagado.",
        showCancel: true,
        actions: [
          {
            label: "Sair",
            danger: true,
            onClick: () => onLogout(),
          },
        ],
      });
    } else if (window.confirm("Sair da conta? O cache local será apagado.")) {
      await onLogout();
    }
  }

  return {
    onEnter() {
      const chats = storage.getChats();
      const totalMessages = storage.getTotalMessages();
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
              <button id="sync-now-btn" class="btn-primary">Sincronizar agora</button>
              <button id="export-btn" class="btn-secondary">Exportar dados</button>
              <button id="import-btn" class="btn-secondary">Importar dados</button>
              <button id="logout-btn" class="btn-secondary btn-danger">Sair</button>
            </div>
          </div>
        </div>
      `;

      $("#sync-now-btn").addEventListener("click", syncNow);
      $("#export-btn").addEventListener("click", exportData);
      $("#import-btn").addEventListener("click", importData);
      $("#logout-btn").addEventListener("click", confirmLogout);

      renderStatus();
      const sync = getSync();
      if (sync) unsubscribe = sync.subscribe(renderStatus);
    },

    onExit() {
      if (unsubscribe) unsubscribe();
      unsubscribe = null;
    },
  };
}
