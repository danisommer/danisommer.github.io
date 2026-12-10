import { savePreference } from "./storage.js";
import { record } from "./visit.js";

const STORAGE_KEY = "theme";
export const THEMES = ["dark", "light"];
const SPREAD = { duration: 750, easing: "cubic-bezier(0.3, 0.1, 0.7, 0.9)" };
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

/**
 * Liga os botões [data-theme-toggle]. O tema inicial já foi aplicado pelo script do <head>:
 * o escuro é o padrão do site; o claro vale quando o visitante o escolhe (e fica salvo).
 */
export function initTheme() {
  for (const button of document.querySelectorAll("[data-theme-toggle]")) {
    button.addEventListener("click", () => setTheme(currentTheme() === "dark" ? "light" : "dark", button));
  }

  syncToggles();
}

/**
 * Aplica e salva o tema ("dark" ou "light"). Com View Transitions, o novo tema se espalha em círculo a partir de
 * `origin` (ou do botão de tema visível); sem elas, ou com movimento reduzido, a troca é imediata.
 */
export function setTheme(next, origin = visibleToggle()) {
  if (!THEMES.includes(next)) throw new Error(`Tema não suportado: ${next}`);
  if (next === currentTheme()) return;

  const apply = () => {
    document.documentElement.dataset.theme = next;
    syncToggles();
  };

  savePreference(STORAGE_KEY, next);
  record("theme.change", { value: next });
  if (!document.startViewTransition || reducedMotion.matches) {
    apply();
    return;
  }
  spread(apply, origin);
}

function spread(apply, origin) {
  const root = document.documentElement;
  const box = origin?.getBoundingClientRect();
  const x = box ? box.left + box.width / 2 : window.innerWidth / 2;
  const y = box ? box.top + box.height / 2 : 0;
  const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));

  root.classList.add("is-theme-switching", "is-theme-capturing");
  const transition = document.startViewTransition(() => {
    root.classList.remove("is-theme-capturing");
    apply();
  });
  transition.ready.then(() =>
    root.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { ...SPREAD, pseudoElement: "::view-transition-new(root)" }
    )
  );
  transition.finished.finally(() => root.classList.remove("is-theme-switching"));
}

function visibleToggle() {
  return [...document.querySelectorAll("[data-theme-toggle]")].find((button) => button.offsetParent !== null) ?? null;
}

function currentTheme() {
  return document.documentElement.dataset.theme;
}

function syncToggles() {
  const isDark = currentTheme() === "dark";

  for (const button of document.querySelectorAll("[data-theme-toggle]")) {
    button.setAttribute("aria-pressed", String(isDark));
  }
}
