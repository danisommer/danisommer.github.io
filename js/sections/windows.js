import { h } from "../core/dom.js";
import { COMMANDS } from "./reveal.js";

const SESSION = "portfolio";
const PROMPT_PROCESS = { $: null, ">": "psql" };
const DEPTH = { fade: 0.8, stoppedAt: 0.12, jobGap: 18 };
const DWELL = { hold: 0.55, gap: 0.08, fade: 0.4, scale: 0.09, settle: 0.55 };
const STATE_LABEL = { running: "running", stopped: "stopped", behind: "stopped" };
const FADED = ":scope > :is(.wrap, .window-bar, .dot-field)";
const SCALED = ":scope > .wrap, :scope > .dot-field > .dot-field-grid";
const REST = Object.freeze({ opacity: "", transform: "", transformOrigin: "", willChange: "" });

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const windows = [];
let header = null;
let frame = null;
let active = false;
let viewport = 0;

/**
 * Seções como janelas de terminal empilhadas: as altas ficam presas quando o fim do conteúdo, mais um respiro de
 * `DWELL.gap` da altura da tela, chega ao pé da tela; as curtas ficam presas no topo, logo abaixo do cabeçalho, então
 * cada janela presa cobre todas as anteriores e no máximo duas aparecem ao mesmo tempo. Depois de presa, há uma folga
 * de rolagem (`DWELL.hold` da altura da tela, um espaço no fim da seção) em que a seguinte ainda não a alcança e ela
 * começa a se afastar e escurecer, com o fundo de pontos junto. Quando a seguinte, opaca, sobe por cima, ela continua
 * se afastando, esmaece e mostra a linha de job suspenso do shell; volta à frente quando se rola para cima. Seções totalmente encobertas
 * voltam ao fluxo normal. Com movimento reduzido, nada disso é ativado.
 * A cada quadro de rolagem, todas as medidas são lidas antes de qualquer escrita (as que só mudam com o layout vêm de
 * `measure`, que também deixa em `--window-hold` a folga, o fim da seção que nunca aparece), cada camada só recebe o
 * estilo que mudou e só fica numa camada própria da GPU (`will-change`) enquanto está recuando, para a GPU escalar e
 * esmaecer sem redesenhar a seção.
 */
export function setup() {
  if (reducedMotion.matches) return;

  header = document.querySelector(".site-header");
  document.querySelectorAll("main > section[id]").forEach((section, index) => {
    if (section.id in COMMANDS) section.prepend(jobLine(section.id, index), windowBar(section.id, index));
    const job = section.querySelector(":scope > .window-job");
    windows.push({
      section,
      state: null,
      label: section.querySelector(".window-state"),
      job: job && { element: job, applied: { ...REST } },
      layers: layersOf(section),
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
 * Rola até o elemento `id` (uma seção ou algo dentro dela), logo abaixo do cabeçalho. Com as janelas ativas, usa a
 * posição no fluxo da página, porque a caixa de uma seção presa não está onde a seção começa, e não passa do ponto em
 * que a seção se prende.
 */
export function scrollToAnchor(id) {
  const element = document.getElementById(id);
  const target = windowOf(element);
  if (!active || !target) {
    element.scrollIntoView();
    return;
  }
  const offset = Math.min(offsetWithin(element, target.section), header.offsetHeight - target.stick);
  window.scrollTo({ top: flowTop(target) + offset - header.offsetHeight });
}

function windowOf(element) {
  return windows.find(({ section }) => section.contains(element));
}

/** Distância do topo de `section` até `element`, sem o efeito das transformações de quando a seção recua. */
function offsetWithin(element, section) {
  if (element === section) return 0;
  return element.offsetTop + offsetWithin(element.offsetParent, section);
}

function followAnchor(event) {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest('a[href^="#"]');
  const id = link?.getAttribute("href").slice(1);
  if (!active || !windowOf(document.getElementById(id))) return;

  event.preventDefault();
  history.pushState(null, "", `#${id}`);
  scrollToAnchor(id);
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

function layersOf(section) {
  const fades = new Set(section.querySelectorAll(FADED));
  const scales = new Set(section.querySelectorAll(SCALED));
  return [...new Set([...fades, ...scales])].map((element) => ({
    element,
    fades: fades.has(element),
    scales: scales.has(element),
    top: 0,
    applied: { ...REST },
  }));
}

function measure() {
  if (!active) return;
  viewport = window.innerHeight;
  const hold = Math.round(viewport * DWELL.hold);
  const gap = Math.round(viewport * DWELL.gap);
  windows.forEach((win, index) => {
    const last = index === windows.length - 1;
    win.hold = last ? 0 : hold;
    win.section.style.setProperty("--window-dwell", `${last ? 0 : hold + gap}px`);
    win.section.style.setProperty("--window-hold", `${win.hold}px`);
  });
  const top = header.offsetHeight;
  const heights = windows.map(({ section }) => section.offsetHeight);
  windows.forEach((win, index) => {
    win.stick = Math.min(top, viewport - (heights[index] - win.hold));
    win.start = win.stick + heights[index];
    for (const layer of win.layers) layer.top = layer.element.offsetTop;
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
    const amount = receded * DWELL.settle + covered * (1 - DWELL.settle);

    for (const layer of win.layers) apply(layer, recede(layer, opacity, amount, tops[index]));
    if (win.job) apply(win.job, { transform: `translateY(${Math.max(0, -tops[index]) + top + DEPTH.jobGap}px)` });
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

/** Estilo de uma camada que esmaece até `opacity` ("" = opaca) e recua `amount` (0 a 1) em direção ao centro da tela. */
function recede({ fades, scales, top }, opacity, amount, sectionTop) {
  const faded = fades && opacity !== "";
  const scaled = scales && amount > 0;
  const centerY = Math.max(0, viewport / 2 - sectionTop - top);
  return {
    opacity: fades ? opacity : "",
    transform: scaled ? `scale(${(1 - DWELL.scale * amount).toFixed(4)})` : "",
    transformOrigin: scaled ? `50% ${Math.round(centerY)}px` : "",
    willChange: [faded && "opacity", scaled && "transform"].filter(Boolean).join(", "),
  };
}

/** Escreve em `layer.element` só as propriedades de `style` que mudaram desde a última escrita ("" remove). */
function apply(layer, style) {
  for (const [property, value] of Object.entries(style)) {
    if (layer.applied[property] === value) continue;
    layer.element.style[property] = value;
    layer.applied[property] = value;
  }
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
  for (const { section, job, layers } of windows) {
    section.removeAttribute("data-window");
    section.style.removeProperty("--window-dwell");
    section.style.removeProperty("--window-hold");
    section.style.removeProperty("--window-stick");
    if (job) apply(job, { transform: "" });
    for (const layer of layers) apply(layer, REST);
  }
}
