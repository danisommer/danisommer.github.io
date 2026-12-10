import { h } from "../core/dom.js";
import { COMMANDS } from "./reveal.js";

const SESSION = "portfolio";
const PROMPT_PROCESS = { $: null, ">": "psql" };
const DEPTH = { fade: 0.7, stoppedAt: 0.12, jobGap: 18 };
const DWELL = { share: 0.3, fade: 0.25, scale: 0.035 };
const STATE_LABEL = { running: "running", stopped: "stopped", behind: "stopped" };

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const windows = [];
let header = null;
let frame = null;
let active = false;

/**
 * Seções como janelas de terminal empilhadas: cada uma fica presa quando o fim do conteúdo chega ao pé da tela (as
 * curtas ficam presas embaixo, com a anterior visível acima). Antes da seguinte subir, há uma folga de rolagem
 * (`DWELL.share` da altura da tela, um espaço invisível no fim da seção) em que nada sobe: a janela presa só se
 * afasta e escurece. Depois a seguinte, opaca, sobe por cima; a de baixo esmaece e mostra a linha de job suspenso
 * do shell, e volta à frente quando se rola para cima. Seções totalmente encobertas voltam ao fluxo normal. Com
 * movimento reduzido, nada disso é ativado.
 */
export function setup() {
  if (reducedMotion.matches) return;

  header = document.querySelector(".site-header");
  document.querySelectorAll("main > section[id]").forEach((section, index) => {
    if (section.id in COMMANDS) section.prepend(jobLine(section.id, index), windowBar(section.id, index));
    windows.push({
      section,
      state: null,
      label: section.querySelector(".window-state"),
      job: section.querySelector(":scope > .window-job"),
      faded: section.querySelectorAll(":scope > :is(.wrap, .window-bar)"),
      content: section.querySelectorAll(":scope > .wrap"),
      dwell: 0,
    });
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
 * de uma seção presa não está onde a seção começa; uma seção curta para no ponto em que fica presa.
 */
export function scrollToSection(id) {
  const target = windows.find(({ section }) => section.id === id);
  if (!active || !target) {
    document.getElementById(id).scrollIntoView();
    return;
  }
  const top = flowTop(target);
  const contentHeight = target.section.offsetHeight - target.dwell;
  window.scrollTo({ top: Math.min(top - header.offsetHeight, top + contentHeight - window.innerHeight) });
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
  const dwell = Math.round(window.innerHeight * DWELL.share);
  windows.forEach((win, index) => {
    win.dwell = index < windows.length - 1 ? dwell : 0;
    win.section.style.setProperty("--window-dwell", `${win.dwell}px`);
  });
  for (const { section, dwell: space } of windows) {
    section.style.setProperty("--window-stick", `${window.innerHeight - (section.offsetHeight - space)}px`);
  }
}

function schedule() {
  if (active) frame ??= requestAnimationFrame(update);
}

function update() {
  frame = null;
  settleStates();
  const top = header.offsetHeight;
  const tops = windows.map(({ section }) => section.getBoundingClientRect().top);

  windows.forEach((win, index) => {
    const nextTop = tops[index + 1] ?? Infinity;
    const covered = coverage(nextTop);
    const receded = recession(nextTop, win.dwell);
    const dim = receded * DWELL.fade + covered * (DEPTH.fade - DWELL.fade);
    const opacity = dim > 0 ? (1 - dim).toFixed(3) : "";

    win.faded.forEach((element) => {
      element.style.opacity = opacity;
    });
    win.content.forEach((element) => recede(element, receded, tops[index]));
    if (win.job) win.job.style.transform = `translateY(${Math.max(0, -tops[index]) + top + DEPTH.jobGap}px)`;
  });
}

function recession(nextTop, dwell) {
  if (dwell === 0) return 0;
  return Math.min(1, Math.max(0, (window.innerHeight + dwell - nextTop) / dwell));
}

function recede(element, amount, sectionTop) {
  if (amount === 0) {
    element.style.removeProperty("transform");
    element.style.removeProperty("transform-origin");
    return;
  }
  const centerY = Math.max(0, window.innerHeight / 2 - sectionTop - element.offsetTop);
  element.style.transformOrigin = `50% ${Math.round(centerY)}px`;
  element.style.transform = `scale(${(1 - DWELL.scale * amount).toFixed(4)})`;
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
  for (const { section, job, faded, content } of windows) {
    section.removeAttribute("data-window");
    section.style.removeProperty("--window-dwell");
    section.style.removeProperty("--window-stick");
    job?.style.removeProperty("transform");
    faded.forEach((element) => element.style.removeProperty("opacity"));
    content.forEach((element) => recede(element, 0, 0));
  }
}
