import { appearance, onAppearanceChange, setTheme } from "./appearance.js";

/** Tempo e curva (pontos de controle de um `cubic-bezier`) do círculo em que uma troca de aparência se espalha. */
export const SPREAD = Object.freeze({ duration: 750, curve: Object.freeze([0.3, 0.1, 0.7, 0.9]) });
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

let fadeId = 0;

/**
 * Liga os botões [data-theme-toggle] e reflete a aparência na raiz do documento: `data-theme`, `data-color` e
 * `data-matrix` (modo Matrix ativo), que escolhem os tokens de css/tokens.css. O script do <head> já aplicou o que estava salvo antes da primeira pintura (o
 * tema escuro e a cor automática são os padrões); daqui em diante a raiz segue appearance.js. Com View Transitions, um
 * novo tema se espalha em círculo a partir do botão usado (ou do botão de tema visível), já com a aparência que estiver
 * valendo quando a transição acontecer; sem elas, ou com movimento reduzido, a troca é imediata. Uma troca só de cor
 * (ou de modo Matrix) passa as cores de todos os elementos de uma para a outra em `--color-fade-duration`, a mesma
 * duração da cortina do retrato; o fundo de pontos troca na onda que sai de onde a troca foi pedida (dot-field.js), ou
 * na hora, sem origem. Com movimento reduzido, a troca é imediata.
 */
export function initTheme() {
  for (const button of document.querySelectorAll("[data-theme-toggle]")) {
    button.addEventListener("click", () => setTheme(appearance().theme === "dark" ? "light" : "dark", { origin: button }));
  }
  onAppearanceChange((state, changed, { origin }) => {
    if (changed.has("theme")) spread(applyRoot, origin ?? visibleToggle());
    else if (changed.has("color") || changed.has("matrix")) fade(applyRoot);
  });

  applyRoot();
}

function fade(apply) {
  if (reducedMotion.matches) {
    apply();
    return;
  }

  const root = document.documentElement;
  const id = ++fadeId;
  root.classList.add("is-color-switching");
  apply();
  const transitions = document.getAnimations().filter((animation) => animation instanceof CSSTransition);
  Promise.allSettled(transitions.map((transition) => transition.finished)).then(() => {
    if (id === fadeId) root.classList.remove("is-color-switching");
  });
}

function applyRoot() {
  const { theme, color, matrix } = appearance();
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.color = color;
  root.toggleAttribute("data-matrix", matrix.active);
  syncToggles();
}

function spread(apply, origin) {
  if (!document.startViewTransition || reducedMotion.matches) {
    apply();
    return;
  }

  const root = document.documentElement;
  const { x, y, radius } = spreadCircle(origin) ?? spreadCircle(null);

  root.classList.add("is-theme-switching", "is-theme-capturing");
  const transition = document.startViewTransition(() => {
    root.classList.remove("is-theme-capturing");
    apply();
  });
  transition.ready.then(() =>
    root.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { duration: SPREAD.duration, easing: `cubic-bezier(${SPREAD.curve.join(", ")})`, pseudoElement: "::view-transition-new(root)" }
    )
  );
  transition.finished.finally(() => root.classList.remove("is-theme-switching"));
}

/**
 * Centro e raio final do círculo que se espalha a partir de `origin` até cobrir a janela: do centro do elemento, ou do
 * meio do topo da janela com `origin` null. Devolve null para um elemento que não está na tela (sem caixa).
 */
export function spreadCircle(origin) {
  const box = origin?.getBoundingClientRect();
  if (box && box.width === 0 && box.height === 0) return null;
  const x = box ? box.left + box.width / 2 : window.innerWidth / 2;
  const y = box ? box.top + box.height / 2 : 0;
  return { x, y, radius: Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y)) };
}

function visibleToggle() {
  return [...document.querySelectorAll("[data-theme-toggle]")].find((button) => button.offsetParent !== null) ?? null;
}

function syncToggles() {
  const isDark = document.documentElement.dataset.theme === "dark";

  for (const button of document.querySelectorAll("[data-theme-toggle]")) {
    button.setAttribute("aria-pressed", String(isDark));
  }
}
