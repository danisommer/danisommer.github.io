import { h } from "../core/dom.js";
import { mobileLayout } from "../core/layout.js";
import { readJSONPreference, saveJSONPreference } from "../core/storage.js";

const STORAGE_KEY = "portfolio-terminal-window";
const MIN_WIDTH = 260;
const MIN_HEIGHT = 150;
const ARROWS = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] };
const POSITIONED = ["left", "top", "width", "height", "padding-top", "padding-bottom"];

function clamp(value, min, max) {
  return Math.max(0, Math.min(max, Math.max(min, value)));
}

function loadLayout() {
  const saved = readJSONPreference(STORAGE_KEY);
  if (!Number.isFinite(saved?.x) || !Number.isFinite(saved.y)) return null;
  const layout = { x: saved.x, y: saved.y };
  if (Number.isFinite(saved.width) && saved.width > 0 && Number.isFinite(saved.height) && saved.height > 0) {
    layout.width = saved.width;
    layout.height = saved.height;
  }
  return layout;
}

/**
 * Move ou redimensiona a janela mantendo-a dentro da área visível.
 * Até 992px o terminal ocupa a tela inteira e não salva layout; com o teclado virtual aberto, a caixa continua cobrindo a
 * tela toda e só o conteúdo encolhe para a área visível, para a página nunca aparecer por trás.
 */
export function positionTerminal(dialog, handle) {
  const viewport = window.visualViewport;
  let layout = loadLayout();
  let drag = null;

  function fill() {
    const hidden = dialog.offsetHeight - viewport.offsetTop - viewport.height;
    dialog.style.paddingTop = viewport.offsetTop + "px";
    dialog.style.paddingBottom = Math.max(0, hidden) + "px";
  }

  function follow() {
    if (!viewport) return;
    viewport.addEventListener("resize", fill);
    viewport.addEventListener("scroll", fill);
    fill();
  }

  function unfollow() {
    viewport?.removeEventListener("resize", fill);
    viewport?.removeEventListener("scroll", fill);
  }

  function reset() {
    unfollow();
    for (const property of POSITIONED) dialog.style.removeProperty(property);
    fit();
  }

  function place(x, y) {
    dialog.style.left = clamp(x, 0, document.documentElement.clientWidth - dialog.offsetWidth) + "px";
    dialog.style.top = clamp(y, 0, window.innerHeight - dialog.offsetHeight) + "px";
  }

  function resize(width, height, maxWidth, maxHeight) {
    dialog.style.width = clamp(width, MIN_WIDTH, maxWidth) + "px";
    dialog.style.height = clamp(height, MIN_HEIGHT, maxHeight) + "px";
  }

  function fit() {
    if (!dialog.open) return;
    if (mobileLayout.matches) {
      follow();
      return;
    }
    if (!layout) return;
    if (layout.width !== undefined) resize(layout.width, layout.height, document.documentElement.clientWidth, window.innerHeight);
    place(layout.x, layout.y);
  }

  function remember(resized) {
    layout = { ...layout, x: dialog.offsetLeft, y: dialog.offsetTop };
    if (resized) {
      layout.width = dialog.offsetWidth;
      layout.height = dialog.offsetHeight;
    }
    saveJSONPreference(STORAGE_KEY, layout);
  }

  function bindDrag(target, operation) {
    target.addEventListener("pointerdown", (event) => {
      if (mobileLayout.matches || drag || event.button !== 0 || !event.isPrimary || event.target.closest("button")) return;
      if (operation !== "move") event.preventDefault();
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, rect: dialog.getBoundingClientRect(), changed: false };
      target.setPointerCapture(event.pointerId);
    });

    target.addEventListener("pointermove", (event) => {
      if (drag?.id !== event.pointerId || !target.hasPointerCapture(event.pointerId)) return;
      drag.changed = true;
      const { rect } = drag;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (operation === "move") {
        place(rect.left + dx, rect.top + dy);
      } else {
        const left = operation.includes("w") ? clamp(rect.left + dx, 0, rect.right - MIN_WIDTH) : rect.left;
        const right = operation.includes("e") ? clamp(rect.right + dx, rect.left + MIN_WIDTH, document.documentElement.clientWidth) : rect.right;
        const top = operation.includes("n") ? clamp(rect.top + dy, 0, rect.bottom - MIN_HEIGHT) : rect.top;
        const bottom = operation.includes("s") ? clamp(rect.bottom + dy, rect.top + MIN_HEIGHT, window.innerHeight) : rect.bottom;
        dialog.style.width = right - left + "px";
        dialog.style.height = bottom - top + "px";
        place(left, top);
      }
    });
    target.addEventListener("lostpointercapture", () => {
      if (drag?.changed && dialog.open) remember(operation !== "move");
      drag = null;
    });
  }

  bindDrag(handle, "move");
  for (const side of ["n", "s", "e", "w", "nw", "ne", "sw", "se"]) {
    const grip = h("span", { class: "palette-grip " + side, "aria-hidden": "true" });
    dialog.append(grip);
    bindDrag(grip, side);
  }

  handle.addEventListener("keydown", (event) => {
    if (mobileLayout.matches || event.target !== handle || !Object.hasOwn(ARROWS, event.key)) return;
    event.preventDefault();
    const { offsetLeft: x, offsetTop: y, offsetWidth: width, offsetHeight: height } = dialog;
    const [dx, dy] = ARROWS[event.key];
    if (event.shiftKey) {
      resize(width + dx, height + dy, document.documentElement.clientWidth, window.innerHeight);
      place(x, y);
    } else {
      place(x + dx, y + dy);
    }
    remember(event.shiftKey);
  });
  window.addEventListener("resize", fit);
  mobileLayout.addEventListener("change", reset);
  dialog.addEventListener("close", unfollow);
  return fit;
}
