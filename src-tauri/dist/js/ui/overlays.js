import { createOverlayController } from "./overlayController.js";
import { chatOverlays } from "./overlays/chats.js";
import { noteOverlays } from "./overlays/notes.js";
import { sidebarOverlay } from "./overlays/sidebar.js";

// Agrega os fluxos de overlay sobre um controlador genérico. Nenhum fluxo
// conhece sincronização ou persistência além das `actions` recebidas.
export function createOverlays({ storage, actions, ui, nav }) {
  const overlays = createOverlayController({ ui, nav });

  return {
    sidebar: sidebarOverlay({ ui }),
    ...chatOverlays({ storage, actions, nav, overlays }),
    ...noteOverlays({ storage, actions, nav, overlays }),
  };
}
