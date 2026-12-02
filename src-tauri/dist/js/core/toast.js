import { $ } from "./dom.js";

let hideTimer = null;

export function showToast(message) {
  const toast = $("#toast");
  if (!toast) return;

  toast.textContent = message;
  toast.classList.remove("hidden");

  if (hideTimer) clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    toast.classList.add("hidden");
    hideTimer = null;
  }, 2500);
}
