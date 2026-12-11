import { showToast } from "../../core/toast.js";

export function createBackupPanel({ actions, nav, getSync }) {
  function exportData() {
    const data = actions.backup.export();
    const blob = new Blob([data], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "nomande-backup.json";
    link.click();
    URL.revokeObjectURL(url);
    showToast("Dados exportados");
  }

  function importData() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json";
    input.onchange = event => {
      const file = event.target.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = readEvent => {
        if (actions.backup.import(readEvent.target.result)) {
          const sync = getSync();
          const report = actions.backup.lastReport();
          if (sync?.handleImport) sync.handleImport();
          else sync?.enqueueAll();

          const suffix = report?.remapped
            ? " Alguns ids foram ajustados para evitar conflito."
            : "";
          showToast(`Dados importados com sucesso.${suffix}`);
          nav.dispatch("imported");
        } else {
          showToast("Erro ao importar dados");
        }
      };
      reader.readAsText(file);
    };
    input.click();
  }

  return { exportData, importData };
}
