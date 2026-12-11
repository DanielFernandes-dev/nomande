export function chatOverlays({ storage, actions, nav, overlays }) {
  return {
    newChat: {
      onEnter() {
        overlays.form({
          title: "Nova Conversa",
          placeholder: "Nome da conversa...",
          confirmLabel: "Criar",
          onConfirm(name) {
            const chatId = actions.chats.create(name);
            if (chatId) nav.dispatch("created", { chatId });
            else nav.dispatch("dismiss");
          },
        });
      },
      onExit() {
        overlays.close();
      },
    },

    menuChat: {
      onEnter({ chatId }) {
        const chat = storage.getChats().find(item => item.id === chatId);
        if (!chat) {
          nav.dispatch("dismiss");
          return;
        }

        overlays.menu({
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
        });
      },
      onExit() {
        overlays.close();
      },
    },

    editChat: {
      onEnter({ chatId }) {
        const chat = storage.getChats().find(item => item.id === chatId);
        if (!chat) {
          nav.dispatch("dismiss");
          return;
        }

        overlays.form({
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
        });
      },
      onExit() {
        overlays.close();
      },
    },

    confirmChat: {
      onEnter({ chatId }) {
        const chat = storage.getChats().find(item => item.id === chatId);
        if (!chat) {
          nav.dispatch("dismiss");
          return;
        }

        overlays.confirm({
          title: `Excluir a conversa "${chat.name}"?`,
          label: "Excluir conversa",
          onConfirm: () => {
            if (actions.chats.delete(chatId)) {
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
