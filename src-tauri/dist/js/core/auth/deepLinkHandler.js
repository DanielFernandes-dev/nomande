// Deep links do OAuth: parsing do callback, URLs iniciais e escuta de novos
// links. Não depende do cliente Supabase, só do runtime Tauri quando presente.

const CALLBACK_SCHEME = "com.nomande.app:";
const CALLBACK_HOST = "auth";
const CALLBACK_PATH = "/callback";

function tauriInvoke(command, args) {
  const invoke = globalThis.__TAURI__?.core?.invoke;
  return invoke ? invoke(command, args) : Promise.resolve(undefined);
}

export function parseCallback(rawUrl) {
  if (typeof rawUrl !== "string") return null;

  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }

  if (url.protocol !== CALLBACK_SCHEME) return null;
  if (url.host !== CALLBACK_HOST) return null;
  if (url.pathname !== CALLBACK_PATH) return null;

  const error = url.searchParams.get("error_description") || url.searchParams.get("error");
  if (error) {
    throw new Error(error);
  }

  return url.searchParams.get("code") || null;
}

export async function getStartUrls() {
  try {
    const urls = await tauriInvoke("plugin:deep-link|get_current");
    return Array.isArray(urls) ? urls : [];
  } catch {
    return [];
  }
}

export async function watchDeepLinks(callback) {
  const listen = globalThis.__TAURI__?.event?.listen;
  if (!listen) return () => {};

  try {
    return await listen("deep-link://new-url", event => {
      const payload = event?.payload;
      const urls = Array.isArray(payload) ? payload : payload?.urls || [];
      urls.forEach(callback);
    });
  } catch {
    return () => {};
  }
}
