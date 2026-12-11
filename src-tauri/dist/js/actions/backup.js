export function createBackupActions(storage) {
  return {
    export() {
      return storage.export();
    },

    import(json) {
      return storage.import(json);
    },

    lastReport() {
      return storage.getLastImportReport?.() || null;
    },
  };
}
