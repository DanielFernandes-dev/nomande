import { $ } from "../../core/dom.js";

const STATE_LABEL = {
  local: "Somente neste aparelho",
  idle: "Sincronizado",
  syncing: "Enviando…",
  offline: "Offline",
  error: "Erro ao sincronizar",
};

function formatLastSync(value) {
  if (!value) return "Nunca sincronizado";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Nunca sincronizado";
  return date.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function createStatusView({ getSync }) {
  let unsubscribe = null;

  function render() {
    const stateEl = $("#sync-state");
    const lastEl = $("#sync-last");
    if (!stateEl || !lastEl) return;

    const sync = getSync();
    const status = sync
      ? sync.getStatus()
      : { state: "local", pending: 0, conflicts: 0, lastSync: null };
    const pending = status.pending ? ` · ${status.pending} pendente(s)` : "";
    const conflicts = status.conflicts ? ` · ${status.conflicts} conflito(s)` : "";

    stateEl.textContent = `${STATE_LABEL[status.state] || status.state}${pending}${conflicts}`;
    stateEl.className = `sync-state sync-${status.state}`;
    lastEl.textContent = `Último sync: ${formatLastSync(status.lastSync)}`;
  }

  return {
    render,

    start() {
      const sync = getSync();
      if (sync) unsubscribe = sync.subscribe(render);
    },

    stop() {
      if (unsubscribe) unsubscribe();
      unsubscribe = null;
    },
  };
}
