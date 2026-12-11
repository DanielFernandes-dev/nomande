export function sidebarOverlay({ ui, nav }) {
  return {
    onEnter() {
      ui.sidebar.open();
    },
    onExit() {
      ui.sidebar.close();
    },
  };
}
