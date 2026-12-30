// O fluxograma do app. Nenhuma lógica aqui: apenas telas, overlays e arestas.
export const appFlow = {
  initial: "chats",
  nodes: {
    auth: {
      type: "screen",
      chrome: { hidden: true },
      on: {
        signedIn: "chats",
        needsMigration: "migration",
      },
    },
    migration: {
      type: "screen",
      chrome: { hidden: true },
      on: {
        done: "chats",
      },
    },
    chats: {
      type: "screen",
      chrome: { menu: true, back: false, search: true, fab: true },
      on: {
        openChat: "chat",
        openMenu: "sidebar",
        newChat: "newChat",
        openChatMenu: "menuChat",
        editChat: "editChat",
        deleteChat: "confirmChat",
      },
    },
    chat: {
      type: "screen",
      chrome: { hidden: true },
      on: {
        back: "chats",
        openNoteMenu: "menuNote",
        editNote: "editNote",
        deleteNote: "confirmNote",
        openShare: "shareSheet",
        openPinNotes: "pinNotes",
        openPinned: "pinnedNotes",
        openAttach: "attachMenu",
        openAttachments: "attachmentLibrary",
        openAttachmentViewer: "attachmentViewer",
        openAttachmentMenu: "openAttachmentMenu",
        selectFiles: "selectFiles",
        openProfile: "chatProfile",
        openBackground: "chatBackground",
      },
    },
    profile: {
      type: "screen",
      chrome: { menu: false, back: true, search: false, fab: false },
      on: { back: "chats", imported: "chats", loggedOut: "auth" },
    },

    sidebar: {
      type: "overlay",
      parent: "chats",
      on: { openProfile: "profile", dismiss: "chats" },
    },
    newChat: {
      type: "overlay",
      parent: "chats",
      on: { created: "chat", dismiss: "chats" },
    },
    menuChat: {
      type: "overlay",
      parent: "chats",
      on: { editChat: "editChat", deleteChat: "confirmChat", dismiss: "chats" },
    },
    editChat: {
      type: "overlay",
      parent: "chats",
      on: { saved: "chats", dismiss: "chats" },
    },
    confirmChat: {
      type: "overlay",
      parent: "chats",
      on: { confirmed: "chats", dismiss: "chats" },
    },
    menuNote: {
      type: "overlay",
      parent: "chat",
      on: {
        editNote: "editNote",
        deleteNote: "confirmNote",
        pinChanged: "chat",
        dismiss: "chat",
      },
    },
    editNote: {
      type: "overlay",
      parent: "chat",
      on: { saved: "chat", dismiss: "chat" },
    },
    confirmNote: {
      type: "overlay",
      parent: "chat",
      on: { confirmed: "chat", dismiss: "chat" },
    },
    attachMenu: {
      type: "overlay",
      parent: "chat",
      on: {
        importImage: "chat",
        importPdf: "chat",
        dismiss: "chat",
      },
    },
    attachmentLibrary: {
      type: "overlay",
      parent: "chat",
      on: {
        openAttachmentViewer: "attachmentViewer",
        openAttachmentMenu: "openAttachmentMenu",
        renameAttachment: "renameAttachment",
        confirmDeleteAttachment: "confirmDeleteAttachment",
        pinChanged: "attachmentLibrary",
        refresh: "attachmentLibrary",
        returnLibrary: "attachmentLibrary",
        selectFiles: "selectFiles",
        dismiss: "chat",
      },
    },
    attachmentViewer: {
      type: "overlay",
      parent: "chat",
      on: {
        openAttachmentMenu: "openAttachmentMenu",
        renameAttachment: "renameAttachment",
        confirmDeleteAttachment: "confirmDeleteAttachment",
        pinChanged: "chat",
        dismiss: "chat",
      },
    },
    openAttachmentMenu: {
      type: "overlay",
      parent: "chat",
      on: {
        openAttachmentViewer: "attachmentViewer",
        renameAttachment: "renameAttachment",
        confirmDeleteAttachment: "confirmDeleteAttachment",
        returnViewer: "attachmentViewer",
        returnLibrary: "attachmentLibrary",
        pinChanged: "chat",
        dismiss: "chat",
      },
    },
    renameAttachment: {
      type: "overlay",
      parent: "chat",
      on: {
        saved: "chat",
        returnViewer: "attachmentViewer",
        returnLibrary: "attachmentLibrary",
        dismiss: "chat",
      },
    },
    confirmDeleteAttachment: {
      type: "overlay",
      parent: "chat",
      on: {
        confirmed: "chat",
        returnLibrary: "attachmentLibrary",
        dismiss: "chat",
      },
    },
    chatProfile: {
      type: "overlay",
      parent: "chat",
      on: { saved: "chat", dismiss: "chat" },
    },
    chatBackground: {
      type: "overlay",
      parent: "chat",
      on: { saved: "chat", dismiss: "chat" },
    },
    shareSheet: {
      type: "overlay",
      parent: "chat",
      on: {
        selectNotes: "selectNotes",
        selectFiles: "selectFiles",
        openPinned: "pinnedNotes",
        dismiss: "chat",
      },
    },
    selectNotes: {
      type: "overlay",
      parent: "chat",
      on: { forward: "forwardNotes", dismiss: "chat" },
    },
    selectFiles: {
      type: "overlay",
      parent: "chat",
      on: {
        confirmDeleteAttachment: "confirmDeleteAttachment",
        dismiss: "chat",
      },
    },
    forwardNotes: {
      type: "overlay",
      parent: "chat",
      on: { confirmed: "chat", dismiss: "selectNotes" },
    },
    pinNotes: {
      type: "overlay",
      parent: "chat",
      on: { dismiss: "chat" },
    },
    pinnedNotes: {
      type: "overlay",
      parent: "chat",
      on: {
        openPinNotes: "pinNotes",
        refresh: "pinnedNotes",
        goToMessage: "chat",
        goToAttachment: "chat",
        dismiss: "chat",
      },
    },
  },
};
