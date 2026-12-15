import { $, escapeHtml } from "../core/dom.js";

export function createActionSheet() {
  const overlay = $("#action-sheet-overlay");
  const sheet = $("#action-sheet");

  let actions = [];
  let onDismiss = null;
  let openedAt = 0;
  let previousFocus = null;
  let lastView = null;

  function buttons() {
    return Array.from(sheet.querySelectorAll("button"));
  }

  function close({ silent = true, focusLabel = null } = {}) {
    if (!overlay.classList.contains("hidden")) {
      const list = buttons();
      const index = list.indexOf(document.activeElement);
      const active = list[index];
      lastView = {
        key: sheet.dataset.viewKey || sheet.getAttribute("aria-label") || "",
        title: sheet.getAttribute("aria-label") || "",
        scrollTop: sheet.scrollTop,
        index: index >= 0 ? index : 0,
        label: String(
          focusLabel ?? active?.textContent ?? ""
        ).replace(/\s+/g, " ").trim(),
      };
    }
    const dismiss = onDismiss;
    onDismiss = null;
    actions = [];
    overlay.classList.add("hidden");
    sheet.innerHTML = "";
    if (previousFocus && typeof previousFocus.focus === "function") {
      previousFocus.focus();
    }
    previousFocus = null;
    if (!silent && dismiss) dismiss();
  }

  overlay.addEventListener("pointerdown", event => {
    if (event.target === overlay && Date.now() - openedAt > 250) {
      close({ silent: false });
    }
  });

  overlay.addEventListener("keydown", event => {
    if (overlay.classList.contains("hidden")) return;

    if (event.key === "Escape") {
      event.preventDefault();
      close({ silent: false });
      return;
    }

    if (event.key !== "Tab") return;

    const list = buttons();
    if (list.length === 0) return;
    const first = list[0];
    const last = list[list.length - 1];

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  return {
    open({
      title,
      actions: list,
      showCancel = true,
      onDismiss: dismiss,
      viewKey = null,
    }) {
      const key = viewKey || title;
      const restore = lastView && lastView.key === key ? lastView : null;
      lastView = null;
      actions = list;
      onDismiss = dismiss || null;
      openedAt = Date.now();
      previousFocus = document.activeElement;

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
      sheet.setAttribute("aria-label", title);
      sheet.dataset.viewKey = key;
      const buttonsNow = buttons();
      sheet.scrollTop = restore ? restore.scrollTop : 0;
      const byLabel = restore
        ? buttonsNow.find(
            button =>
              button.textContent.replace(/\s+/g, " ").trim() === restore.label
          )
        : null;
      const focusTarget =
        byLabel ||
        (restore && buttonsNow[restore.index]
          ? buttonsNow[restore.index]
          : buttonsNow[0]);
      focusTarget?.focus();

      sheet.querySelectorAll("[data-action-index]").forEach(button => {
        button.addEventListener("click", () => {
          const action = actions[Number(button.dataset.actionIndex)];
          // Cliques reais movem o foco para o botão acionado; cliques
          // sintéticos preservam o foco atual e devem ser respeitados.
          const clickedFocused = document.activeElement === button;
          close({
            silent: true,
            focusLabel:
              clickedFocused && action?.label ? String(action.label) : null,
          });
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
