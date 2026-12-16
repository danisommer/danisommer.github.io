import { decodeNodes } from "../core/decode.js";
import { h } from "../core/dom.js";

export const COMMANDS = {
  experience: '$ git log --author="Daniel" --oneline',
  projects: "> SELECT name, stack FROM projects ORDER BY relevance;",
  skills: "> SELECT skill, context FROM skills;",
  about: "$ cat about.md",
  contact: "$ curl -X POST /contact",
};
const ITEMS = {
  experience: ".job-meta, .job-role, .log-caption, .log-list > li, .log-show, .job-stack, .experience-group-title, .experience-row",
  projects:
    ".project-feature-figure, .project-feature-index, .project-feature-title, .project-feature-summary, .project-feature .spec, .project-feature-links, .project-index-head, .project-row",
  skills: ".skills-row, .skills-query",
  about: ".about-tabs, .about-files, .about-actions",
  contact: ".contact-email, .contact-list li, .contact-form-title, .contact-form .form-group, .form-btn",
};
const TYPING = { step: 25, budget: 560, introBudget: 480 };
const CASCADE = { gap: 45, last: 12 };
const HEAD_MS = 640;
const TITLE_DECODE_MS = 400;
const INTRO_MS = 1200;
const ENTRY_MARGIN = "0px 0px -12% 0px";

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const typedMs = new Map();
const readyAt = new Map();
let dotField = null;
let introStarted = false;
let itemObserver = null;

/**
 * Comandos acima dos títulos (decorativos, em `COMMANDS`) e animações de entrada: ao entrar na tela, cada seção
 * digita o comando e embaralha e resolve o título; cada item (`ITEMS`) surge quando ele próprio entra na tela, em
 * cascata com os que entram junto. O topo tem a própria abertura. Todo o texto real fica no DOM desde o início;
 * com movimento reduzido, tudo aparece no estado final.
 */
export function setup({ dotField: field }) {
  dotField = field;

  const carets = new IntersectionObserver(pauseHiddenCarets);
  for (const [id, command] of Object.entries(COMMANDS)) {
    const head = document.querySelector(`#${id} .section-head`);
    const line = commandLine(id, command);
    head.insertBefore(line, head.querySelector(".section-title"));
    carets.observe(line.querySelector(".caret"));
  }

  if (reducedMotion.matches) return;
  document.documentElement.classList.add("js-motion");
  reducedMotion.addEventListener("change", () => document.documentElement.classList.remove("js-motion"));

  const observer = new IntersectionObserver(
    (entries) => {
      entries
        .filter((entry) => entry.isIntersecting)
        .forEach((entry) => {
          observer.unobserve(entry.target);
          reveal(entry.target);
        });
    },
    { rootMargin: ENTRY_MARGIN }
  );
  itemObserver = new IntersectionObserver(showItems, { rootMargin: ENTRY_MARGIN });

  for (const id of Object.keys(COMMANDS)) {
    const section = document.getElementById(id);
    section.dataset.reveal = "pending";
    observer.observe(section);
  }
}

export function render() {
  if (itemObserver) armItems();

  if (introStarted) return;
  introStarted = true;
  intro(document.getElementById("home"));
}

function commandLine(id, command) {
  const [prompt, ...words] = command.split(" ");
  const text = words.join(" ");
  const step = Math.min(TYPING.step, TYPING.budget / text.length);
  typedMs.set(id, Math.round(step * text.length));

  return h(
    "p",
    { class: "section-command", "aria-hidden": "true", style: `--typed: ${typedMs.get(id)}ms` },
    h("span", { class: "section-command-prompt" }, prompt),
    " ",
    typedChars(text, step),
    h("span", { class: "caret" })
  );
}

/** Pausa a piscada dos cursores fora da tela: cada piscada recalcula o estilo da página a cada frame. */
function pauseHiddenCarets(entries) {
  for (const { target, isIntersecting } of entries) {
    target.classList.toggle("is-offscreen", !isIntersecting);
  }
}

function typedChars(text, step) {
  return [...text].map((char, index) => h("span", { class: "typed-char", style: `--d: ${Math.round(index * step)}ms` }, char));
}

function armItems() {
  itemObserver.disconnect();

  for (const [id, selector] of Object.entries(ITEMS)) {
    const section = document.getElementById(id);
    const pending = section.dataset.reveal === "pending";

    for (const item of section.querySelectorAll(selector)) {
      if (item.classList.contains("is-revealed")) continue;
      if (!pending && item.getBoundingClientRect().top < window.innerHeight) {
        item.classList.remove("reveal-item");
        continue;
      }
      item.classList.add("reveal-item");
      itemObserver.observe(item);
    }
  }
}

function showItems(entries) {
  entries
    .filter((entry) => entry.isIntersecting)
    .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
    .forEach(({ target }, index) => {
      itemObserver.unobserve(target);
      showItem(target, Math.min(index, CASCADE.last));
    });
}

function showItem(item, order) {
  const section = item.closest("[data-reveal]");
  reveal(section);

  const wait = Math.max(0, readyAt.get(section) - performance.now());
  item.style.setProperty("--reveal-delay", `${Math.round(wait + order * CASCADE.gap)}ms`);
  item.classList.add("is-revealed");
}

function reveal(section) {
  if (section.dataset.reveal !== "pending") return;

  const title = section.querySelector(".section-title");
  const start = title.getBoundingClientRect().bottom > 0 ? typedMs.get(section.id) : 0;

  readyAt.set(section, performance.now() + start);
  section.dataset.reveal = "running";
  decodeNodes([...title.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE), { duration: TITLE_DECODE_MS });
  waveFrom(title);
  setTimeout(() => {
    section.dataset.reveal = "done";
  }, start + HEAD_MS);
}

function waveFrom(element) {
  const box = element.getBoundingClientRect();
  dotField.wave(box.left, box.top + window.scrollY + box.height / 2);
}

function intro(hero) {
  if (reducedMotion.matches || window.scrollY > hero.offsetHeight / 2) return;

  typeOver(hero.querySelector(".hero-kicker"));
  maskLines(hero.querySelector(".hero-name"));
  hero.querySelectorAll(".hero-focus li").forEach((item, index) => item.style.setProperty("--i", index));
  hero.dataset.intro = "running";

  const box = hero.getBoundingClientRect();
  dotField.wave(box.left + box.width / 2, box.top + window.scrollY + box.height / 2);

  const early = new AbortController();
  const finish = () => {
    hero.dataset.intro = "done";
    clearTimeout(timer);
    early.abort();
  };
  const timer = setTimeout(finish, INTRO_MS);
  for (const type of ["scroll", "wheel", "touchmove", "keydown"]) {
    window.addEventListener(type, finish, { passive: true, signal: early.signal });
  }
}

/**
 * Digita o texto de `element` numa camada por cima dele. Letra a letra, a camada pode ficar uma fração de pixel mais larga
 * que o texto, então ela não quebra quando ele cabe em uma linha.
 */
function typeOver(element) {
  const text = element.textContent;
  const step = Math.min(TYPING.step, TYPING.introBudget / text.length);
  const real = h("span", { class: "typed-real" }, text);
  const layer = h("span", { class: "typed-layer", "aria-hidden": "true" }, typedChars(text, step));

  element.replaceChildren(h("span", { class: "typed", style: `--typed: ${Math.round(step * text.length)}ms` }, real, layer));
  layer.classList.toggle("is-single-line", real.getClientRects().length === 1);
}

function maskLines(element) {
  const words = element.textContent.split(" ");
  const masks = words.map((word) => h("span", { class: "mask" }, h("span", { class: "mask-in" }, word)));
  element.replaceChildren(...masks.flatMap((mask, index) => (index > 0 ? [" ", mask] : [mask])));

  let line = -1;
  let top = null;
  for (const mask of element.querySelectorAll(".mask")) {
    if (mask.offsetTop !== top) {
      top = mask.offsetTop;
      line += 1;
    }
    mask.style.setProperty("--line", line);
  }
}
