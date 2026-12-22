import { $ } from "./dom.js";

let hideTimer = null;

export function showToast(message, durationMs = 2500) {
  const toast = $("#toast");
  if (!toast) return;

  toast.textContent = String(message ?? "");
  toast.classList.remove("hidden");

  if (hideTimer) clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    toast.classList.add("hidden");
    hideTimer = null;
  }, Math.max(1000, Number(durationMs) || 2500));
}
