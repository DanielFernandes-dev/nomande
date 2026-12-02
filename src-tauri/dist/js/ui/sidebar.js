import { $ } from "../core/dom.js";

export function createSidebar() {
  const overlay = $("#sidebar-overlay");
  const closeBtn = $("#sidebar-close");
  const profileBtn = $("#sidebar-profile");

  let handlers = { onProfile: null, onDismiss: null };

  closeBtn.addEventListener("click", () => {
    if (handlers.onDismiss) handlers.onDismiss();
  });

  profileBtn.addEventListener("click", () => {
    if (handlers.onProfile) handlers.onProfile();
  });

  overlay.addEventListener("click", event => {
    if (event.target === overlay && handlers.onDismiss) handlers.onDismiss();
  });

  return {
    bind(nextHandlers) {
      handlers = { ...handlers, ...nextHandlers };
    },

    open() {
      overlay.classList.remove("hidden");
    },

    close() {
      overlay.classList.add("hidden");
    },
  };
}
