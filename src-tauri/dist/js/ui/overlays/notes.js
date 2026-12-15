function notePreview(content) {
  return content.length > 80 ? `${content.slice(0, 80)}…` : content;
}

export function noteOverlays({ storage, actions, nav, overlays }) {
  return {
    menuNote: {
      onEnter({ chatId, messageId }) {
        const message = storage.getMessages(chatId).find(item => item.id === messageId);
        if (!message) {
          nav.dispatch("dismiss");
          return;
        }

        function showMenu() {
          overlays.menu({
            title: notePreview(message.content),
            showCancel: false,
            actions: [
              {
                label: actions.pins?.isPinned(chatId, messageId)
                  ? "Desafixar nota"
                  : "Fixar nota",
                onClick: () => {
                  const changed = actions.pins?.toggle(chatId, messageId);
                  // `null` significa falha de gravação: não reenter como sucesso.
                  // A folha já foi fechada pelo clique; reabre para manter o menu.
                  if (typeof changed !== "boolean") {
                    showMenu();
                    return;
                  }
                  // Reentra no chat para a barra de fixadas refletir a mudança.
                  nav.dispatch("pinChanged", { chatId });
                },
              },
              {
                label: "Editar nota",
                onClick: () => nav.dispatch("editNote", { chatId, messageId }),
              },
              {
                label: "Excluir nota",
                danger: true,
                onClick: () => nav.dispatch("deleteNote", { chatId, messageId }),
              },
            ],
          });
        }

        showMenu();
      },
      onExit() {
        overlays.close();
      },
    },

    editNote: {
      onEnter({ chatId, messageId }) {
        const message = storage.getMessages(chatId).find(item => item.id === messageId);
        if (!message) {
          nav.dispatch("dismiss");
          return;
        }

        overlays.form({
          title: "Editar Nota",
          placeholder: "Conteúdo da nota...",
          value: message.content,
          confirmLabel: "Salvar",
          multiline: true,
          onConfirm(content) {
            if (actions.messages.edit(chatId, messageId, content)) {
              nav.dispatch("saved", { chatId });
            } else {
              nav.dispatch("dismiss");
            }
          },
        });
      },
      onExit() {
        overlays.close();
      },
    },

    confirmNote: {
      onEnter({ chatId, messageId }) {
        const message = storage.getMessages(chatId).find(item => item.id === messageId);
        if (!message) {
          nav.dispatch("dismiss");
          return;
        }

        overlays.confirm({
          title: "Excluir esta nota?",
          label: "Excluir nota",
          onConfirm: () => {
            if (actions.messages.delete(chatId, messageId)) {
              nav.dispatch("confirmed", { chatId });
            } else {
              nav.dispatch("dismiss");
            }
          },
        });
      },
      onExit() {
        overlays.close();
      },
    },
  };
}
