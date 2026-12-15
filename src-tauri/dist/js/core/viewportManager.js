// Acompanha o viewport visual do Android/WebView e expõe suas medidas como
// variáveis CSS. Com o teclado aberto o navegador pode deslocar a janela visual
// em relação à janela de layout; sem isso o cabeçalho fixado em `top: 0` sai
// da área visível. Nenhuma operação de dados acontece aqui.

export function createViewportManager() {
  const root = document.documentElement;
  const properties = [
    "--vv-top",
    "--vv-left",
    "--vv-height",
    "--vv-width",
  ];
  let active = false;

  function clear() {
    properties.forEach(name => root.style.removeProperty(name));
  }

  function update() {
    const vv = window.visualViewport;
    if (!vv) {
      clear();
      return;
    }
    root.style.setProperty("--vv-top", `${Math.round(vv.offsetTop)}px`);
    root.style.setProperty("--vv-left", `${Math.round(vv.offsetLeft)}px`);
    root.style.setProperty("--vv-height", `${Math.round(vv.height)}px`);
    root.style.setProperty("--vv-width", `${Math.round(vv.width)}px`);
  }

  function start() {
    if (active) return;
    active = true;
    window.visualViewport?.addEventListener("resize", update);
    window.visualViewport?.addEventListener("scroll", update);
    update();
  }

  function stop() {
    if (!active) return;
    active = false;
    window.visualViewport?.removeEventListener("resize", update);
    window.visualViewport?.removeEventListener("scroll", update);
    clear();
  }

  return { start, stop, update };
}
