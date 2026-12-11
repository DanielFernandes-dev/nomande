function notePreview(content) {
  return content.length > 80 ? `${content.slice(0, 80)}…` : content;
}

export function createOverlays({ storage, actions, ui, nav }) {
  return {
    sidebar: {
      onEnter() {
        ui.sidebar.open();
      },
      onExit() {
        ui.sidebar.close();
      },
    },

    newChat: {
      onEnter() {
        ui.modal.open({
          title: "Nova Conversa",
          placeholder: "Nome da conversa...",
          confirmLabel: "Criar",
          onConfirm(name) {
            const chatId = actions.chats.create(name);
            if (chatId) nav.dispatch("created", { chatId });
            else nav.dispatch("dismiss");
          },
          onCancel() {
            nav.dispatch("dismiss");
          },
        });
      },
      onExit() {
        ui.modal.close();
      },
    },

    menuChat: {
      onEnter({ chatId }) {
        const chat = storage.getChats().find(item => item.id === chatId);
        if (!chat) {
          nav.dispatch("dismiss");
          return;
        }

        ui.actionSheet.open({
          title: chat.name,
          showCancel: false,
          actions: [
            {
              label: "Editar conversa",
              onClick: () => nav.dispatch("editChat", { chatId }),
            },
            {
              label: "Excluir conversa",
              danger: true,
              onClick: () => nav.dispatch("deleteChat", { chatId }),
            },
          ],
          onDismiss: () => nav.dispatch("dismiss"),
        });
      },
      onExit() {
        ui.actionSheet.close();
      },
    },

    editChat: {
      onEnter({ chatId }) {
        const chat = storage.getChats().find(item => item.id === chatId);
        if (!chat) {
          nav.dispatch("dismiss");
          return;
        }

        ui.modal.open({
          title: "Editar Conversa",
          placeholder: "Nome da conversa...",
          value: chat.name,
          confirmLabel: "Salvar",
          onConfirm(name) {
            if (actions.chats.update(chatId, name)) {
              nav.dispatch("saved", { chatId });
            } else {
              nav.dispatch("dismiss");
            }
          },
          onCancel() {
            nav.dispatch("dismiss");
          },
        });
      },
      onExit() {
        ui.modal.close();
      },
    },

    confirmChat: {
      onEnter({ chatId }) {
        const chat = storage.getChats().find(item => item.id === chatId);
        if (!chat) {
          nav.dispatch("dismiss");
          return;
        }

        ui.actionSheet.open({
          title: `Excluir a conversa "${chat.name}"?`,
          showCancel: true,
          actions: [
            {
              label: "Excluir conversa",
              danger: true,
              onClick: () => {
                if (actions.chats.delete(chatId)) {
                  nav.dispatch("confirmed", { chatId });
                } else {
                  nav.dispatch("dismiss");
                }
              },
            },
          ],
          onDismiss: () => nav.dispatch("dismiss"),
        });
      },
      onExit() {
        ui.actionSheet.close();
      },
    },

    menuNote: {
      onEnter({ chatId, messageId }) {
        const message = storage.getMessages(chatId).find(item => item.id === messageId);
        if (!message) {
          nav.dispatch("dismiss");
          return;
        }

        ui.actionSheet.open({
          title: notePreview(message.content),
          showCancel: false,
          actions: [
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
          onDismiss: () => nav.dispatch("dismiss"),
        });
      },
      onExit() {
        ui.actionSheet.close();
      },
    },

    editNote: {
      onEnter({ chatId, messageId }) {
        const message = storage.getMessages(chatId).find(item => item.id === messageId);
        if (!message) {
          nav.dispatch("dismiss");
          return;
        }

        ui.modal.open({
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
          onCancel() {
            nav.dispatch("dismiss");
          },
        });
      },
      onExit() {
        ui.modal.close();
      },
    },

    confirmNote: {
      onEnter({ chatId, messageId }) {
        const message = storage.getMessages(chatId).find(item => item.id === messageId);
        if (!message) {
          nav.dispatch("dismiss");
          return;
        }

        ui.actionSheet.open({
          title: "Excluir esta nota?",
          showCancel: true,
          actions: [
            {
              label: "Excluir nota",
              danger: true,
              onClick: () => {
                if (actions.messages.delete(chatId, messageId)) {
                  nav.dispatch("confirmed", { chatId });
                } else {
                  nav.dispatch("dismiss");
                }
              },
            },
          ],
          onDismiss: () => nav.dispatch("dismiss"),
        });
      },
      onExit() {
        ui.actionSheet.close();
      },
    },
  };
}
