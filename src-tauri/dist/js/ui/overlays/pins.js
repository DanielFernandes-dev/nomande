import { showToast } from "../../core/toast.js";

function preview(content) {
  const text = String(content ?? "").replace(/\s+/g, " ").trim();
  return text.length > 70 ? `${text.slice(0, 70)}…` : text;
}

export function pinOverlays({ storage, actions, screens, nav, overlays }) {
  function quickSummary(chatId) {
    const chat = storage.getChats().find(item => item.id === chatId);
    const list = storage.getMessages(chatId);
    const name = chat ? chat.name : "Conversa";

    let summary;
    if (list.length === 0) {
      summary = `Nenhuma nota no chat "${name}" ainda.`;
    } else {
      const text = list.map(message => message.content).join(" ");
      summary = `O chat "${name}" tem ${list.length} ${list.length === 1 ? "nota" : "notas"}. Prévia: ${text.length > 200 ? `${text.slice(0, 200)}...` : text}`;
    }
    // Folha compacta em vez de toast: texto longo quebra linha e a rolagem
    // da própria folha evita estourar a largura da tela.
    overlays.menu({
      title: `Resumo de ${name}`,
      showCancel: true,
      actions: [{ label: summary, onClick: () => nav.dispatch("dismiss") }],
    });
  }

  return {
    // Overlay sem DOM próprio: o botão do header entra na seleção de notas
    // para fixar. A confirmação é resolvida pela própria tela do chat.
    pinNotes: {
      onEnter() {
        screens.chat?.hideKeyboard();
        screens.chat?.clearSelection();
        screens.chat?.setSelectionMode(true, "pin");
      },
      onExit() {
        screens.chat?.setSelectionMode(false);
      },
    },

    pinnedNotes: {
      async onEnter({ chatId }) {
        screens.chat?.hideKeyboard();
        const chat = storage.getChats().find(item => item.id === chatId);
        if (!chat) {
          nav.dispatch("dismiss");
          return;
        }

        const messages = storage.getMessages(chatId);
        const pins = actions.pins.list(chatId);
        const visible = pins.filter(pin =>
          messages.some(item => item.id === pin.message_id)
        );
        const orphans = pins.filter(pin =>
          !messages.some(item => item.id === pin.message_id)
        );
        const entries = [];
        let attachmentPins = [];
        let attachmentRecords = [];
        if (actions.attachmentsPins?.list) {
          try {
            attachmentPins = await actions.attachmentsPins.list(chatId);
            attachmentRecords = await actions.chatAttachments.list(chatId);
          } catch {
            attachmentPins = [];
            attachmentRecords = [];
          }
        }

        pins.forEach(pin => {
          const message = messages.find(item => item.id === pin.message_id);
          if (!message) {
            // Corrida de sync/nota apagada: identificar sem inventar prévia.
            const when = String(pin.created_at || "").slice(0, 16).replace("T", " ");
            entries.push({
              label: `Desafixar nota indisponível · ${when} · ${pin.id.slice(-6)}`,
              danger: true,
              onClick: () => {
                if (actions.pins.unpin(chatId, pin.message_id)) {
                  showToast("Nota desafixada");
                  nav.dispatch("refresh", { chatId });
                } else {
                  nav.dispatch("dismiss");
                }
              },
            });
            return;
          }
          const text = preview(message.content);

          entries.push({
            label: `Ir para nota · ${text}`,
            onClick: () =>
              nav.dispatch("goToMessage", {
                chatId,
                messageId: pin.message_id,
              }),
          });
          entries.push({
            label: `Desafixar · ${text}`,
            danger: true,
            onClick: () => {
              if (actions.pins.unpin(chatId, pin.message_id)) {
                showToast("Nota desafixada");
                nav.dispatch("refresh", { chatId });
              } else {
                nav.dispatch("dismiss");
              }
            },
          });
        });

        if (orphans.length > 0) {
          const noun = orphans.length === 1 ? "fixação indisponível" : "fixações indisponíveis";
          entries.push({
            label: `Remover ${orphans.length} ${noun}`,
            danger: true,
            onClick: () =>
              overlays.confirm({
                title: `Remover ${orphans.length} ${noun}?`,
                label: orphans.length === 1 ? "Remover" : "Remover todas",
                onConfirm: () => {
                  let removed = 0;
                  [...new Set(orphans.map(pin => pin.message_id))].forEach(id => {
                    if (actions.pins.unpin(chatId, id)) removed += 1;
                  });
                  if (removed) {
                    showToast(
                      `${removed} ${
                        removed === 1 ? "fixação removida" : "fixações removidas"
                      }`
                    );
                  }
                  nav.dispatch("refresh", { chatId });
                },
              }),
          });
        }

        const byAttachmentId = new Map(
          (Array.isArray(attachmentRecords) ? attachmentRecords : []).map(item => [item.id, item])
        );
        const visibleAttachments = (Array.isArray(attachmentPins) ? attachmentPins : [])
          .map(pin => ({ pin, record: byAttachmentId.get(pin.attachment_id) }))
          .filter(item => item.record);
        const orphanAttachments = (Array.isArray(attachmentPins) ? attachmentPins : [])
          .filter(pin => !byAttachmentId.has(pin.attachment_id));

        visibleAttachments.forEach(({ pin, record }) => {
          const label = record.kind === "pdf" ? "PDF" : "Foto";
          entries.push({
            label: `Ir para anexo · ${label}`,
            onClick: () =>
              nav.dispatch("goToAttachment", {
                chatId,
                attachmentId: pin.attachment_id,
              }),
          });
          entries.push({
            label: `Desafixar · ${label}`,
            danger: true,
            onClick: async () => {
              if (await actions.attachmentsPins.unpin(chatId, pin.attachment_id)) {
                showToast("Arquivo desafixado");
                nav.dispatch("refresh", { chatId });
              } else {
                nav.dispatch("dismiss");
              }
            },
          });
        });

        if (orphanAttachments.length > 0) {
          entries.push({
            label: `Remover ${orphanAttachments.length} ${
              orphanAttachments.length === 1 ? "fixação de arquivo" : "fixações de arquivo"
            }`,
            danger: true,
            onClick: () =>
              overlays.confirm({
                title: `Remover ${orphanAttachments.length} ${
                  orphanAttachments.length === 1 ? "fixação de arquivo?" : "fixações de arquivo?"
                }`,
                label: "Remover",
                onConfirm: async () => {
                  for (const pin of orphanAttachments) {
                    await actions.attachmentsPins.unpin(chatId, pin.attachment_id);
                  }
                  nav.dispatch("refresh", { chatId });
                },
              }),
          });
        }

        if (pins.length === 0 && visibleAttachments.length === 0) {
          entries.push({
            label: "Segure uma nota e escolha “Fixar nota”",
            onClick: () => nav.dispatch("dismiss"),
          });
          entries.push({
            label: "Selecionar notas para fixar",
            onClick: () => nav.dispatch("openPinNotes", { chatId }),
          });
        }

        entries.push({
          label: "Resumo rápido",
          onClick: () => quickSummary(chatId),
        });

        const totalVisible = visible.length + visibleAttachments.length;
        const title = visibleAttachments.length
          ? `Fixadas (${visible.length} ${visible.length === 1 ? "nota" : "notas"} · ${
              visibleAttachments.length
            } ${visibleAttachments.length === 1 ? "arquivo" : "arquivos"})`
          : pins.length === 0
            ? "Notas fixadas (nenhuma)"
            : visible.length === 0
              ? "Notas fixadas (nenhuma visível)"
              : `Notas fixadas (${visible.length})`;

        overlays.menu({
          title,
          showCancel: true,
          viewKey: `pinnedNotes:${chatId}`,
          actions: entries,
        });
      },
      onExit() {
        overlays.close();
        // Fechar a folha depois de desafixar não reentra no chat; a barra
        // precisa ser atualizada aqui para não ficar com um chip fantasma.
        screens.chat?.refreshPinnedBar();
      },
    },
  };
}
