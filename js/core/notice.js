import { appearance, onAppearanceChange } from "./appearance.js";
import { label } from "./i18n.js";

const VISIBLE_MS = 5000;
const region = document.querySelector("[data-notice]");
let timer = null;

/** Mostra `text` no aviso do site (role="status", lido por leitores de tela) por alguns segundos; um aviso novo substitui o anterior. */
export function notify(text) {
  clearTimeout(timer);
  region.textContent = text;
  timer = setTimeout(() => {
    region.textContent = "";
  }, VISIBLE_MS);
}

/** Avisa a entrada e a saída do modo Matrix, por qualquer caminho; o modo restaurado ao recarregar a página não gera aviso. */
export function initNotices() {
  let active = appearance().matrix.active;
  onAppearanceChange(({ matrix }) => {
    if (matrix.active === active) return;
    active = matrix.active;
    notify(label(active ? "appearance.matrix.on" : "appearance.matrix.off"));
  });
}
