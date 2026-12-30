import { createStorage, emptyData, migrateLegacyKeys } from "./core/storage.js";
import { createSecureStore } from "./core/secureStore.js";
import { createAuth } from "./core/auth.js";
import { createSync, createSupabaseRemote } from "./core/sync.js";
import { createNavigator } from "./core/navigate.js";
import { config } from "./config.js";
import { appFlow } from "./flows/appFlow.js";
import { applyChrome } from "./ui/chrome.js";
import { createModal } from "./ui/modal.js";
import { createActionSheet } from "./ui/actionSheet.js";
import { createForwardSheet } from "./ui/forwardSheet.js";
import { createSidebar } from "./ui/sidebar.js";
import { createChatActions } from "./actions/chats.js";
import { createMessageActions } from "./actions/messages.js";
import { createPinActions } from "./actions/pins.js";
import { createTagActions } from "./actions/tags.js";
import { createAttachmentActions } from "./actions/chatAttachments.js";
import { createAttachmentsPinActions } from "./actions/attachmentsPins.js";
import { createChatAppearanceActions } from "./actions/chatAppearance.js";
import { createBackupActions } from "./actions/backup.js";
import { createFilePicker } from "./core/media/filePicker.js";
import { createLocalFileStore } from "./core/media/localFileStore.js";
import { createLocalFs } from "./core/media/localFs.js";
import { validateMedia } from "./core/media/mediaValidator.js";
import { createAppearanceSheet } from "./ui/appearanceSheet.js";
import { chatsScreen } from "./screens/chatsScreen.js";
import { chatScreen } from "./screens/chatScreen.js";
import { profileScreen } from "./screens/profileScreen.js";
import { authScreen } from "./screens/authScreen.js";
import { migrationScreen } from "./screens/migrationScreen.js";
import { createOverlays } from "./ui/overlays.js";
import { showToast } from "./core/toast.js";

migrateLegacyKeys();

const storage = createStorage({
  onWriteError: message => showToast(message),
});
const secureStore = createSecureStore();
const auth = createAuth({ config, store: secureStore });

let currentUid = null;
let sync = null;

const changes = {
  record(...args) {
    try {
      sync?.record(...args);
    } catch (error) {
      console.error("Falha ao enfileirar a sincronização:", error);
      showToast("Não foi possível enfileirar a sincronização.");
    }
  },
};

const actions = {
  chats: createChatActions(storage, changes),
  messages: createMessageActions(storage, changes),
  pins: createPinActions(storage, changes),
  tags: createTagActions(storage, changes),
  backup: createBackupActions(storage),
};

const ui = {
  modal: createModal(),
  actionSheet: createActionSheet(),
  forwardSheet: createForwardSheet(),
  sidebar: createSidebar(),
  appearance: createAppearanceSheet(),
};

const screens = {};
const overlays = {};

const nav = createNavigator({
  flow: appFlow,
  screens,
  overlays,
  applyChrome,
});

// Mídia F7.1: o seletor devolve apenas a origem autorizada; a cópia privada
// fica fora do localStorage e da outbox. Fila de upload virá na F7.8.
const localFs = createLocalFs();
const localFileStore = createLocalFileStore({ getUserId: () => currentUid, fs: localFs });
const filePicker = createFilePicker({ store: localFileStore, fs: localFs });
actions.chatAttachments = createAttachmentActions({
  picker: filePicker,
  validator: { validate: validateMedia },
  store: localFileStore,
  getUserId: () => currentUid,
  getChatId: () =>
    nav.current().params?.chatId ||
    [...nav.current().history].reverse().find(frame => frame.node === "chat")?.params?.chatId ||
    null,
  nav,
  onImported: async record => {
    await screens.chat?.refreshAttachments?.({ preserveScroll: true });
    await screens.chat?.refreshPinnedBar?.();
    await screens.chats?.refreshAppearance?.(record?.chatId);
  },
  onChanged: async change => {
    const chatId = change?.chatId;
    if (change?.type === "delete") {
      await actions.chatAppearance.clearAttachmentReference(chatId, change.attachmentId);
      await actions.attachmentsPins.unpin(chatId, change.attachmentId);
    }
    await screens.chat?.refreshAttachments?.({ preserveScroll: true });
    await screens.chat?.refreshAppearance?.();
    screens.chat?.refreshPinnedBar?.();
    await screens.chats?.refreshAppearance?.(chatId);
  },
});
actions.chatAppearance = createChatAppearanceActions({
  store: localFileStore,
  getUserId: () => currentUid,
  onChanged: () => {
    const chatId = nav.current().params?.chatId || null;
    screens.chat?.refreshAppearance?.();
    screens.chats?.refreshAppearance?.(chatId);
  },
  importImage: () => actions.chatAttachments.importSelected("image"),
});
actions.attachmentsPins = createAttachmentsPinActions({
  store: localFileStore,
  getUserId: () => currentUid,
  onChanged: () => {
    screens.chat?.refreshPinnedBar?.();
  },
});

function needsMigration() {
  return Boolean(
    currentUid &&
      !storage.isMigrationDone(currentUid) &&
      storage.hasPreAccountData()
  );
}

function createSyncEngine() {
  sync?.stop();

  const remote = auth.client ? createSupabaseRemote(auth.client) : null;
  sync = createSync({
    remote,
    storage,
    getUserId: () => currentUid,
    intervalMs: config.syncIntervalMs,
    // Dados vindos da nuvem não entram na outbox; apenas redesenham a tela.
    onApplied: () => screens.chat?.refreshFromSync?.(),
  });

  return sync;
}

function activateSession(session) {
  currentUid = session?.user?.id || null;
  storage.setNamespace(currentUid);
  createSyncEngine();
}

function restoreRecovery() {
  if (!currentUid || !storage.hasRecovery(currentUid)) return false;

  const recovery = storage.readRecovery(currentUid);
  if (!storage.restoreRecovery(currentUid)) {
    console.warn("Não foi possível restaurar as pendências da sessão anterior.");
    return false;
  }

  showToast(
    recovery?.conflicts.items.length
      ? "Pendências e conflitos restaurados"
      : "Alterações pendentes restauradas"
  );
  return true;
}

async function resolveMigration(choice) {
  if (!currentUid) throw new Error("Sessão não encontrada.");

  if (choice === "device" || choice === "merge") {
    // A cópia só é considerada adotada depois de relida e conferida. Se falhar,
    // a origem pré-conta permanece e a tela mostra o erro.
    if (!storage.adoptPreAccountData()) {
      throw new Error("Não foi possível gravar os dados do aparelho.");
    }

    if (choice === "merge") sync?.resetCursor();
    sync?.enqueueAll();
  } else {
    if (!storage.replaceAll(emptyData())) {
      throw new Error("Não foi possível preparar os dados da conta.");
    }
    storage.saveOutbox({});
    sync?.resetCursor();
  }

  // Só marca a migração como concluída depois que o destino foi gravado,
  // conferido e (quando aplicável) enfileirado para sincronização.
  storage.markMigrationDone(currentUid);

  // A decisão foi explícita: remove a cópia pré-contas para não oferecê-la
  // novamente a outra conta neste aparelho. O cache da conta já está gravado.
  storage.discardPreAccountData();
  restoreRecovery();
  sync?.start();
}

async function completeLogin(session) {
  activateSession(session);

  if (needsMigration()) {
    if (nav.current().screen === "auth") {
      nav.dispatch("needsMigration", {}, { resetHistory: true });
    }
    return;
  }

  restoreRecovery();
  sync?.start();

  if (nav.current().screen === "auth") {
    nav.dispatch("signedIn", {}, { resetHistory: true });
  }
}

async function logout({ discardPending = false } = {}) {
  const status = sync ? sync.getStatus() : { pending: 0, conflicts: 0 };
  sync?.stop();
  const uid = currentUid;

  // Preserva pendências e conflitos antes de apagar o cache. Se a preservação
  // falhar, mantém o cache ativo em vez de descartar dados silenciosamente.
  const shouldPreserve = Boolean(
    uid &&
      !discardPending &&
      (status.pending > 0 || status.conflicts > 0)
  );
  const preserved = shouldPreserve ? storage.saveRecovery(uid) : true;

  await auth.signOut();

  if (uid) {
    if (discardPending) {
      storage.clearRecovery(uid);
      if (status.pending > 0 || status.conflicts > 0) {
        showToast("Alterações descartadas");
      }
    }
    if (preserved) {
      storage.clearNamespace(uid);
      if (shouldPreserve) {
        showToast("Pendências guardadas para a próxima sessão");
      }
    } else {
      showToast("Não foi possível limpar o cache; as alterações foram mantidas.");
    }
  }

  actions.chatAttachments.revokeUrls?.();
  actions.chatAppearance.revokeUrls?.();
  screens.chats?.clearAppearanceUrls?.();
  currentUid = null;
  storage.setNamespace(null);
  sync = null;

  if (nav.current().screen !== "auth") {
    nav.dispatch("loggedOut", {}, { resetHistory: true });
  }
}

async function handleDeepLink(url) {
  if (nav.current().screen === "auth") screens.auth?.showConnecting();

  try {
    const session = await auth.handleUrl(url);
    if (session) await completeLogin(session);
  } catch (error) {
    if (nav.current().screen === "auth") screens.auth?.showError(error);
    else console.error("Falha ao concluir o login:", error);
  }
}

Object.assign(screens, {
  auth: authScreen({ auth }),
  migration: migrationScreen({
    storage,
    nav,
    getSync: () => sync,
    onResolve: resolveMigration,
  }),
  chats: chatsScreen({ storage, actions, nav }),
  chat: chatScreen({ storage, actions, nav }),
  profile: profileScreen({
    storage,
    actions,
    nav,
    ui,
    auth,
    getSync: () => sync,
    onLogout: logout,
  }),
});

Object.assign(overlays, createOverlays({ storage, actions, screens, ui, nav }));

ui.sidebar.bind({
  onProfile: () => nav.dispatch("openProfile"),
  onDismiss: () => nav.dispatch("dismiss"),
});

document.querySelector("#menu-btn").addEventListener("click", () => {
  nav.dispatch("openMenu");
});

document.querySelector("#header-back").addEventListener("click", () => {
  nav.dispatch("back");
});

document.querySelector("#new-chat-fab").addEventListener("click", () => {
  nav.dispatch("newChat");
});

async function bootstrap() {
  let session = null;

  try {
    session = await auth.restore();
  } catch (error) {
    console.error("Falha ao restaurar a sessão:", error);
  }

  if (session) {
    activateSession(session);

    if (needsMigration()) {
      nav.start({ initial: "migration" });
    } else {
      restoreRecovery();
      nav.start({ initial: "chats" });
      sync?.start();
    }
  } else {
    storage.setNamespace(null);
    nav.start({ initial: "auth" });
  }

  await auth.watchDeepLinks(handleDeepLink);

  const startUrls = await auth.getStartUrls();
  for (const url of startUrls) {
    await handleDeepLink(url);
  }
}

bootstrap();
