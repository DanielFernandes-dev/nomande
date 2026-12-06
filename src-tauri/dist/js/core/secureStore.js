// Armazenamento de segredos.
//
// No app Tauri usa o plugin keyring-store (Android Keystore / Keychain /
// Credential Manager / Secret Service). Fora do Tauri, usa o localStorage
// apenas para desenvolvimento/testes. Se o keyring falhar dentro do Tauri,
// os segredos ficam somente na memória — nunca em texto puro no disco.
const PROBE_ACCOUNT = "nomande.probe";

export function createSecureStore(platform = globalThis) {
  const invoke = platform.__TAURI__?.core?.invoke;
  let mode = invoke ? "keyring" : "local";
  let probed = !invoke;
  const memory = new Map();

  async function probe() {
    if (probed) return mode;
    probed = true;
    try {
      await invoke("plugin:keyring-store|get_passwords", {
        accounts: [PROBE_ACCOUNT],
      });
    } catch (error) {
      mode = "memory";
      console.warn("Keyring indisponível; mantendo a sessão apenas em memória.", error?.message || error);
    }
    return mode;
  }

  function fallbackToMemory(error) {
    mode = "memory";
    console.warn("Falha no keyring; mantendo a sessão apenas em memória.", error?.message || error);
  }

  async function getItem(key) {
    const current = await probe();

    if (current === "keyring") {
      try {
        const values = await invoke("plugin:keyring-store|get_passwords", {
          accounts: [key],
        });
        return values?.[0] ?? null;
      } catch (error) {
        fallbackToMemory(error);
      }
    }

    if (current === "local") return platform.localStorage.getItem(key);
    return memory.get(key) ?? null;
  }

  async function setItem(key, value) {
    const current = await probe();
    const text = String(value);

    if (current === "keyring") {
      try {
        await invoke("plugin:keyring-store|set_passwords", {
          entries: [{ account: key, secret: text }],
        });
        return;
      } catch (error) {
        fallbackToMemory(error);
      }
    }

    if (current === "local") {
      platform.localStorage.setItem(key, text);
      return;
    }

    memory.set(key, text);
  }

  async function removeItem(key) {
    const current = await probe();

    if (current === "keyring") {
      try {
        await invoke("plugin:keyring-store|delete_passwords", {
          accounts: [key],
        });
        return;
      } catch (error) {
        fallbackToMemory(error);
      }
    }

    if (current === "local") {
      platform.localStorage.removeItem(key);
      return;
    }

    memory.delete(key);
  }

  return {
    getItem,
    setItem,
    removeItem,
    isSecure() {
      return mode === "keyring";
    },
    isPersistent() {
      return mode !== "memory";
    },
  };
}
