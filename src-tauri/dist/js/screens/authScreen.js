import { $ } from "../core/dom.js";

export function authScreen({ auth }) {
  const content = $("#app-content");
  let busy = false;

  function setStatus(message, kind = "") {
    const status = $("#auth-status");
    if (!status) return;
    status.textContent = message || "";
    status.className = `auth-status${kind ? ` ${kind}` : ""}`;
  }

  function setBusy(next, message) {
    busy = next;
    const button = $("#google-signin");
    if (button) button.disabled = busy;
    if (message) setStatus(message);
  }

  async function signIn() {
    if (busy) return;

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setStatus("Sem internet. Conecte-se para entrar pela primeira vez.", "error");
      return;
    }

    setBusy(true, "Abrindo o navegador…");

    try {
      await auth.signIn();
      setBusy(false, "Aguardando a confirmação do Google…");
    } catch (error) {
      setBusy(false, `Não foi possível entrar: ${error?.message || error}`, "error");
    }
  }

  return {
    onEnter() {
      const configured = auth.isConfigured;
      const hasSdk = typeof window !== "undefined" && Boolean(window.supabase?.createClient);

      content.innerHTML = `
        <div class="auth-content">
          <div class="auth-card">
            <div class="auth-logo" aria-hidden="true">N</div>
            <h1>Nômade</h1>
            <p class="auth-tagline">Suas conversas e notas, em qualquer aparelho.</p>

            <button id="google-signin" class="btn-primary auth-google" ${configured && hasSdk ? "" : "disabled"}>
              Entrar com Google
            </button>

            <p id="auth-status" class="auth-status" role="status"></p>

            ${
              configured && hasSdk
                ? `<p class="auth-privacy">Ao entrar, suas conversas, notas e tags são sincronizadas com a nuvem e protegidas para a sua conta. Você continua usando o app offline depois do primeiro login.</p>`
                : `<p class="auth-status error">Contas ainda não configuradas. Preencha <code>src-tauri/dist/js/config.js</code> com a URL e a anon key do Supabase.</p>`
            }
          </div>
        </div>
      `;

      const button = $("#google-signin");
      if (button && configured && hasSdk) {
        button.addEventListener("click", signIn);
      }
    },

    onExit() {
      busy = false;
    },

    setStatus,
    setBusy,
    showError(error) {
      setStatus(`Não foi possível entrar: ${error?.message || error}`, "error");
    },
    showConnecting() {
      setBusy(false, "Conectando à sua conta…");
    },
    welcome(name) {
      setStatus(`Bem-vindo${name ? `, ${name}` : ""}!`, "success");
    },
  };
}
