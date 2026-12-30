import { showToast } from "../../core/toast.js";

export function shareOverlays({ storage, actions, screens, ui, nav, overlays }) {
  return {
    shareSheet: {
      onEnter({ chatId }) {
        screens.chat?.hideKeyboard();
        const chat = storage.getChats().find(item => item.id === chatId);
        if (!chat) {
          nav.dispatch("dismiss");
          return;
        }

        overlays.menu({
          title: chat.name,
          showCancel: true,
          actions: [
            {
              label: "Compartilhar a conversa",
              onClick: async () => {
                await screens.chat?.shareConversation(chatId);
                nav.dispatch("dismiss");
              },
            },
            {
              label: "Selecionar notas",
              onClick: () => {
                screens.chat?.clearSelection();
                nav.dispatch("selectNotes", { chatId });
              },
            },
            {
              label: "Selecionar arquivos",
              onClick: () => {
                screens.chat?.clearSelection();
                nav.dispatch("selectFiles", { chatId });
              },
            },
            {
              label: "Gerenciar fixadas",
              onClick: () => nav.dispatch("openPinned", { chatId }),
            },
          ],
        });
      },
      onExit() {
        overlays.close();
      },
    },

    // Overlay sem DOM próprio: apenas liga/desliga o modo de seleção da tela.
    selectNotes: {
      onEnter() {
        screens.chat?.hideKeyboard();
        screens.chat?.setSelectionMode(true, "share");
      },
      onExit() {
        screens.chat?.setSelectionMode(false);
      },
    },

    forwardNotes: {
      onEnter({ chatId, messageIds }) {
        screens.chat?.hideKeyboard();
        const ids = Array.isArray(messageIds) && messageIds.length > 0
          ? messageIds
          : screens.chat?.selectedIds() || [];

        if (!chatId || ids.length === 0) {
          nav.dispatch("dismiss");
          return;
        }

        const chats = storage
          .getChats()
          .filter(chat => chat.id !== chatId);

        ui.forwardSheet.open({
          title: "Encaminhar notas",
          chats,
          count: ids.length,
          onConfirm(targetIds) {
            const copied = actions.messages.forward(chatId, ids, targetIds);
            screens.chat?.clearSelection();
            if (!copied) {
              showToast("Não foi possível encaminhar as notas.");
              nav.dispatch("dismiss");
              return;
            }
            nav.dispatch("confirmed", { chatId });
          },
          onCancel() {
            nav.dispatch("dismiss");
          },
        });
      },
      onExit() {
        ui.forwardSheet.close();
      },
    },
  };
}
