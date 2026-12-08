import { h } from "../core/dom.js";
import { COMMANDS } from "./reveal.js";

const SESSION = "portfolio";
const PROMPT_PROCESS = { $: null, ">": "psql" };
const DEPTH = { scale: 0.05, stoppedAt: 0.12, jobGap: 18 };
const STATE_LABEL = { running: "running", stopped: "stopped", behind: "stopped" };

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const windows = [];
let header = null;
let frame = null;
let active = false;

/**
 * Seções como janelas de terminal empilhadas: cada uma fica presa ao chegar ao fim e a seguinte sobe por cima; a de
 * baixo recua, esmaece e mostra a linha de job suspenso do shell, e volta à frente quando se rola para cima. A parte
 * encoberta é recortada em vez de tapada por um fundo, então a grade de pontos continua visível. Seções totalmente
 * encobertas voltam ao fluxo normal. Com movimento reduzido, nada disso é ativado.
 */
export function setup() {
  if (reducedMotion.matches) return;

  header = document.querySelector(".site-header");
  document.querySelectorAll("main > section[id]").forEach((section, index) => {
    if (section.id in COMMANDS) section.prepend(jobLine(section.id, index), windowBar(section.id, index));
    windows.push({ section, state: null, label: section.querySelector(".window-state") });
  });

  active = true;
  document.documentElement.classList.add("has-windows");
  reducedMotion.addEventListener("change", disable);

  const sizes = new ResizeObserver(() => {
    measure();
    schedule();
  });
  windows.forEach(({ section }) => sizes.observe(section));
  window.addEventListener("resize", measure);
  window.addEventListener("scroll", schedule, { passive: true });
  document.addEventListener("click", followAnchor);
}

/**
 * Rola até o início da seção `id`. Com as janelas ativas, usa a posição da seção no fluxo da página, porque a caixa
 * de uma seção presa não está onde a seção começa.
 */
export function scrollToSection(id) {
  const target = windows.find(({ section }) => section.id === id);
  if (!active || !target) {
    document.getElementById(id).scrollIntoView();
    return;
  }
  window.scrollTo({ top: flowTop(target) - header.offsetHeight });
}

function followAnchor(event) {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest('a[href^="#"]');
  const id = link?.getAttribute("href").slice(1);
  if (!active || !windows.some(({ section }) => section.id === id)) return;

  event.preventDefault();
  history.pushState(null, "", `#${id}`);
  scrollToSection(id);
}

function flowTop(target) {
  const start = document.querySelector("main").getBoundingClientRect().top + window.scrollY;
  return windows
    .slice(0, windows.indexOf(target))
    .reduce((top, { section }) => top + section.offsetHeight, start);
}

function windowBar(id, index) {
  return h(
    "div",
    { class: "window-bar", "aria-hidden": "true" },
    h(
      "div",
      { class: "wrap" },
      h("span", { class: "window-name" }, `[${SESSION}] ${index}:${id}`),
      h("span", { class: "window-state" }, STATE_LABEL.running)
    )
  );
}

function jobLine(id, number) {
  return h(
    "div",
    { class: "window-job", "aria-hidden": "true" },
    h("div", { class: "wrap" }, h("p", {}, h("span", {}, `[${number}]+  Stopped`), h("b", {}, processOf(id))))
  );
}

function processOf(id) {
  const [prompt, ...words] = COMMANDS[id].split(" ");
  return PROMPT_PROCESS[prompt] ?? words.join(" ");
}

function measure() {
  if (!active) return;
  const top = header.offsetHeight;
  for (const { section } of windows) {
    section.style.setProperty("--window-stick", `${Math.min(top, window.innerHeight - section.offsetHeight)}px`);
  }
}

function schedule() {
  if (active) frame ??= requestAnimationFrame(update);
}

function update() {
  frame = null;
  settleStates();
  const top = header.offsetHeight;
  const boxes = windows.map(({ section }) => ({ top: section.getBoundingClientRect().top, height: section.offsetHeight }));

  windows.forEach((win, index) => {
    const box = boxes[index];
    const nextTop = boxes[index + 1]?.top ?? Infinity;
    const covered = coverage(nextTop);
    const scale = 1 - covered * DEPTH.scale;
    const hidden = Math.max(0, box.height - (nextTop - box.top) / scale);

    win.section.style.setProperty("--window-covered", covered.toFixed(3));
    win.section.style.setProperty("--window-job-top", `${(Math.max(0, -box.top) + top + DEPTH.jobGap) / scale}px`);
    win.section.style.transform = covered > 0 ? `scale(${scale.toFixed(4)})` : "";
    win.section.style.clipPath = hidden > 0 ? `inset(0 0 ${hidden.toFixed(1)}px 0)` : "";
  });
}

function settleStates() {
  for (let index = windows.length - 1; index >= 0; index -= 1) {
    const nextTop = windows[index + 1]?.section.getBoundingClientRect().top ?? Infinity;
    setState(windows[index], stateOf(coverage(nextTop), nextTop));
  }
}

function coverage(nextTop) {
  return Math.min(1, Math.max(0, (window.innerHeight - nextTop) / window.innerHeight));
}

function stateOf(covered, nextTop) {
  if (nextTop <= 0) return "behind";
  if (covered > DEPTH.stoppedAt) return "stopped";
  return "running";
}

function setState(win, state) {
  if (win.state === state) return;
  win.state = state;
  win.section.dataset.window = state;
  if (win.label) win.label.textContent = STATE_LABEL[state];
}

function disable() {
  active = false;
  document.documentElement.classList.remove("has-windows");
  for (const { section } of windows) {
    section.removeAttribute("data-window");
    section.style.removeProperty("transform");
    section.style.removeProperty("clip-path");
  }
}
