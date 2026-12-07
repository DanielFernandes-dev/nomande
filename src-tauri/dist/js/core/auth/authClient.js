// Criação do cliente Supabase Auth. O armazenamento é o mesmo usado pelo
// retrato normalizado, garantindo PKCE, refresh e callback no mesmo lugar.

const AUTH_STORAGE_KEY = "nomande.auth";

export function isAuthConfigured(config) {
  return Boolean(config?.supabaseUrl && config?.supabaseAnonKey);
}

export function createAuthClient({ config, store }) {
  if (!isAuthConfigured(config)) return null;

  if (typeof window === "undefined" || !window.supabase?.createClient) {
    console.error("SDK do Supabase não carregado.");
    return null;
  }

  return window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey, {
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
