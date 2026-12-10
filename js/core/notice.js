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

/**
 * Avisa a entrada e a saída do modo Matrix, por qualquer caminho; quando a saída veio de uma troca de tema, cor ou efeito,
 * o aviso diz qual foi. O modo restaurado ao recarregar a página não gera aviso.
 */
export function initNotices() {
  let active = appearance().matrix.active;
  onAppearanceChange((state, changed, { matrixLeftBy }) => {
    if (state.matrix.active === active) return;
    active = state.matrix.active;
    notify(matrixNotice(state, matrixLeftBy));
  });
}

function matrixNotice(state, cause) {
  if (state.matrix.active) return label("appearance.matrix.on");
  if (!cause) return label("appearance.matrix.off");
  const name = label(`appearance.${cause}s.${state[cause]}`);
  return label("appearance.matrix.offBy", { change: label(`appearance.changed.${cause}`, { name }) });
}
