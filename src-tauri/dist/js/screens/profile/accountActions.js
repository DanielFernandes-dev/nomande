import { $ } from "../../core/dom.js";
import { showToast } from "../../core/toast.js";

export function createAccountActions({ ui, getSync, onLogout, renderStatus }) {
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

  return { syncNow, confirmLogout };
}
