import { createStorage } from "./core/storage.js";
import { createNavigator } from "./core/navigate.js";
import { appFlow } from "./flows/appFlow.js";
import { applyChrome } from "./ui/chrome.js";
import { createModal } from "./ui/modal.js";
import { createActionSheet } from "./ui/actionSheet.js";
import { createSidebar } from "./ui/sidebar.js";
import { createChatActions } from "./actions/chats.js";
import { createMessageActions } from "./actions/messages.js";
import { createTagActions } from "./actions/tags.js";
import { createBackupActions } from "./actions/backup.js";
import { chatsScreen } from "./screens/chatsScreen.js";
import { chatScreen } from "./screens/chatScreen.js";
import { profileScreen } from "./screens/profileScreen.js";
import { createOverlays } from "./ui/overlays.js";

const storage = createStorage();
const actions = {
  chats: createChatActions(storage),
  messages: createMessageActions(storage),
  tags: createTagActions(storage),
  backup: createBackupActions(storage),
};

const ui = {
  modal: createModal(),
  actionSheet: createActionSheet(),
  sidebar: createSidebar(),
};

const screens = {};
const overlays = {};

const nav = createNavigator({
  flow: appFlow,
  screens,
  overlays,
  applyChrome,
});

Object.assign(screens, {
  chats: chatsScreen({ storage, nav }),
  chat: chatScreen({ storage, actions, nav }),
  profile: profileScreen({ storage, actions, nav }),
});

Object.assign(overlays, createOverlays({ storage, actions, ui, nav }));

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

nav.start();
