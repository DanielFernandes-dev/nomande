// Menus e ações de gerenciamento de anexos: abrir, renomear, fixar e excluir.
// Preserva a origem da ação (timeline, visualizador ou biblioteca) ao retornar.

function returnEvent(origin) {
  return origin === "viewer"
    ? "returnViewer"
    : origin === "library"
      ? "returnLibrary"
      : "dismiss";
}

export function attachmentActionOverlays({ actions, nav, overlays }) {
  async function menu({ chatId, attachmentId, origin = "chat" }) {
    const record = await actions.chatAttachments.getRecord(chatId, attachmentId);
    if (!record) {
      nav.dispatch(returnEvent(origin), { chatId });
      return;
    }

    const kindLabel = record.kind === "pdf" ? "PDF" : "Foto";
    const backEvent = returnEvent(origin);

    async function open() {
      const pinned = await actions.attachmentsPins?.isPinned?.(chatId, attachmentId);
      overlays.menu({
        title: `${kindLabel} · Gerenciar arquivo`,
        showCancel: false,
        actions: [
          {
            label: "Abrir",
            onClick: () =>
              nav.dispatch("openAttachmentViewer", {
                chatId,
                attachmentId,
                kind: record.kind,
              }),
          },
          {
            label: "Renomear arquivo",
            onClick: () =>
              nav.dispatch("renameAttachment", {
                chatId,
                attachmentId,
                origin,
              }),
          },
          {
            label: pinned ? "Desafixar arquivo" : "Fixar arquivo",
            onClick: async () => {
              const changed = await actions.attachmentsPins?.toggle?.(chatId, attachmentId);
              if (typeof changed === "boolean") await open();
              else nav.dispatch(backEvent, { chatId });
            },
          },
          {
            label: "Excluir arquivo",
            danger: true,
            onClick: () =>
              nav.dispatch("confirmDeleteAttachment", {
                chatId,
                attachmentIds: [attachmentId],
                origin,
              }),
          },
          {
            label: "Voltar",
            onClick: () => nav.dispatch(backEvent, { chatId }),
          },
        ],
      });
    }

    await open();
  }

  async function rename({ chatId, attachmentId, origin = "chat" }) {
    const record = await actions.chatAttachments.getRecord(chatId, attachmentId);
    if (!record) {
      nav.dispatch(returnEvent(origin), { chatId });
      return;
    }
    const backEvent = returnEvent(origin);
    const currentName = record.originalName || record.original_name || "";

    overlays.form({
      title: "Renomear arquivo",
      value: currentName,
      confirmLabel: "Salvar",
      onConfirm: async value => {
        const saved = await actions.chatAttachments.rename(chatId, attachmentId, value);
        nav.dispatch(backEvent, { chatId });
      },
      onCancel: () => nav.dispatch(backEvent, { chatId }),
    });
  }

  async function confirmDelete({ chatId, attachmentIds = [], origin = "chat" }) {
    const ids = Array.isArray(attachmentIds)
      ? attachmentIds.filter(Boolean)
      : attachmentIds
        ? [attachmentIds]
        : [];
    if (ids.length === 0) {
      nav.dispatch(returnEvent(origin), { chatId });
      return;
    }
    const multiple = ids.length > 1;
    const backEvent = origin === "library" ? "returnLibrary" : "dismiss";

    overlays.confirm({
      title: multiple
        ? `Excluir ${ids.length} arquivos?`
        : "Excluir este arquivo?",
      label: multiple ? "Excluir arquivos" : "Excluir arquivo",
      onConfirm: async () => {
        let removed = 0;
        for (const id of ids) {
          if (await actions.chatAttachments.remove(chatId, id)) removed += 1;
        }
        if (removed === 0) {
          nav.dispatch(backEvent, { chatId });
          return;
        }
        nav.dispatch(origin === "library" ? "returnLibrary" : "confirmed", { chatId });
      },
    });
  }

  return {
    openAttachmentMenu: { onEnter: menu, onExit: () => overlays.close() },
    renameAttachment: { onEnter: rename, onExit: () => overlays.close() },
    confirmDeleteAttachment: { onEnter: confirmDelete, onExit: () => overlays.close() },
  };
}
