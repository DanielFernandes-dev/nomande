import { createSecureStore } from "./secureStore.js";

const SESSION_KEY = "nomande.session";
const AUTH_STORAGE_KEY = "nomande.auth";
const CALLBACK_SCHEME = "com.nomande.app:";
const CALLBACK_HOST = "auth";
const CALLBACK_PATH = "/callback";

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isExpired(expiresAt) {
  if (!expiresAt) return true;
  return Number(expiresAt) * 1000 <= Date.now() + 30_000;
}

function normalizeSession(value) {
  if (!isObject(value) || !isObject(value.user) || typeof value.user.id !== "string") {
    return null;
  }

  const rawUser = value.user;
  const meta = isObject(rawUser.user_metadata) ? rawUser.user_metadata : {};

  return {
    user: {
      id: rawUser.id,
      email: rawUser.email || "",
      name: rawUser.name || meta.full_name || meta.name || "",
      avatar_url: rawUser.avatar_url || meta.avatar_url || meta.picture || "",
    },
    access_token: value.access_token || "",
    refresh_token: value.refresh_token || "",
    expires_at: Number(value.expires_at) || 0,
  };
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

function isRevokedError(error) {
  const text = `${error?.code || ""} ${error?.message || ""}`.toLowerCase();
  return (
    text.includes("invalid refresh token") ||
    text.includes("refresh_token_not_found") ||
    text.includes("invalid_grant")
  );
}

function tauriInvoke(command, args) {
  const invoke = globalThis.__TAURI__?.core?.invoke;
  return invoke ? invoke(command, args) : Promise.resolve(undefined);
}

export function createAuth({ config, store = createSecureStore() }) {
  const isConfigured = Boolean(config?.supabaseUrl && config?.supabaseAnonKey);
  let client = null;
  let session = null;
  let lastHandledCode = null;

  if (isConfigured) {
    if (typeof window === "undefined" || !window.supabase?.createClient) {
      console.error("SDK do Supabase não carregado.");
    } else {
      client = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
          flowType: "pkce",
          storageKey: AUTH_STORAGE_KEY,
          storage: {
            getItem: key => store.getItem(key),
            setItem: (key, value) => store.setItem(key, value),
            removeItem: key => store.removeItem(key),
          },
        },
      });
    }
  }

  async function persist(value) {
    if (!value) return;
    await store.setItem(SESSION_KEY, JSON.stringify(value));
  }

  async function clearPersisted() {
    session = null;
    await store.removeItem(SESSION_KEY);
    if (client) {
      try {
        await client.auth.signOut({ scope: "local" });
      } catch {
        // Sem rede ou sem sessão no SDK: a remoção acima já resolve.
      }
    }
  }

  async function readStoredSession() {
    try {
      const raw = await store.getItem(SESSION_KEY);
      if (!raw) return null;
      return normalizeSession(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  async function openExternal(url) {
    if (globalThis.__TAURI__?.core?.invoke) {
      await tauriInvoke("plugin:opener|open_url", { url });
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  }

  async function getStartUrls() {
    try {
      const urls = await tauriInvoke("plugin:deep-link|get_current");
      return Array.isArray(urls) ? urls : [];
    } catch {
      return [];
    }
  }

  async function watchDeepLinks(callback) {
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

  async function useStoredIfPossible(stored) {
    if (!stored) return null;

    if (!isExpired(stored.expires_at)) {
      session = stored;
      if (client) await persist(session);
      return session;
    }

    if (!client) {
      // Sem SDK (testes/desenvolvimento) ou sem rede: mantém o cache local.
      session = stored;
      return session;
    }

    try {
      const { data } = await client.auth.getSession();
      const normalized = normalizeSession(data?.session);
      if (normalized) {
        session = normalized;
        await persist(session);
        return session;
      }
    } catch {
      // Continua para a tentativa de refresh.
    }

    try {
      const { data, error } = await client.auth.refreshSession({
        refresh_token: stored.refresh_token,
      });

      if (!error) {
        const next = normalizeSession(data?.session);
        if (next) {
          session = next;
          await persist(session);
          return session;
        }
      }

      if (error && isRevokedError(error)) {
        // Sessão revogada: pede novo login, mas não apaga o cache de dados.
        await clearPersisted();
        return null;
      }
    } catch {
      // Sem rede: segue com a sessão local para uso offline.
    }

    session = stored;
    return session;
  }

  async function readSdkSession() {
    if (!client) return null;
    try {
      const { data } = await client.auth.getSession();
      return normalizeSession(data?.session);
    } catch {
      return null;
    }
  }

  async function restore() {
    // O SDK é a fonte de verdade quando está disponível; o retrato normalizado
    // é a reserva para quando o SDK não existe ou não consegue ler a sessão.
    const fromSdk = await readSdkSession();
    if (fromSdk) return useStoredIfPossible(fromSdk);

    // Se o SDK não tem sessão, ainda pode existir um retrato utilizável
    // (por exemplo, falha parcial de gravação ou SDK indisponível).
    const stored = await readStoredSession();
    if (stored) return useStoredIfPossible(stored);

    return null;
  }

  async function signIn() {
    if (!client) {
      throw new Error("Contas não configuradas. Preencha o config.js do app.");
    }

    const { data, error } = await client.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: config.redirectTo,
        skipBrowserRedirect: true,
      },
    });

    if (error) throw error;
    if (!data?.url) throw new Error("Não foi possível gerar a URL de login.");

    await openExternal(data.url);
  }

  async function handleUrl(rawUrl) {
    const code = parseCallback(rawUrl);
    if (!code) return null;
    if (code === lastHandledCode) return null;
    lastHandledCode = code;

    if (!client) {
      throw new Error("Contas não configuradas.");
    }

    const { data, error } = await client.auth.exchangeCodeForSession(code);
    if (error) throw error;

    const next = normalizeSession(data?.session);
    if (!next) throw new Error("Sessão inválida retornada pelo Supabase.");

    session = next;
    await persist(session);
    return session;
  }

  async function signOut() {
    if (client) {
      try {
        await client.auth.signOut();
      } catch {
        try {
          await client.auth.signOut({ scope: "local" });
        } catch {
          // Sem rede: a sessão local será removida abaixo.
        }
      }
    }

    session = null;
    await store.removeItem(SESSION_KEY);
  }

  return {
    get isConfigured() {
      return isConfigured;
    },
    client,
    getSession() {
      return session;
    },

    getUser() {
      return session?.user || null;
    },

    setSession(value) {
      session = normalizeSession(value) || value || null;
      return session;
    },

    restore,
    signIn,
    handleUrl,
    signOut,
    getStartUrls,
    watchDeepLinks,
    parseCallback,
    isSecure() {
      return store.isSecure?.() ?? false;
    },
    isPersistent() {
      return store.isPersistent?.() ?? true;
    },
  };
}
