import { h } from "../core/dom.js";
import { label } from "../core/i18n.js";
import { openCvViewer } from "../core/cv-viewer.js";
import { setTheme } from "../core/theme.js";
import { record } from "../core/visit.js";
import { openProjectById } from "./projects.js";
import { clearSkillFilter, selectSkillByTag, skillTags } from "./skills.js";
import { showVisitLog } from "./visit-log.js";
import { scrollToSection } from "./windows.js";

const SECTIONS = ["experience", "projects", "skills", "about", "contact"];
const THEMES = ["dark", "light"];
const LANGUAGES = ["pt", "en"];
const HELP = [
  ["help", "help"],
  ["open <section>", "open"],
  ["open project <id>", "openProject"],
  ["cat cv", "cat"],
  ["ls skills [--tag=<tech>]", "ls"],
  ["theme <dark|light>", "theme"],
  ["lang <pt|en>", "lang"],
  ["whoami", "whoami"],
  ["log", "log"],
  ["sudo …", "sudo"],
];
const HELP_COLUMN = 26;
const MAX_OPTIONS = 8;
const HISTORY_LINES = 200;
const RECALL_LIMIT = 100;
const TITLE = "[portfolio] 6:shell";

const palette = {
  dialog: null,
  screen: null,
  input: null,
  options: null,
  output: null,
  close: null,
  matches: [],
  active: -1,
  context: null,
  history: [],
  recall: null,
  draft: "",
};

const print = (...lines) => ({ lines });
const table = (...lines) => ({ lines, className: "palette-table" });
const fail = (line) => ({ lines: [line], error: true });
const act = (action) => ({ action });

const COMMANDS = {
  help: () => table(...HELP.map(([usage, key]) => `${usage.padEnd(HELP_COLUMN)}${label(`palette.help.${key}`)}`)),
  open: ([target, id]) => (target === "project" ? openProject(id) : openSection(target)),
  cat: ([file = ""]) => (file === "cv" ? act(openCv) : fail(`cat: ${file}: No such file or directory`)),
  ls: ([dir = "", ...option]) => (dir === "skills" ? listSkills(option.join(" ")) : fail(`ls: cannot access '${dir}': No such file or directory`)),
  theme: ([value]) => (THEMES.includes(value) ? act(() => setTheme(value)) : fail("theme: expected dark or light")),
  lang: ([value]) => (LANGUAGES.includes(value) ? act(() => palette.context.changeLanguage(value)) : fail("lang: expected pt or en")),
  whoami: () => print(label("palette.whoami", { name: palette.context.content.profile.name })),
  log: () => act(showVisitLog),
  sudo: () => print(label("palette.sudo")),
};

/**
 * Linha de comando aberta por "/" ou Ctrl/Cmd+K (e pela dica no cabeçalho), numa janela de terminal: barra de
 * título, tela rolável com o histórico da visita (comandos e saídas) e o prompt no fim, com as sugestões logo abaixo.
 * Autocompletar com setas, Tab, Enter e Esc. Com a linha vazia (ou já percorrendo o histórico), as setas trazem os
 * comandos já rodados nesta visita, como no bash: repetições seguidas entram uma vez só, ↓ depois do mais recente
 * volta ao que estava digitado, e editar a linha sai do histórico. Comandos em `COMMANDS`; "help" lista todos. O menu
 * normal continua igual.
 */
export function setup(context) {
  palette.context = context;
  palette.input = h("input", {
    type: "text",
    class: "palette-input",
    role: "combobox",
    "aria-autocomplete": "list",
    "aria-controls": "palette-options",
    "aria-expanded": "false",
    autocomplete: "off",
    autocapitalize: "off",
    spellcheck: "false",
  });
  palette.options = h("ul", { class: "palette-options", id: "palette-options", role: "listbox" });
  palette.output = h("div", { class: "palette-output", role: "log", style: `--table-column: ${HELP_COLUMN}ch` });
  palette.close = h("button", { type: "button", class: "palette-close" }, "esc");
  palette.screen = h(
    "div",
    { class: "palette-screen" },
    palette.output,
    h("div", { class: "palette-line" }, h("span", { class: "palette-prompt", "aria-hidden": "true" }, "$"), palette.input),
    palette.options
  );
  palette.dialog = h(
    "dialog",
    { class: "palette", "data-dots": true },
    h("div", { class: "palette-bar" }, h("span", { "aria-hidden": "true" }, TITLE), palette.close),
    palette.screen
  );
  document.body.append(palette.dialog);

  palette.close.addEventListener("click", () => palette.dialog.close());
  palette.screen.addEventListener("click", (event) => {
    if (event.target === palette.screen && !window.getSelection()?.toString()) palette.input.focus();
  });

  palette.input.addEventListener("input", () => {
    palette.recall = null;
    refresh();
  });
  palette.input.addEventListener("keydown", onInputKey);
  palette.options.addEventListener("click", (event) => {
    const option = event.target.closest("[role=option]");
    if (option) run(option.textContent);
  });
  palette.dialog.addEventListener("click", (event) => {
    if (event.target === palette.dialog) palette.dialog.close();
  });
  document.addEventListener("keydown", onGlobalKey);
  document.querySelectorAll("[data-palette-open]").forEach((button) => button.addEventListener("click", open));
}

export function render() {
  palette.input.setAttribute("aria-label", label("palette.input"));
  palette.input.placeholder = label("palette.placeholder");
  palette.close.setAttribute("aria-label", label("nav.close"));
}

function onGlobalKey(event) {
  const shortcut = event.key.toLowerCase() === "k" && (event.ctrlKey || event.metaKey);
  const slash = event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && !isEditable(event.target);
  if (!shortcut && !slash) return;
  if (palette.dialog.open) {
    if (shortcut) {
      event.preventDefault();
      palette.dialog.close();
    }
    return;
  }
  if (document.querySelector("dialog[open]") || document.body.classList.contains("is-locked")) return;
  event.preventDefault();
  open();
}

function isEditable(target) {
  return target instanceof Element && Boolean(target.closest("input, textarea, select, [contenteditable]"));
}

function open() {
  palette.input.value = "";
  palette.recall = null;
  refresh();
  if (!palette.output.hasChildNodes()) write(label("palette.welcome"), false, "palette-welcome");
  palette.dialog.showModal();
  palette.input.focus();
  scrollToEnd();
}

function onInputKey(event) {
  const count = palette.matches.length;

  switch (event.key) {
    case "ArrowDown":
    case "ArrowUp":
      event.preventDefault();
      if (palette.recall === null && count > 0) setActive((palette.active + (event.key === "ArrowDown" ? 1 : -1) + count) % count);
      else recall(event.key === "ArrowDown" ? 1 : -1);
      return;
    case "Tab":
      if (palette.active < 0) return;
      event.preventDefault();
      palette.input.value = palette.matches[palette.active];
      refresh();
      return;
    case "Enter":
      event.preventDefault();
      run(palette.active >= 0 ? palette.matches[palette.active] : palette.input.value);
      return;
    default:
      return;
  }
}

function recall(step) {
  const { history } = palette;
  const from = palette.recall ?? history.length;
  const to = Math.min(history.length, Math.max(0, from + step));
  if (to === from) return;

  if (palette.recall === null) palette.draft = palette.input.value;
  palette.recall = to === history.length ? null : to;
  if (palette.recall === null) {
    palette.input.value = palette.draft;
    refresh();
    return;
  }
  palette.input.value = history[to];
  showOptions([]);
}

function remember(line) {
  if (palette.history.at(-1) === line) return;
  palette.history.push(line);
  if (palette.history.length > RECALL_LIMIT) palette.history.shift();
}

function refresh() {
  const query = palette.input.value.trimStart().toLowerCase();
  showOptions(query ? candidates().filter((candidate) => candidate.toLowerCase().startsWith(query)).slice(0, MAX_OPTIONS) : []);
}

function showOptions(matches) {
  palette.matches = matches;
  palette.options.replaceChildren(
    ...palette.matches.map((match, index) => h("li", { role: "option", id: `palette-option-${index}`, "aria-selected": "false" }, match))
  );
  palette.input.setAttribute("aria-expanded", String(palette.matches.length > 0));
  setActive(palette.matches.length > 0 ? 0 : -1);
  scrollToEnd();
}

function setActive(index) {
  palette.active = index;
  [...palette.options.children].forEach((option, position) => option.setAttribute("aria-selected", String(position === index)));
  if (index >= 0) palette.input.setAttribute("aria-activedescendant", `palette-option-${index}`);
  else palette.input.removeAttribute("aria-activedescendant");
}

function candidates() {
  const ids = palette.context.content.projects.items.map((project) => project.id);
  return [
    "help",
    ...SECTIONS.map((section) => `open ${section}`),
    ...ids.map((id) => `open project ${id}`),
    "cat cv",
    "ls skills",
    ...skillTags().map((tag) => `ls skills --tag=${tag}`),
    ...THEMES.map((theme) => `theme ${theme}`),
    ...LANGUAGES.map((language) => `lang ${language}`),
    "whoami",
    "log",
  ];
}

function run(text) {
  const line = text.trim();
  if (!line) return;

  const [name, ...args] = line.split(/\s+/);
  const result = Object.hasOwn(COMMANDS, name) ? COMMANDS[name](args) : fail(`${name}: command not found (try help)`);
  record("command.run", { input: `"${line}"` });
  remember(line);

  palette.input.value = "";
  palette.recall = null;
  refresh();
  write(`$ ${line}`, false, "palette-echo");
  if (result.action) {
    palette.dialog.close();
    result.action();
    return;
  }
  result.lines.forEach((output) => write(output, result.error, result.className));
}

function write(text, error, className = "") {
  palette.output.append(h("p", { class: [className, error && "is-error"].filter(Boolean).join(" ") || null }, text));
  while (palette.output.children.length > HISTORY_LINES) palette.output.firstElementChild.remove();
  scrollToEnd();
}

function scrollToEnd() {
  palette.screen.scrollTop = palette.screen.scrollHeight;
}

function openSection(target = "") {
  if (!SECTIONS.includes(target)) return fail(`open: no such section: ${target} (${SECTIONS.join(", ")})`);
  return act(() => scrollToSection(target));
}

function openProject(id) {
  if (!id) return fail("open: missing project id");
  if (!palette.context.content.projects.items.some((project) => project.id === id)) return fail(`open: no such project: ${id}`);
  return act(() => openProjectById(id));
}

function listSkills(option) {
  if (!option) {
    return act(() => {
      clearSkillFilter();
      scrollToSection("skills");
    });
  }

  const tag = /^--tag=(.+)$/.exec(option)?.[1];
  if (!tag) return fail(`ls: unrecognized option '${option}'`);
  if (!skillTags().some((known) => known.toLowerCase() === tag.toLowerCase())) return fail(`ls: no skill matches '${tag}'`);
  return act(() => {
    selectSkillByTag(tag);
    scrollToSection("skills");
  });
}

function openCv() {
  openCvViewer(palette.context.content.profile);
}
