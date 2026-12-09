// Abre uma URL fora do WebView. No Tauri usa o plugin opener; no navegador
// (testes/desktop sem shell) cai para window.open sem acesso ao opener.
export async function openExternal(url) {
  const target = String(url ?? "");
  if (!/^https?:\/\//i.test(target)) return false;

  if (globalThis.__TAURI__?.core?.invoke) {
    await globalThis.__TAURI__.core.invoke("plugin:opener|open_url", { url: target });
    return true;
  }

  window.open(target, "_blank", "noopener,noreferrer");
  return true;
}
