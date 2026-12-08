import { h } from "../core/dom.js";
import { label } from "../core/i18n.js";
import { readPreference, savePreference } from "../core/storage.js";
import { formatEntry, onRecord } from "../core/visit.js";

const STORAGE_KEY = "visitLog";
const STATES = ["open", "collapsed", "closed"];
const LINES = 5;
const ENTER = [{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }];
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const panel = { root: null, toggle: null, close: null, note: null, state: "open" };

/**
 * Painel no canto inferior com os últimos eventos reais desta visita (rolagem, projeto aberto, tema, idioma, filtro
 * de competência, currículo). Nada sai da página; só a escolha aberto/recolhido/fechado fica salva. Começa
 * recolhido (no desktop, mostrando só o último evento), para não cobrir o conteúdo.
 */
export function setup() {
  const saved = readPreference(STORAGE_KEY);
  const rows = Array.from({ length: LINES }, () => h("li", {}));
  const lines = h("ol", { class: "visit-log-lines", "aria-hidden": "true" }, rows);
  const entries = [];

  const latest = h("span", { class: "visit-log-latest", "aria-hidden": "true" });
  panel.toggle = h(
    "button",
    { type: "button", class: "visit-log-toggle", "aria-controls": "visit-log-body" },
    h("span", { class: "visit-log-dot", "aria-hidden": "true" }),
    "visit.log",
    latest
  );
  panel.close = h("button", { type: "button", class: "visit-log-close" }, h("span", { "aria-hidden": "true" }, "×"));
  panel.note = h("p", { class: "visit-log-note" });
  panel.root = h(
    "aside",
    { class: "visit-log" },
    h("div", { class: "visit-log-bar" }, panel.toggle, panel.close),
    h("div", { class: "visit-log-body", id: "visit-log-body" }, lines, panel.note)
  );

  panel.toggle.addEventListener("click", () => setState(panel.state === "open" ? "collapsed" : "open"));
  panel.close.addEventListener("click", () => setState("closed"));
  document.body.append(panel.root);
  applyState(STATES.includes(saved) ? saved : "collapsed");

  onRecord((entry) => {
    entries.push(formatEntry(entry));
    latest.textContent = entries.at(-1);
    if (entries.length > LINES) entries.shift();
    rows.forEach((row, index) => {
      row.textContent = entries[index] ?? "";
      row.classList.toggle("is-latest", index === entries.length - 1);
    });
    if (!reducedMotion.matches) rows[entries.length - 1].animate(ENTER, { duration: 300, easing: "ease-out" });
  });
}

export function render() {
  panel.root.setAttribute("aria-label", label("log.label"));
  panel.close.setAttribute("aria-label", label("log.close"));
  panel.note.textContent = label("log.note");
}

/** Reabre o painel (comando "log" da linha de comando). */
export function showVisitLog() {
  setState("open");
}

function setState(next) {
  applyState(next);
  savePreference(STORAGE_KEY, next);
}

function applyState(next) {
  panel.state = next;
  panel.root.dataset.state = next;
  panel.root.hidden = next === "closed";
  panel.toggle.setAttribute("aria-expanded", String(next === "open"));
}
