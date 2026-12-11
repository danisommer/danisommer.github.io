import { appearance, onAppearanceChange } from "./appearance.js";
import { decodeNodes } from "./decode.js";
import { label } from "./i18n.js";
import { mobileLayout } from "./layout.js";

const VISIBLE_MS = 5000;
const visible = document.querySelector("[data-notice]");
const status = document.querySelector("[data-notice-status]");
let current = null;
let timer = null;

/**
 * Mostra o aviso do site por alguns segundos, com o texto de `text()` se decodificando; um aviso novo substitui o
 * anterior. O texto vai também para uma região `role="status"` escondida, lida por leitores de tela sem o efeito.
 */
export function notify(text) {
  clearTimeout(timer);
  current = text;
  status.textContent = text();
  visible.textContent = text();
  decodeNodes([...visible.childNodes]);
  timer = setTimeout(() => {
    current = null;
    status.textContent = "";
    visible.textContent = "";
  }, VISIBLE_MS);
}

/** Refaz o aviso aberto no idioma atual; chamado a cada troca de idioma, antes de a página decodificar o que mudou. */
export function renderNotice() {
  if (current) visible.textContent = current();
}

/**
 * Avisa a entrada e a saída do modo Matrix, por qualquer caminho, e a volta das preferências ao padrão; quando a saída do
 * modo veio de uma troca, o aviso diz qual foi. O modo restaurado ao recarregar a página não gera aviso.
 */
export function initNotices() {
  let active = appearance().matrix.active;
  onAppearanceChange((state, changed, { matrixLeftBy, reset }) => {
    if (state.matrix.active !== active) {
      active = state.matrix.active;
      notify(() => matrixNotice(state, matrixLeftBy));
    } else if (reset) {
      notify(() => label("appearance.reset.done"));
    }
  });
}

function matrixNotice(state, cause) {
  if (state.matrix.active) return label(mobileLayout.matches ? "appearance.matrix.onMobile" : "appearance.matrix.on");
  if (!cause) return label("appearance.matrix.off");
  return label("appearance.matrix.offBy", { change: changeText(state, cause) });
}

function changeText(state, cause) {
  if (cause === "reset") return label("appearance.reset.done");
  return label(`appearance.changed.${cause}`, { name: label(`appearance.${cause}s.${state[cause]}`) });
}
