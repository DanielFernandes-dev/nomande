import { $ } from "../core/dom.js";
import { summarizeData } from "../core/storage.js";

function countLabel(counts) {
  return `${counts.chats} conversa(s) · ${counts.messages} nota(s) · ${counts.tags} tag(s)`;
}

export function migrationScreen({ storage, nav, getSync, onResolve }) {
  const content = $("#app-content");

  async function choose(choice, button) {
    const buttons = content.querySelectorAll("button");
    buttons.forEach(item => {
      item.disabled = true;
    });
    if (button) button.textContent = "Preparando…";

    try {
      await onResolve(choice);
      nav.dispatch("done", {}, { resetHistory: true });
    } catch (error) {
      buttons.forEach(item => {
        item.disabled = false;
      });
      if (button) button.textContent = "Tentar novamente";
      const status = $("#migration-status");
      if (status) {
        status.textContent = `Não foi possível concluir: ${error?.message || error}`;
        status.className = "auth-status error";
      }
    }
  }

  return {
    onEnter() {
      const local = storage.countPreAccountData();
      const cloud = summarizeData(storage.getAll());
      const sync = getSync();
      const remoteAvailable = sync ? sync.getStatus().state !== "local" : false;

      content.innerHTML = `
        <div class="auth-content">
          <div class="auth-card migration-card">
            <h1>Encontrar seus dados</h1>
            <p class="auth-tagline">
              Este aparelho já tem dados salvos antes da conta. Escolha o que fazer —
              nada será apagado sem a sua confirmação.
            </p>

            <div class="migration-options">
              <div class="migration-option">
                <strong>Este aparelho</strong>
                <span>${countLabel(local)}</span>
              </div>
              <div class="migration-option">
                <strong>Conta na nuvem</strong>
                <span>${remoteAvailable ? `${countLabel(cloud)} (cache local)` : "não consultada agora"}</span>
              </div>
            </div>

            <div class="profile-actions">
              <button id="migration-device" class="btn-primary">Enviar este aparelho</button>
              <button id="migration-merge" class="btn-secondary" ${remoteAvailable ? "" : "disabled"}>
                Mesclar aparelho e nuvem
              </button>
              <button id="migration-cloud" class="btn-secondary" ${remoteAvailable ? "" : "disabled"}>
                Usar somente a nuvem
              </button>
            </div>

            <p id="migration-status" class="auth-status" role="status"></p>
            <p class="auth-privacy">
              “Enviar este aparelho” mantém os dados locais e os envia para a sua conta.
              “Usar somente a nuvem” descarta o cache local depois da confirmação.
            </p>
          </div>
        </div>
      `;

      $("#migration-device").addEventListener("click", event => choose("device", event.currentTarget));
      $("#migration-merge").addEventListener("click", event => choose("merge", event.currentTarget));
      $("#migration-cloud").addEventListener("click", event => choose("cloud", event.currentTarget));
    },
  };
}
