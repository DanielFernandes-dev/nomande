// F7.5/F7.6: editores independentes de foto e fundo da conversa. O editor só
// monta o rascunho; a action de aparência valida e persiste no manifesto local.

export function appearanceOverlays({ storage, actions, ui, nav }) {
  function chatName(chatId) {
    const chat = storage.getChats().find(item => item.id === chatId);
    return chat?.name || "Conversa";
  }

  async function openEditor(mode, params = {}) {
    const chatId = params.chatId || null;
    if (!chatId) return;

    const appearance = await actions.chatAppearance.get(chatId);
    const attachments = await actions.chatAppearance.listImages(chatId);

    ui.appearance.open({
      mode,
      chatId,
      chatName: chatName(chatId),
      appearance,
      attachments,
      getAttachments: () => actions.chatAppearance.listImages(chatId),
      imageUrl: id => actions.chatAppearance.imageUrl(chatId, id),
      onCancel: () => nav.dispatch("dismiss", { chatId }),
      onDevice: () => actions.chatAttachments.importSelected("image"),
      onConfirm: async draft => {
        if (mode === "avatar") {
          if (draft.type === "attachment") {
            await actions.chatAppearance.setAvatar(chatId, draft.attachmentId);
          } else if (draft.type === "clear") {
            await actions.chatAppearance.clearAvatar(chatId);
          }
        } else if (draft.type === "attachment") {
          await actions.chatAppearance.setBackground(chatId, "image", draft.attachmentId);
        } else if (draft.type === "color") {
          await actions.chatAppearance.setBackground(chatId, "color", draft.color);
        } else if (draft.type === "default") {
          await actions.chatAppearance.setBackground(chatId, "default");
        }
        nav.dispatch("saved", { chatId });
      },
    });
  }

  return {
    chatProfile: {
      onEnter(params) {
        void openEditor("avatar", params);
      },
      onExit() {
        ui.appearance.close();
      },
    },
    chatBackground: {
      onEnter(params) {
        void openEditor("background", params);
      },
      onExit() {
        ui.appearance.close();
      },
    },
  };
}
