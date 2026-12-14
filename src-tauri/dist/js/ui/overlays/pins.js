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
    showToast(summary);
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
      onEnter({ chatId }) {
        screens.chat?.hideKeyboard();
        const chat = storage.getChats().find(item => item.id === chatId);
        if (!chat) {
          nav.dispatch("dismiss");
          return;
        }

        const messages = storage.getMessages(chatId);
        const pins = actions.pins.list(chatId);
        const entries = [];

        pins.forEach(pin => {
          const message = messages.find(item => item.id === pin.message_id);
          if (!message) {
            // Corrida de sync/nota apagada: ainda assim precisa dar saída.
            entries.push({
              label: "Desafixar nota indisponível",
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

        if (pins.length === 0) {
          entries.push({
            label: "Segure uma nota e escolha “Fixar nota”",
            onClick: () => nav.dispatch("dismiss"),
          });
        }

        entries.push({
          label: "Resumo rápido",
          onClick: () => {
            quickSummary(chatId);
            nav.dispatch("dismiss");
          },
        });

        overlays.menu({
          title: pins.length === 0 ? "Notas fixadas (nenhuma)" : "Notas fixadas",
          showCancel: true,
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
