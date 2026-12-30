// Folhas de anexos: seleção nativa e biblioteca local da conversa.
// O picker é assíncrono; a folha fecha antes da chamada para que o SAF/Android
// não fique atrás da action sheet.

export function formatBytes(size) {
  const n = Number(size);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function attachmentOverlays({ actions, nav, overlays, screens }) {
  let generation = 0;
  let attachChatId = null;

  function choose(kind, event, chatId) {
    Promise.resolve(actions.chatAttachments.importSelected(kind, chatId))
      .catch(() => {
        // A action já mostra o erro ao usuário; aqui só garantimos o retorno.
      })
      .finally(() => nav.dispatch(event, { chatId }));
  }

  async function renderLibrary(chatId, filter = "all") {
    const token = ++generation;

    function open(items, counts, loading) {
      const entries = [
        {
          label: `Todos (${counts.all})`,
          onClick: () => renderLibrary(chatId, "all"),
        },
        {
          label: `Fotos (${counts.image})`,
          onClick: () => renderLibrary(chatId, "image"),
        },
        {
          label: `PDFs (${counts.pdf})`,
          onClick: () => renderLibrary(chatId, "pdf"),
        },
      ];

      if (loading) {
        entries.push({
          label: "Carregando arquivos…",
          onClick: () => nav.dispatch("dismiss"),
        });
      } else if (items.length === 0) {
        entries.push({
          label: "Nenhum arquivo nesta conversa.",
          onClick: () => nav.dispatch("dismiss"),
        });
      } else {
        items.forEach(item => {
          const kind = item.kind === "image" ? "Foto" : "PDF";
          const size = formatBytes(item.sizeBytes ?? item.size_bytes);
          entries.push({
            label: `${kind}${size ? ` · ${size}` : ""}`,
            onClick: () => nav.dispatch("openAttachmentViewer", {
              chatId,
              attachmentId: item.id,
              kind: item.kind,
            }),
          });
          entries.push({
            label: `Gerenciar · ${kind}`,
            onClick: () => nav.dispatch("openAttachmentMenu", {
              chatId,
              attachmentId: item.id,
              origin: "library",
            }),
          });
        });
        entries.push({
          label: "Selecionar arquivos",
          onClick: () => nav.dispatch("selectFiles", { chatId }),
        });
      }

      if (actions.chatAttachments.diagnoseStorage) {
        entries.push({
          label: "Diagnosticar armazenamento (teste)",
          onClick: () => {
            Promise.resolve(actions.chatAttachments.diagnoseStorage()).finally(() => nav.dispatch("dismiss"));
          },
        });
      }
      entries.push({
        label: "Ver último erro de importação",
        onClick: () => {
          const dbg = globalThis.__nomandeMediaDebug;
          const last = dbg?.lastError || dbg?.lastImport;
          const msg = last ? `[${last.stage}] ${last.details?.message || JSON.stringify(last.details).slice(0,180)}` : "Nenhum log de importação nesta sessão.";
          console.info("[nomande][media][debug]", dbg);
          const toast = document.querySelector("#toast");
          if (toast) { toast.textContent = msg; toast.classList.remove("hidden"); setTimeout(()=>toast.classList.add("hidden"), 10000); }
          nav.dispatch("dismiss");
        },
      });

      overlays.menu({
        title: `Arquivos da conversa · ${
          filter === "image" ? "Fotos" : filter === "pdf" ? "PDFs" : "Todos"
        }`,
        showCancel: true,
        viewKey: `attachmentLibrary:${chatId}:${filter}`,
        actions: entries,
      });
    }

    open([], { all: 0, image: 0, pdf: 0 }, true);

    let items = [];
    try {
      items = await actions.chatAttachments.list(chatId);
    } catch {
      items = [];
    }
    if (token !== generation) return;

    const all = Array.isArray(items) ? [...items].reverse() : [];
    const counts = {
      all: all.length,
      image: all.filter(item => item.kind === "image").length,
      pdf: all.filter(item => item.kind === "pdf").length,
    };
    const visible =
      filter === "image" ? all.filter(item => item.kind === "image")
      : filter === "pdf" ? all.filter(item => item.kind === "pdf")
      : all;

    open(visible, counts, false);
  }

  return {
    attachMenu: {
      onEnter(params = {}) {
        // chatScreen.onExit limpa o chatId ao reentrar; o evento de retorno
        // precisa levar o chat de origem para não cair na lista.
        attachChatId = params.chatId || null;
        overlays.menu({
          title: "Anexar arquivo",
          showCancel: true,
          viewKey: "attachMenu",
          actions: [
            {
              label: "Selecionar imagem",
              onClick: () => choose("image", "importImage", attachChatId),
            },
            {
              label: "Selecionar documento PDF",
              onClick: () => choose("pdf", "importPdf", attachChatId),
            },
            {
              label: "Diagnosticar armazenamento (teste)",
              onClick: () => {
                Promise.resolve(actions.chatAttachments.diagnoseStorage?.()).finally(() => nav.dispatch("dismiss", { chatId: attachChatId }));
              },
            },
            {
              label: "Ver último erro de importação",
              onClick: () => {
                const dbg = globalThis.__nomandeMediaDebug;
                const last = dbg?.lastError || dbg?.lastImport;
                const msg = last ? `[${last.stage}] ${last.details?.message || JSON.stringify(last.details).slice(0,180)}` : "Nenhum log de importação nesta sessão.";
                console.info("[nomande][media][debug]", dbg);
                const toast = document.querySelector("#toast");
                if (toast) { toast.textContent = msg; toast.classList.remove("hidden"); setTimeout(()=>toast.classList.add("hidden"), 10000); }
                nav.dispatch("dismiss", { chatId: attachChatId });
              },
            },
          ],
        });
      },
    },

    attachmentLibrary: {
      onEnter({ chatId, filter }) {
        renderLibrary(chatId, filter || "all");
      },
      onExit() {
        generation += 1;
        overlays.close();
      },
    },

    // Overlay sem DOM: a barra de seleção da tela do chat assume o modo
    // "Selecionar arquivos", separado da seleção de notas.
    selectFiles: {
      onEnter() {
        screens.chat?.hideKeyboard();
        screens.chat?.clearSelection();
        screens.chat?.setSelectionMode(true, "files");
      },
      onExit() {
        screens.chat?.setSelectionMode(false);
      },
    },
  };
}
