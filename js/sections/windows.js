import { h } from "../core/dom.js";
import { COMMANDS } from "./reveal.js";

const SESSION = "portfolio";
const PROMPT_PROCESS = { $: null, ">": "psql" };
const DEPTH = { fade: 0.8, stoppedAt: 0.12, jobGap: 18 };
const DWELL = { hold: 0.55, gap: 0.08, fade: 0.4, scale: 0.09, settle: 0.55 };
const STATE_LABEL = { running: "running", stopped: "stopped", behind: "stopped" };

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const windows = [];
let header = null;
let frame = null;
let active = false;

/**
 * Seções como janelas de terminal empilhadas: as altas ficam presas quando o fim do conteúdo, mais um respiro de
 * `DWELL.gap` da altura da tela, chega ao pé da tela; as curtas ficam presas no topo, logo abaixo do cabeçalho, então
 * cada janela presa cobre todas as anteriores e no máximo duas aparecem ao mesmo tempo. Depois de presa, há uma folga
 * de rolagem (`DWELL.hold` da altura da tela, um espaço no fim da seção) em que a seguinte ainda não a alcança e ela
 * começa a se afastar e escurecer, com o fundo de pontos junto. Quando a seguinte, opaca, sobe por cima, ela continua
 * se afastando, esmaece e mostra a linha de job suspenso do shell; volta à frente quando se rola para cima. Seções totalmente encobertas
 * voltam ao fluxo normal. Com movimento reduzido, nada disso é ativado.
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
      faded: section.querySelectorAll(":scope > :is(.wrap, .window-bar, .dot-field)"),
      content: section.querySelectorAll(":scope > .wrap, :scope > .dot-field > .dot-field-grid"),
      hold: 0,
      stick: 0,
      start: Infinity,
    });
  });

  active = true;
  document.documentElement.classList.add("has-windows");
  measure();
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
 * Rola até o início da seção `id`, logo abaixo do cabeçalho. Com as janelas ativas, usa a posição da seção no fluxo
 * da página, porque a caixa de uma seção presa não está onde a seção começa.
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
  const hold = Math.round(window.innerHeight * DWELL.hold);
  const gap = Math.round(window.innerHeight * DWELL.gap);
  windows.forEach((win, index) => {
    const last = index === windows.length - 1;
    win.hold = last ? 0 : hold;
    win.section.style.setProperty("--window-dwell", `${last ? 0 : hold + gap}px`);
  });
  const top = header.offsetHeight;
  const heights = windows.map(({ section }) => section.offsetHeight);
  windows.forEach((win, index) => {
    win.stick = Math.min(top, window.innerHeight - (heights[index] - win.hold));
    win.start = win.stick + heights[index];
  });
  for (const { section, stick } of windows) {
    section.style.setProperty("--window-stick", `${stick}px`);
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
    const covered = coverage(win, nextTop);
    const receded = recession(win, nextTop);
    const dim = receded * DWELL.fade + covered * (DEPTH.fade - DWELL.fade);
    const opacity = dim > 0 ? (1 - dim).toFixed(3) : "";

    win.faded.forEach((element) => {
      element.style.opacity = opacity;
    });
    win.content.forEach((element) => recede(element, receded * DWELL.settle + covered * (1 - DWELL.settle), tops[index]));
    if (win.job) win.job.style.transform = `translateY(${Math.max(0, -tops[index]) + top + DEPTH.jobGap}px)`;
  });
}

function recession({ hold, start }, nextTop) {
  if (hold === 0) return 0;
  return clamp((start - nextTop) / hold);
}

function coverage({ hold, stick, start }, nextTop) {
  const from = start - hold;
  return clamp((from - nextTop) / (from - Math.max(0, stick)));
}

function clamp(value) {
  return Math.min(1, Math.max(0, value));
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
    setState(windows[index], stateOf(coverage(windows[index], nextTop), nextTop));
  }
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
