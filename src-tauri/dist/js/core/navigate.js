function validateFlow(flow) {
  if (!flow || !flow.initial || !flow.nodes || !flow.nodes[flow.initial]) {
    throw new Error("appFlow inválido: nó inicial ausente.");
  }

  Object.entries(flow.nodes).forEach(([name, node]) => {
    if (node.type !== "screen" && node.type !== "overlay") {
      throw new Error(`appFlow inválido: nó "${name}" sem tipo screen/overlay.`);
    }

    Object.entries(node.on || {}).forEach(([event, target]) => {
      if (!flow.nodes[target]) {
        throw new Error(`appFlow inválido: "${name}.${event}" aponta para nó inexistente "${target}".`);
      }
    });

    if (node.type === "overlay" && !flow.nodes[node.parent]) {
      throw new Error(`appFlow inválido: overlay "${name}" tem pai inexistente "${node.parent}".`);
    }
  });
}

function stateFor(kind, node, params) {
  return { __nomande: true, kind, node, params: params || {} };
}

export function createNavigator({ flow, screens, overlays, chrome, applyChrome }) {
  validateFlow(flow);

  let currentScreen = null;
  let currentParams = {};
  let currentOverlay = null;
  let pending = null;
  let starting = true;
  const screenHistory = [];

  const getNode = name => flow.nodes[name];
  const getScreen = name => screens[name];
  const getOverlay = name => overlays[name];

  function callScreenEnter(name, params, meta = {}) {
    const screen = getScreen(name);
    if (!screen) throw new Error(`Tela "${name}" não foi registrada.`);
    screen.onEnter(params || {}, meta);
  }

  function callScreenExit(name) {
    const screen = getScreen(name);
    if (screen && screen.onExit) screen.onExit();
  }

  function callOverlayEnter(name, params) {
    const overlay = getOverlay(name);
    if (!overlay) throw new Error(`Overlay "${name}" não foi registrado.`);
    overlay.onEnter(params || {});
  }

  function callOverlayExit(name) {
    const overlay = getOverlay(name);
    if (overlay && overlay.onExit) overlay.onExit();
  }

  function closeOverlayNow() {
    if (!currentOverlay) return;
    const name = currentOverlay;
    currentOverlay = null;
    callOverlayExit(name);
  }

  function applyScreenChrome(name) {
    const node = getNode(name);
    if (applyChrome) applyChrome(node.chrome || {});
  }

  function enterScreen(name, params, { push = true, reenter = false } = {}) {
    const node = getNode(name);
    if (!node || node.type !== "screen") {
      throw new Error(`Destino "${name}" não é uma tela.`);
    }

    if (currentScreen && (currentScreen !== name || reenter)) {
      callScreenExit(currentScreen);
    }

    if (currentScreen !== name) {
      screenHistory.push({ node: name, params: params || {} });
    } else if (screenHistory.length === 0) {
      screenHistory.push({ node: name, params: params || {} });
    }

    currentScreen = name;
    currentParams = params || {};
    applyScreenChrome(name);
    callScreenEnter(name, currentParams, { reenter });

    if (push && !starting) {
      history.pushState(stateFor("screen", name, currentParams), "");
    }
  }

  function previousScreen() {
    return screenHistory.length > 1 ? screenHistory[screenHistory.length - 2] : null;
  }

  function replaceOverlay(name, params, { push = true } = {}) {
    const node = getNode(name);
    if (!node || node.type !== "overlay") {
      throw new Error(`Destino "${name}" não é um overlay.`);
    }

    if (currentOverlay) {
      const previous = currentOverlay;
      currentOverlay = null;
      callOverlayExit(previous);
    }

    currentOverlay = name;
    callOverlayEnter(name, params || {});

    if (push) {
      history.replaceState(stateFor("overlay", name, params || {}), "");
    }
  }

  function openOverlay(name, params) {
    const node = getNode(name);
    if (!node || node.type !== "overlay") {
      throw new Error(`Destino "${name}" não é um overlay.`);
    }
    if (currentOverlay) {
      return replaceOverlay(name, params);
    }

    currentOverlay = name;
    callOverlayEnter(name, params || {});
    history.pushState(stateFor("overlay", name, params || {}), "");
  }

  function dispatch(event, params = {}) {
    const sourceName = currentOverlay || currentScreen;
    const source = getNode(sourceName);
    const targetName = source && source.on ? source.on[event] : null;

    if (!targetName) {
      throw new Error(`Transição "${event}" não declarada a partir de "${sourceName}".`);
    }

    const target = getNode(targetName);

    if (target.type === "overlay") {
      if (currentOverlay) {
        replaceOverlay(targetName, params);
      } else {
        openOverlay(targetName, params);
      }
      return;
    }

    if (currentOverlay) {
      pending = {
        type: "overlay-to-screen",
        target: targetName,
        params,
        event,
        reenter: targetName === currentScreen && event !== "dismiss",
      };
      history.back();
      return;
    }

    if (targetName === currentScreen) {
      enterScreen(targetName, params, { push: false, reenter: true });
      return;
    }

    const previous = previousScreen();
    if (previous && previous.node === targetName) {
      pending = { type: "screen-back", target: targetName, params };
      history.back();
      return;
    }

    enterScreen(targetName, params, { push: true });
  }

  function restoreScreen(name, params) {
    if (!getScreen(name)) throw new Error(`Tela "${name}" não foi registrada.`);
    if (currentScreen && currentScreen !== name) callScreenExit(currentScreen);

    const index = screenHistory.map(frame => frame.node).lastIndexOf(name);
    if (index >= 0) screenHistory.splice(index + 1);
    else screenHistory.push({ node: name, params: params || {} });

    currentScreen = name;
    currentParams = params || {};
    applyScreenChrome(name);
    callScreenEnter(name, currentParams, { reenter: false, fromHistory: true });
  }

  function handlePopState(event) {
    if (pending) {
      const action = pending;
      pending = null;

      if (action.type === "overlay-to-screen") {
        closeOverlayNow();

        if (action.target === currentScreen) {
          if (action.reenter) {
            enterScreen(action.target, action.params, { push: false, reenter: true });
          }
          return;
        }

        enterScreen(action.target, action.params, { push: true });
        return;
      }

      if (action.type === "screen-back") {
        const target = action.target;
        const index = screenHistory.map(frame => frame.node).lastIndexOf(target);
        if (currentScreen && currentScreen !== target) callScreenExit(currentScreen);
        if (index >= 0) screenHistory.splice(index + 1);
        currentScreen = target;
        currentParams = action.params || {};
        applyScreenChrome(target);
        callScreenEnter(target, currentParams, { reenter: false, fromHistory: true });
        return;
      }
    }

    const state = event.state;
    if (!state || !state.__nomande) return;

    if (state.kind === "overlay") {
      if (currentOverlay) closeOverlayNow();
      if (state.node !== currentOverlay) {
        currentOverlay = state.node;
        callOverlayEnter(state.node, state.params || {});
      }
      return;
    }

    if (state.kind === "screen") {
      if (currentOverlay) closeOverlayNow();
      restoreScreen(state.node, state.params || {});
    }
  }

  window.addEventListener("popstate", handlePopState);

  return {
    start(params = {}) {
      const initial = flow.initial;
      screenHistory.push({ node: initial, params });
      currentScreen = initial;
      currentParams = params;
      applyScreenChrome(initial);
      callScreenEnter(initial, params, { initial: true });
      history.replaceState(stateFor("screen", initial, params), "");
      starting = false;
    },

    dispatch,

    openOverlay,

    replaceOverlay,

    closeOverlay() {
      if (!currentOverlay) return;
      if (history.state && history.state.__nomande) history.back();
      else closeOverlayNow();
    },

    back() {
      if (pending) return;
      if (history.state && history.state.__nomande) {
        history.back();
      }
    },

    current() {
      return {
        screen: currentScreen,
        params: currentParams,
        overlay: currentOverlay,
        history: screenHistory.map(frame => ({ ...frame })),
      };
    },
  };
}
