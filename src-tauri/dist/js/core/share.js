import { showToast } from "./toast.js";

// Compartilhamento externo de texto puro. No Android usa o plugin nativo
// (`ACTION_SEND` + `createChooser`); no navegador cai para `navigator.share`.
// O conteúdo enviado é sempre Markdown cru, nunca o HTML renderizado.

export async function shareText({ title = "", text = "" } = {}) {
  const payload = String(text ?? "");
  if (!payload.trim()) {
    showToast("Nenhuma nota para compartilhar.");
    return false;
  }

  const invoke = globalThis.__TAURI__?.core?.invoke;
  if (typeof invoke === "function") {
    try {
      await invoke("plugin:share|share_text", {
        text: payload,
        title: String(title ?? ""),
      });
      return true;
    } catch (error) {
      console.error("Falha no compartilhamento nativo:", error);
    }
  }

  if (
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function"
  ) {
    try {
      await navigator.share({
        title: title ? String(title) : undefined,
        text: payload,
      });
      return true;
    } catch (error) {
      // Cancelar o chooser não é erro.
      if (error?.name === "AbortError") return false;
      console.error("Falha no compartilhamento do navegador:", error);
    }
  }

  showToast("Compartilhamento não disponível neste aparelho.");
  return false;
}
