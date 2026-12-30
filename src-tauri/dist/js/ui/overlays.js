import { createOverlayController } from "./overlayController.js";
import { chatOverlays } from "./overlays/chats.js";
import { noteOverlays } from "./overlays/notes.js";
import { pinOverlays } from "./overlays/pins.js";
import { shareOverlays } from "./overlays/share.js";
import { attachmentOverlays } from "./overlays/attachments.js";
import { attachmentViewerOverlay } from "./overlays/attachmentViewer.js";
import { attachmentActionOverlays } from "./overlays/attachmentActions.js";
import { appearanceOverlays } from "./overlays/appearance.js";
import { sidebarOverlay } from "./overlays/sidebar.js";

// Agrega os fluxos de overlay sobre um controlador genérico. Nenhum fluxo
// conhece sincronização ou persistência além das `actions` recebidas.
export function createOverlays({ storage, actions, screens, ui, nav }) {
  const overlays = createOverlayController({ ui, nav });

  return {
    sidebar: sidebarOverlay({ ui }),
    ...chatOverlays({ storage, actions, nav, overlays }),
    ...noteOverlays({ storage, actions, nav, overlays }),
    ...shareOverlays({ storage, actions, screens, ui, nav, overlays }),
    ...attachmentOverlays({ actions, nav, overlays, screens }),
    ...attachmentViewerOverlay({ actions, nav }),
    ...attachmentActionOverlays({ actions, nav, overlays }),
    ...appearanceOverlays({ storage, actions, ui, nav, overlays }),
    ...pinOverlays({ storage, actions, screens, nav, overlays }),
  };
}
