import { $, escapeHtml } from "../core/dom.js";

export function createActionSheet() {
  const overlay = $("#action-sheet-overlay");
  const sheet = $("#action-sheet");

  let actions = [];
  let onDismiss = null;
  let openedAt = 0;

  function close({ silent = true } = {}) {
    const dismiss = onDismiss;
    onDismiss = null;
    actions = [];
    overlay.classList.add("hidden");
    sheet.innerHTML = "";
    if (!silent && dismiss) dismiss();
  }

  overlay.addEventListener("pointerdown", event => {
    if (event.target === overlay && Date.now() - openedAt > 250) {
      close({ silent: false });
    }
  });

  return {
    open({ title, actions: list, showCancel = true, onDismiss: dismiss }) {
      actions = list;
      onDismiss = dismiss || null;
      openedAt = Date.now();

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

      sheet.querySelectorAll("[data-action-index]").forEach(button => {
        button.addEventListener("click", () => {
          const action = actions[Number(button.dataset.actionIndex)];
          close({ silent: true });
          if (action && action.onClick) action.onClick();
        });
      });

      const cancelBtn = sheet.querySelector("[data-action-cancel]");
      if (cancelBtn) cancelBtn.addEventListener("click", () => close({ silent: false }));
    },

    close() {
      close({ silent: true });
    },
  };
}
