import { createSecureStore } from "./secureStore.js";
import { createAuthClient, isAuthConfigured } from "./auth/authClient.js";
import {
  getStartUrls,
  parseCallback,
  watchDeepLinks,
} from "./auth/deepLinkHandler.js";
import { isExpired, isRevokedError, normalizeSession } from "./auth/sessionManager.js";
import { openExternal } from "./openExternal.js";

export { parseCallback };

const SESSION_KEY = "nomande.session";

// Sem rede o refresh pode ficar pendurado por muito tempo (o fetch não falha
// imediatamente no WebView). O restore nunca deve bloquear a primeira tela:
// depois deste prazo ele segue com o retrato local da sessão.
const AUTH_NETWORK_TIMEOUT_MS = 3000;

function isOffline() {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

function withTimeout(promise, ms, fallback) {
  let timer = null;
  const timeout = new Promise(resolve => {
    timer = setTimeout(() => resolve(fallback), ms);
  });

  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export function createAuth({
  config,
  store = createSecureStore(),
  networkTimeoutMs = AUTH_NETWORK_TIMEOUT_MS,
}) {
  const isConfigured = isAuthConfigured(config);
  const client = createAuthClient({ config, store });
  let session = null;
  let lastHandledCode = null;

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

  async function useStoredIfPossible(stored, { allowNetwork = true } = {}) {
    if (!stored) return null;

    if (!isExpired(stored.expires_at)) {
      session = stored;
      if (client) await persist(session);
      return session;
    }

    if (!client || !allowNetwork || isOffline()) {
      // Sem SDK, sem rede ou com o prazo de restore esgotado: mantém o cache
      // local. O refresh acontece quando a conexão voltar.
      session = stored;
      return session;
    }

    try {
      const sdk = await withTimeout(client.auth.getSession(), networkTimeoutMs, null);
      const normalized = normalizeSession(sdk?.data?.session);
      if (normalized) {
        session = normalized;
        await persist(session);
        return session;
      }
    } catch {
      // Continua para a tentativa de refresh.
    }

    if (isOffline()) {
      session = stored;
      return session;
    }

    try {
      const refreshed = await withTimeout(
        client.auth.refreshSession({ refresh_token: stored.refresh_token }),
        networkTimeoutMs,
        null
      );
      const { data, error } = refreshed || {};

      if (!error) {
        const next = normalizeSession(data?.session);
        if (next) {
          session = next;
          await persist(session);
          return next;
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
    // Offline: usa o retrato local imediatamente. Tentar renovar o token aqui
    // pode deixar a primeira tela em branco enquanto o fetch não falha.
    if (isOffline()) {
      const stored = await readStoredSession();
      if (stored) {
        session = stored;
        return session;
      }
      return null;
    }

    // O SDK é a fonte de verdade quando está disponível; o retrato normalizado
    // é a reserva para quando o SDK não existe ou não consegue ler a sessão.
    const timedOut = Symbol("timeout");
    const fromSdk = await withTimeout(readSdkSession(), networkTimeoutMs, timedOut);

    if (fromSdk && fromSdk !== timedOut) {
      return useStoredIfPossible(fromSdk);
    }

    // Se o SDK não tem sessão, ainda pode existir um retrato utilizável
    // (por exemplo, falha parcial de gravação ou SDK indisponível). Se a
    // leitura do SDK estourou o prazo, não tenta outra rodada de rede: usa o
    // retrato local e deixa o refresh para quando a conexão voltar.
    const stored = await readStoredSession();
    if (stored) {
      return useStoredIfPossible(stored, { allowNetwork: fromSdk !== timedOut });
    }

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
