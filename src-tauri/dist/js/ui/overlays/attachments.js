// Folha de seleção de anexos. O picker nativo é assíncrono; o overlay fecha
// antes da chamada para que o SAF/Android não fique atrás da folha de ações.

export function attachmentOverlays({ actions, nav, overlays }) {
  function choose(kind, event) {
    Promise.resolve(actions.chatAttachments.importSelected(kind))
      .catch(() => {
        // A action já mostra o erro ao usuário; aqui só garantimos o retorno.
      })
      .finally(() => nav.dispatch(event));
  }

  return {
    attachMenu: {
      onEnter() {
        overlays.menu({
          title: "Anexar arquivo",
          showCancel: true,
          viewKey: "attachMenu",
          actions: [
            {
              label: "Selecionar imagem",
              onClick: () => choose("image", "importImage"),
            },
            {
              label: "Selecionar documento PDF",
              onClick: () => choose("pdf", "importPdf"),
            },
          ],
        });
      },
    },
  };
}
