// Controlador genérico dos overlays. Não conhece regra de negócio: apenas
// abre o modal/folha de ações e traduz "cancelar" em um evento de fluxo.
export function createOverlayController({ ui, nav }) {
  const dismiss = () => nav.dispatch("dismiss");

  return {
    dismiss,

    close() {
      ui.modal.close();
      ui.actionSheet.close();
    },

    menu({ title, actions, showCancel = false, viewKey = null }) {
      ui.actionSheet.open({
        title,
        showCancel,
        actions,
        onDismiss: dismiss,
        viewKey,
      });
    },

    confirm({ title, label, danger = true, onConfirm }) {
      ui.actionSheet.open({
        title,
        showCancel: true,
        actions: [{ label, danger, onClick: onConfirm }],
        onDismiss: dismiss,
      });
    },

    form({
      title,
      placeholder,
      value,
      confirmLabel,
      multiline = false,
      onConfirm,
      onCancel = dismiss,
    }) {
      ui.modal.open({
        title,
        placeholder,
        value,
        confirmLabel,
        multiline,
        onConfirm,
        onCancel,
      });
    },
  };
}
