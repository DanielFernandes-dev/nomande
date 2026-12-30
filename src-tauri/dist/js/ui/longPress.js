const LONG_PRESS_MS = 500;
const LONG_PRESS_MOVE_TOLERANCE = 10;

export function attachLongPress(el, onLongPress, { allowButtons = false } = {}) {
  let timer = null;
  let startX = 0;
  let startY = 0;
  let suppressClick = false;
  let suppressTimer = null;

  const cancel = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    el.classList.remove("pressing");
  };

  el.addEventListener("pointerdown", event => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (!allowButtons && event.target.closest("button, input, textarea, a")) return;

    cancel();
    startX = event.clientX;
    startY = event.clientY;
    el.classList.add("pressing");

    timer = setTimeout(() => {
      timer = null;
      el.classList.remove("pressing");
      suppressClick = true;
      if (suppressTimer) clearTimeout(suppressTimer);
      suppressTimer = setTimeout(() => {
        suppressClick = false;
      }, 800);
      onLongPress();
    }, LONG_PRESS_MS);
  });

  el.addEventListener("pointermove", event => {
    if (!timer) return;
    if (Math.abs(event.clientX - startX) > LONG_PRESS_MOVE_TOLERANCE ||
        Math.abs(event.clientY - startY) > LONG_PRESS_MOVE_TOLERANCE) {
      cancel();
    }
  });

  ["pointerup", "pointercancel", "pointerleave"].forEach(type => {
    el.addEventListener(type, cancel);
  });

  el.addEventListener("click", event => {
    if (suppressClick) {
      event.preventDefault();
      event.stopPropagation();
      suppressClick = false;
    }
  }, true);

  el.addEventListener("contextmenu", event => event.preventDefault());
}
