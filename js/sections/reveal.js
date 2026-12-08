import { decodeNodes } from "../core/decode.js";
import { h } from "../core/dom.js";

const COMMANDS = {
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
const CASCADE = { gap: 35, last: 20, duration: 420 };
const TITLE_DECODE_MS = 400;
const INTRO_MS = 1200;
const COUNT_MS = 900;
const ENTRY_MARGIN = "0px 0px -12% 0px";

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const typedMs = new Map();
let dotField = null;
let introStarted = false;

/**
 * Comandos acima dos títulos (decorativos, em `COMMANDS`) e animações de entrada: ao entrar na tela, cada seção
 * digita o comando, embaralha e resolve o título e mostra os itens (`ITEMS`) em cascata; o topo tem a própria
 * abertura. Todo o texto real fica no DOM desde o início; com movimento reduzido, tudo aparece no estado final.
 */
export function setup({ dotField: field }) {
  dotField = field;

  for (const [id, command] of Object.entries(COMMANDS)) {
    const head = document.querySelector(`#${id} .section-head`);
    head.insertBefore(commandLine(id, command), head.querySelector(".section-title"));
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

  for (const id of Object.keys(COMMANDS)) {
    const section = document.getElementById(id);
    section.dataset.reveal = "pending";
    observer.observe(section);
  }
  watchMetrics(document.querySelector(".hero-metrics"));
}

export function render() {
  for (const [id, selector] of Object.entries(ITEMS)) {
    document
      .getElementById(id)
      .querySelectorAll(selector)
      .forEach((item) => item.classList.add("reveal-item"));
  }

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

function typedChars(text, step) {
  return [...text].map((char, index) => h("span", { class: "typed-char", style: `--d: ${Math.round(index * step)}ms` }, char));
}

function reveal(section) {
  const title = section.querySelector(".section-title");
  const start = title.getBoundingClientRect().bottom > 0 ? typedMs.get(section.id) : 0;

  orderCascade(section.querySelectorAll(".reveal-item"));
  section.style.setProperty("--reveal-at", `${start}ms`);
  section.style.setProperty("--reveal-gap", `${CASCADE.gap}ms`);
  section.dataset.reveal = "running";
  decodeNodes([...title.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE), { duration: TITLE_DECODE_MS });
  waveFrom(title);
  setTimeout(() => {
    section.dataset.reveal = "done";
  }, start + CASCADE.last * CASCADE.gap + CASCADE.duration);
}

function orderCascade(items) {
  let order = 0;
  for (const item of items) {
    const above = item.getBoundingClientRect().bottom <= 0;
    item.style.setProperty("--i", above ? 0 : Math.min(order, CASCADE.last));
    if (!above) order += 1;
  }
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

function typeOver(element) {
  const text = element.textContent;
  const step = Math.min(TYPING.step, TYPING.introBudget / text.length);

  element.replaceChildren(
    h(
      "span",
      { class: "typed", style: `--typed: ${Math.round(step * text.length)}ms` },
      h("span", { class: "typed-real" }, text),
      h("span", { class: "typed-layer", "aria-hidden": "true" }, typedChars(text, step))
    )
  );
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

function watchMetrics(metrics) {
  if (!metrics || !("registerProperty" in CSS)) return;
  document.documentElement.classList.add("can-count");

  const observer = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      metrics.classList.add("is-counting");
      setTimeout(() => metrics.classList.replace("is-counting", "is-counted"), COUNT_MS);
    },
    { threshold: 0.6 }
  );
  observer.observe(metrics);
}
