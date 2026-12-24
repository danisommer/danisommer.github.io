import {
  ALREADY,
  CHANGED,
  COLORS,
  EFFECTS,
  LOCKED,
  PARAMS,
  THEMES,
  appearance,
  effectLocked,
  enterMatrix,
  forgetMatrix,
  leaveMatrix,
  parseColor,
  parseEffect,
  parseParam,
  resetPreferences,
  resetSetting,
  setColor,
  setEffect,
  setParams,
  setTheme,
} from "../core/appearance.js";
import { corrupt } from "../core/decode.js";
import { h } from "../core/dom.js";
import { label, LANGUAGES } from "../core/i18n.js";
import { openCvViewer } from "../core/cv-viewer.js";
import { funInstalled, markFunInstalled, markFunRemoved } from "../core/fun.js";
import { mobileLayout } from "../core/layout.js";
import { readPreference, savePreference } from "../core/storage.js";
import { record } from "../core/visit.js";
import { positionTerminal } from "./terminal-window.js";
import { createVim } from "./vim.js";
import { startMessage } from "./contact.js";
import { openProjectById } from "./projects.js";
import { clearSkillFilter, selectSkillByTag, skillTags } from "./skills.js";
import { showVisitLog } from "./visit-log.js";
import { scrollToSection } from "./windows.js";

const SECTIONS = ["experience", "projects", "skills", "about", "contact"];
const FUN_PACKAGE = { name: "fun", version: "1.0", size: "4.2 kB" };
const HELP = [
  ["help", "help"],
  ["open <section>", "open"],
  ["open project <id>", "openProject"],
  ["cat cv", "cat"],
  ["ls skills [--tag=<tech>]", "ls"],
  ["theme <dark|light>", "theme"],
  ["color [name]", "color"],
  ["bg [help]", "background"],
  ["lang <pt|en>", "lang"],
  ["whoami", "whoami"],
  ["log", "log"],
  ["history", "history"],
  ["clear", "clear"],
  ["sudo …", "sudo"],
  [`apt install ${FUN_PACKAGE.name}`, "apt"],
];
const BACKGROUND_KEYS = ["effect", ...Object.keys(PARAMS)];
const BACKGROUND_EXAMPLES = { speed: [0.5, 1, 2], size: [0.75, 1, 1.2], opacity: [0.25, 0.5, 0.75] };
const HELP_COLUMN = 26;
const MAX_OPTIONS = 8;
const HISTORY_LINES = 200;
const RECALL_LIMIT = 100;
const TITLE = "[portfolio] 6:shell";
const INTERRUPT = "interrupt";
const CLOSED = "closed";
const PROGRESS_WIDTH = 20;
const PROGRESS_MS = 60;
const LEAVE_MS = 700;
const TRAIN_MS = 4000;
const TRAIN = [
  "      o  O  o  O  o",
  "     o",
  "    _||_      ______________     ______________",
  "   |    |____|  __    __    |___|  __    __    |",
  "   | DZ |    | |__|  |__|   |   | |__|  |__|   |",
  " __|____|____|______________|___|______________|_",
  " \\_(O)(O)__/  \\_(O)____(O)_/     \\_(O)____(O)_/",
].join("\n");
const HINT_AFTER = 10;
const HELP_SEEN = { key: "portfolio-help-seen", clear: 5, fade: 0.15 };
const LISTINGS = { "": ["cv", "skills/"], "-a": [".", "..", ".fun", "cv", "skills/"] };
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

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
  stream: null,
  fortune: null,
  ran: 0,
  hinted: false,
  helpSeen: readHelpSeen(),
};

const print = (...lines) => ({ lines });
const table = (...lines) => ({ lines, className: "palette-table" });
const fail = (line) => ({ lines: [line], error: true });
const act = (action) => ({ action });
const stream = (play) => ({ play });

const COMMANDS = {
  help,
  open: ([target, id]) => (target === "project" ? openProject(id) : openSection(target)),
  cat: ([file = ""]) => (Object.hasOwn(FILES, file) ? FILES[file]() : fail(`cat: ${file}: No such file or directory`)),
  ls: ([dir = "", ...option]) => list(dir, option),
  bg: background,
  theme,
  color,
  lang: ([value]) => (LANGUAGES.includes(value) ? act(() => palette.context.changeLanguage(value)) : fail("lang: expected pt or en")),
  whoami: () => print(label("palette.whoami", { name: palette.context.content.profile.name })),
  log: () => act(onPage(showVisitLog)),
  history: () => print(...palette.history.map((line, index) => `${String(index + 1).padStart(5)}  ${line}`)),
  clear: () => ({ clear: true }),
  sudo: () => print(label("palette.sudo")),
  apt: (args) => apt(args),
  "apt-get": (args) => apt(args),
};

const FILES = {
  cv: () => act(openCv),
  ".fun": () => print(...funControl()),
};

const FUN = {
  fortune: () => print(fortune()),
  uptime: () => print(uptime()),
  git: ([command = ""]) =>
    command === "blame"
      ? print(label("palette.fun.blame", { name: palette.context.content.profile.name }))
      : fail(`git: '${command}' is not a git command. See 'git --help'.`),
  coffee: () => teapot(),
  make: ([target = ""]) => (target === "coffee" ? teapot() : fail(`make: *** No rule to make target '${target}'.  Stop.`)),
  hire: ([name = ""]) => (name.toLowerCase() === candidate() ? stream(hire) : fail(label("palette.fun.hireOther", { name: candidate() }))),
  sl: () => stream(train),
  matrix,
  vim: () => ({ editor: true }),
  rm: (args) => (args.join(" ") === "-rf /" ? print(label("palette.fun.rm")) : fail("rm: cannot remove: Read-only file system")),
  exit: () => stream(logout),
  logout: () => stream(logout),
};

/**
 * Linha de comando aberta por "/" ou Ctrl/Cmd+K (e pela dica no cabeçalho), numa janela de terminal: barra de
 * título, tela rolável com o histórico da visita (comandos e saídas) e o prompt no fim, com as sugestões logo abaixo.
 * Autocompletar com setas, Tab, Enter e Esc. Com a linha vazia (ou já percorrendo o histórico), as setas trazem os
 * comandos já rodados nesta visita, como no bash: repetições seguidas entram uma vez só, ↓ depois do mais recente
 * volta ao que estava digitado, e editar a linha sai do histórico. Comandos em `COMMANDS`; "help" lista todos. Os de
 * `FUN` só respondem depois de "apt install fun", que simula o download do pacote e os acrescenta ao help e ao
 * autocompletar, inclusive nas próximas visitas neste navegador. O caminho até ele é gradual: um arquivo escondido
 * (`ls -a`, `cat .fun`), uma dica discreta num comando inexistente (`notFound`) e o `matrix` do help, que clareia a cada
 * help aberto. Comandos com saída em etapas travam o prompt até terminar; Ctrl+C interrompe, e fechar o shell também.
 * Trocas de aparência pedidas aqui se espalham a partir da janela do terminal. O menu normal continua igual.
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
  palette.guide = h("p", { id: "palette-guide", class: "palette-guide" });
  palette.input.setAttribute("aria-describedby", "palette-guide");
  palette.options = h("ul", { class: "palette-options", id: "palette-options", role: "listbox" });
  palette.output = h("div", { class: "palette-output", role: "log", style: `--table-column: ${HELP_COLUMN}ch` });
  palette.close = h("button", { type: "button", class: "palette-close" }, "esc");
  const commandField = h("div", { class: "palette-command-field" }, palette.input,
    h("span", { class: "palette-placeholder", "data-i18n": "palette.placeholder", "aria-hidden": "true" }));
  palette.screen = h(
    "div",
    { class: "palette-screen" },
    palette.output,
    h("div", { class: "palette-line" }, h("span", { class: "palette-prompt", "aria-hidden": "true" }, "$"), commandField),
    palette.guide,
    palette.options
  );
  palette.bar = h(
    "div",
    { class: "palette-bar", tabindex: "0", role: "group", "aria-labelledby": "palette-title", "aria-describedby": "palette-move" },
    h("span", { id: "palette-title" }, TITLE),
    palette.close
  );
  palette.dialog = h(
    "dialog",
    { class: "palette", "data-dots": true, "aria-labelledby": "palette-title" },
    palette.bar,
    h("p", { id: "palette-move", "data-i18n": "palette.move", hidden: true }),
    palette.screen
  );
  document.body.append(palette.dialog);
  palette.fit = positionTerminal(palette.dialog, palette.bar);
  palette.editor = createVim(palette.dialog, palette.screen, palette.input);

  palette.close.addEventListener("click", () => palette.dialog.close());
  palette.screen.addEventListener("click", (event) => {
    if (event.target === palette.screen && !window.getSelection()?.toString()) palette.input.focus();
  });
  palette.output.addEventListener("click", (event) => {
    const run = event.target.closest(".palette-run");
    if (run) prefill(run.dataset.fill);
  });

  palette.input.addEventListener("input", () => {
    palette.recall = null;
    refresh();
  });
  palette.input.addEventListener("keydown", onInputKey);
  palette.options.addEventListener("click", (event) => {
    const option = event.target.closest("[role=option]");
    if (option) submit(palette.matches[Array.from(palette.options.children).indexOf(option)]);
  });
  palette.dialog.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.defaultPrevented) {
      event.preventDefault();
      palette.dialog.close();
    }
  });
  palette.dialog.addEventListener("close", () => palette.stream?.abort(CLOSED));
  document.addEventListener("keydown", onGlobalKey);
  document.querySelectorAll("[data-palette-open]").forEach((button) => button.addEventListener("click", open));
}

export function render() {
  palette.input.setAttribute("aria-label", label("palette.input"));
  palette.bar.title = label("palette.move");
  if (palette.dialog.open && palette.recall === null && !palette.screen.hidden) {
    const top = palette.screen.scrollTop;
    refresh();
    palette.screen.scrollTop = top;
  }
  palette.input.placeholder = label("palette.placeholder");
  palette.close.setAttribute("aria-label", label("nav.close"));
}

function onGlobalKey(event) {
  const shortcut = event.key.toLowerCase() === "k" && (event.ctrlKey || event.metaKey);
  const slash = event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && !isEditable(event.target);
  if (!shortcut && !slash) return;
  if (document.querySelector("dialog:modal") || document.body.classList.contains("is-locked")) return;
  if (palette.dialog.contains(event.target)) {
    if (shortcut) {
      event.preventDefault();
      palette.dialog.close();
    }
    return;
  }
  event.preventDefault();
  open();
}

function isEditable(target) {
  return target instanceof Element && Boolean(target.closest("input, textarea, select, [contenteditable]"));
}

function open() {
  if (palette.dialog.open) {
    if (palette.screen.hidden) palette.editor.focus();
    else palette.input.focus();
    return;
  }
  palette.input.value = "";
  palette.recall = null;
  refresh();
  if (!palette.output.hasChildNodes()) {
    const welcome = write(label("palette.welcome"), false, "palette-welcome");
    welcome.dataset.i18n = "palette.welcome";
  }
  palette.dialog.show();
  palette.fit();
  palette.input.focus();
  scrollToEnd();
}

function onInputKey(event) {
  if (palette.stream) {
    if (event.ctrlKey && event.key.toLowerCase() === "c") {
      event.preventDefault();
      palette.stream.abort(INTERRUPT);
    }
    return;
  }

  const count = palette.matches.length;

  switch (event.key) {
    case "ArrowDown":
    case "ArrowUp":
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      if (palette.recall === null && count > 0) {
        const from = palette.active < 0 && step < 0 ? 0 : palette.active;
        setActive((from + step + count) % count);
      } else {
        recall(step);
      }
      return;
    case "Tab":
      if (event.shiftKey || !count) return;
      const completion = palette.matches[Math.max(0, palette.active)];
      if (completion === palette.input.value) return;
      event.preventDefault();
      palette.input.value = completion;
      refresh();
      return;
    case "Enter":
      event.preventDefault();
      submit(palette.active >= 0 ? palette.matches[palette.active] : palette.input.value);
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
  palette.guide.textContent = "";
  showOptions([]);
}

function remember(line) {
  if (palette.history.at(-1) === line) return;
  palette.history.push(line);
  if (palette.history.length > RECALL_LIMIT) palette.history.shift();
}

function refresh() {
  const query = palette.input.value.trimStart().toLowerCase();
  const [, key] = query.split(/\s+/);
  const isParameter = query.startsWith("bg ") && BACKGROUND_KEYS.includes(key);
  const matchesMatrix = query.length > 0 && ("matrix".startsWith(query) || query.startsWith("matrix "));
  palette.guide.textContent = isParameter ? backgroundGuide(key) : "";
  if (!funInstalled && matchesMatrix) palette.guide.textContent = label("appearance.matrix.lockedFun");
  const matches = query ? candidates(query).filter((item) => item.toLowerCase().startsWith(query)).slice(0, MAX_OPTIONS) : [];
  const numeric = Object.hasOwn(PARAMS, key);
  const preferTyped = isParameter && (numeric || query.trimEnd() === "bg " + key);
  showOptions(matches, preferTyped ? -1 : 0);
}

function showOptions(matches, initial = 0) {
  palette.matches = matches;
  palette.options.replaceChildren(
    ...palette.matches.map((match, index) => {
      const attributes = { role: "option", id: `palette-option-${index}`, "aria-selected": "false" };
      const matrixCommand = match.split(" ")[0] === "matrix";
      if (!effectLocked("rain") || !(matrixCommand || match === "bg effect rain")) return h("li", attributes, match);
      const [lead, hidden] = matrixCommand ? ["", match] : ["bg effect ", "rain"];
      const blocked = matrixAccess() === "missing" || !matrixCommand;
      const name = blocked ? match + " (" + label("settings.locked") + ")" : match;
      return h("li", { ...attributes, "aria-label": name }, lead, glitched(hidden));
    })
  );
  palette.input.setAttribute("aria-expanded", String(palette.matches.length > 0));
  setActive(palette.matches.length > 0 ? initial : -1);
  scrollToEnd();
}

/**
 * O nome bloqueado (`matrix`, `rain`) embaralhado; clareia a cada help aberto (`HELP_SEEN`) até ficar com uma letra
 * trocando por vez, como depois de instalar o fun.
 */
function glitched(text) {
  const element = h("span");
  corrupt(element, () => text, {
    subtle: () => funInstalled || palette.helpSeen >= HELP_SEEN.clear,
    strength: () => 1 - HELP_SEEN.fade * palette.helpSeen,
  });
  return element;
}

function matrixAccess() {
  if (!funInstalled) return "missing";
  return effectLocked("rain") ? "locked" : "open";
}

function matrixHelpRow() {
  const text = label(MATRIX_HELP[matrixAccess()]);
  const gap = " ".repeat(HELP_COLUMN - "matrix".length);
  if (!effectLocked("rain")) return [runButton("matrix", "matrix"), gap + text];
  return [runButton("matrix", h("span", { class: "visually-hidden" }, "matrix"), glitched("matrix")), gap + text];
}

function setActive(index) {
  palette.active = index;
  [...palette.options.children].forEach((option, position) => option.setAttribute("aria-selected", String(position === index)));
  if (index >= 0) {
    const option = palette.options.children[index];
    const offset = option.getBoundingClientRect().top - palette.options.getBoundingClientRect().top;
    if (offset < 0) palette.options.scrollTop += offset;
    else if (offset + option.offsetHeight > palette.options.clientHeight) palette.options.scrollTop += offset + option.offsetHeight - palette.options.clientHeight;
    palette.input.setAttribute("aria-activedescendant", `palette-option-${index}`);
  } else {
    palette.input.removeAttribute("aria-activedescendant");
  }
}

function backgroundCandidates(query) {
  const [, key] = query.split(/\s+/);
  const base = ["bg", "bg help", ...BACKGROUND_KEYS.map((name) => "bg " + name), "bg reset"];
  if (!query.startsWith("bg ") || !BACKGROUND_KEYS.includes(key)) return base;

  const values = key === "effect" ? EFFECTS : [PARAMS[key][0], ...BACKGROUND_EXAMPLES[key], PARAMS[key][1]];
  return [...new Set(values), "reset"].map((value) => "bg " + key + " " + value);
}

function candidates(query) {
  const ids = palette.context.content.projects.items.map((project) => project.id);
  return [
    "help",
    ...backgroundCandidates(query),
    ...SECTIONS.map((section) => `open ${section}`),
    ...ids.map((id) => `open project ${id}`),
    "cat cv",
    "ls",
    "ls skills",
    ...skillTags().map((tag) => `ls skills --tag=${tag}`),
    ...THEMES.map((name) => `theme ${name}`),
    "color",
    ...COLORS.map((name) => `color ${name}`),
    "color reset",
    ...LANGUAGES.map((language) => `lang ${language}`),
    "whoami",
    "log",
    "history",
    "clear",
    `apt install ${FUN_PACKAGE.name}`,
    ...(funInstalled ? [`apt remove ${FUN_PACKAGE.name}`, ...funHelp().map(([usage]) => usage)] : ["matrix"]),
    "matrix on", "matrix off",
  ];
}

function submit(text) {
  const line = text.trim();
  if (!line || palette.stream) return;

  palette.input.value = "";
  palette.recall = null;
  refresh();
  run(line);
}

function run(line) {
  const [name, ...args] = line.split(/\s+/);
  palette.ran += 1;
  record("command.run", { input: `"${line}"` });
  remember(line);
  const result = execute(name, args);
  if (result.clear) {
    palette.output.replaceChildren();
    return;
  }
  write(`$ ${line}`, false, "palette-echo");
  if (result.editor) {
    palette.editor.open();
    return;
  }
  if (result.action) {
    result.action();
    return;
  }
  if (result.play) {
    play(result.play);
    return;
  }
  result.lines.forEach((output) => write(output, result.error, result.className));
  if (result.hint) write(result.hint, false, "palette-aside");
}

function execute(name, args) {
  if (Object.hasOwn(COMMANDS, name)) return COMMANDS[name](args);
  if (!Object.hasOwn(FUN, name)) return notFound(name);
  if (!funInstalled && name === "matrix") return fail(label("appearance.matrix.lockedFun"));
  if (!funInstalled) return print(`Command '${name}' not found, but can be installed with:`, `apt install ${FUN_PACKAGE.name}`);
  return FUN[name](args);
}

async function play(script) {
  const controller = new AbortController();
  const { signal } = controller;
  palette.stream = controller;
  palette.input.readOnly = true;
  try {
    await script({
      signal,
      write: (text, className) => write(text, false, className),
      wait: (ms) => wait(ms, signal),
      leave: (action) => {
        if (action) action();
        else palette.dialog.close();
      },
    });
  } catch (error) {
    if (!signal.aborted) throw error;
    if (signal.reason === INTERRUPT) write("^C");
  } finally {
    palette.stream = null;
    palette.input.readOnly = false;
    if (palette.dialog.contains(document.activeElement)) palette.input.focus();
  }
}

function wait(ms, signal) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true }
    );
  });
}

function write(text, error, className = "") {
  const line = h("p", { class: [className, error && "is-error"].filter(Boolean).join(" ") || null }, text);
  palette.output.append(line);
  while (palette.output.children.length > HISTORY_LINES) palette.output.firstElementChild.remove();
  scrollToEnd();
  return line;
}

function scrollToEnd() {
  palette.screen.scrollTop = palette.screen.scrollHeight;
}

function help() {
  seeHelp();
  return table(...HELP.map(helpRow), ...(funInstalled ? funHelpRows() : [matrixHelpRow()]));
}

/** Conta mais um help aberto neste navegador, até `HELP_SEEN.clear`. */
function seeHelp() {
  if (palette.helpSeen >= HELP_SEEN.clear) return;
  palette.helpSeen += 1;
  savePreference(HELP_SEEN.key, String(palette.helpSeen));
}

function readHelpSeen() {
  const seen = Number.parseInt(readPreference(HELP_SEEN.key) ?? "", 10);
  return Number.isInteger(seen) && seen > 0 ? Math.min(seen, HELP_SEEN.clear) : 0;
}

/**
 * Comando que não existe. Do `HINT_AFTER`-ésimo comando da visita em diante, o primeiro deles ganha uma dica discreta
 * do próximo passo escondido (`discoveryHint`), uma vez por visita.
 */
function notFound(name) {
  const result = fail(`${name}: command not found (try help)`);
  const hint = palette.ran >= HINT_AFTER && !palette.hinted ? discoveryHint() : null;
  if (hint === null) return result;
  palette.hinted = true;
  return { ...result, hint };
}

/** Sem o fun, aponta para o arquivo escondido; com ele e o Matrix ainda bloqueado, para o Matrix; depois, nada. */
function discoveryHint() {
  if (!funInstalled) return label("palette.hints.files");
  if (effectLocked("rain")) return label("palette.hints.matrix");
  return null;
}

/** `ls` e `ls -a` listam os arquivos do terminal (o `-a` mostra o `.fun`); `ls skills` abre as skills. */
function list(dir, option) {
  if (dir === "skills") return listSkills(option.join(" "));
  if (option.length === 0 && Object.hasOwn(LISTINGS, dir)) return print(LISTINGS[dir].join("  "));
  return fail(`ls: cannot access '${dir}': No such file or directory`);
}

/** O `.fun`: a ficha do pacote, no formato do dpkg, com o estado dele neste navegador. */
function funControl() {
  const { name, version } = FUN_PACKAGE;
  return [
    `Package: ${name}`,
    `Version: ${version}`,
    `Status: ${funInstalled ? "install ok installed" : "deinstall ok not-installed"}`,
    `Description: ${label("palette.fun.control")}`,
  ];
}

/** Trocas de aparência pedidas no terminal se espalham a partir da janela dele. */
function fromTerminal() {
  return { origin: palette.dialog };
}

function helpRow([usage, key]) {
  return [runButton(usage, usage), " ".repeat(Math.max(1, HELP_COLUMN - usage.length)) + label(`palette.help.${key}`)];
}

/**
 * Comando do help que, clicado, vai para a linha de comando sem rodar: só a parte que roda como está (até o primeiro
 * `<…>`, `[…]` ou `…`, com o espaço para o argumento), ou o comando inteiro quando não há o que completar.
 */
function runButton(usage, ...content) {
  const cut = usage.search(/ [<[…]/);
  const fill = cut < 0 ? usage : usage.slice(0, cut + 1);
  return h("button", { type: "button", class: "palette-run", tabindex: "-1", "data-fill": fill }, ...content);
}

function prefill(text) {
  if (palette.stream) return;
  palette.input.value = text;
  palette.recall = null;
  palette.input.focus();
  palette.input.setSelectionRange(text.length, text.length);
  refresh();
}

function funHelp() {
  return [
    ["fortune", "fortune"],
    ["uptime", "uptime"],
    ["git blame", "blame"],
    ["make coffee", "coffee"],
    [`hire ${candidate()}`, "hire"],
    ["sl", "sl"],
    ["vim", "vim"],
    ["rm -rf /", "rm"],
    ["exit", "exit"],
    ["matrix", "matrix"],
  ];
}

function funHelpRows() {
  const { name, version } = FUN_PACKAGE;
  const header = `# ${name} ${version}`;
  return [
    header.padEnd(HELP_COLUMN) + label("palette.help.funHeader"),
    helpRow([`apt remove ${name}`, "aptRemove"]),
    ...funHelp().map((row) => (row[0] === "matrix" ? matrixHelpRow() : helpRow(row))),
  ];
}

function candidate() {
  return palette.context.content.profile.name.split(" ")[0].toLowerCase();
}

const APT = { install: aptInstall, remove: aptRemove, purge: aptRemove };

function apt([operation = "", ...packages]) {
  const { name } = FUN_PACKAGE;
  if (!Object.hasOwn(APT, operation)) return fail(`E: Invalid operation ${operation}`);
  if (packages.length === 0) return fail("E: No packages specified");
  const unknown = packages.find((requested) => requested !== name);
  if (unknown) return fail(`E: Unable to locate package ${unknown}`);
  return APT[operation]();
}

function aptInstall() {
  const { name, version } = FUN_PACKAGE;
  if (funInstalled) {
    return print(`${name} is already the newest version (${version}).`, "0 upgraded, 0 newly installed, 0 to remove and 0 not upgraded.");
  }
  return stream(download);
}

function aptRemove() {
  const { name, version } = FUN_PACKAGE;
  if (!funInstalled) {
    return print(`Package '${name}' is not installed, so not removed`, "0 upgraded, 0 newly installed, 0 to remove and 0 not upgraded.");
  }
  markFunRemoved();
  forgetMatrix(fromTerminal());
  palette.editor.forget();
  return print(
    "Reading package lists... Done",
    "Building dependency tree... Done",
    "The following packages will be REMOVED:",
    `  ${name}`,
    "0 upgraded, 0 newly installed, 1 to remove and 0 not upgraded.",
    `Removing ${name} (${version}) ...`,
    label("palette.fun.removed", { name })
  );
}

async function download(out) {
  const { name, version, size } = FUN_PACKAGE;
  out.write("Reading package lists... Done");
  await out.wait(300);
  out.write("Building dependency tree... Done");
  out.write("The following NEW packages will be installed:");
  out.write(`  ${name}`);
  out.write("0 upgraded, 1 newly installed, 0 to remove and 0 not upgraded.");
  out.write(`Need to get ${size} of archives.`);
  await out.wait(300);
  out.write(`Get:1 ${location.origin} stable/main ${name} all ${version} [${size}]`);
  const bar = out.write(progress(0));
  for (let step = 1; step <= PROGRESS_WIDTH; step += 1) {
    await out.wait(PROGRESS_MS);
    bar.textContent = progress(step);
  }
  out.write(`Fetched ${size} in 1s (${size}/s)`);
  out.write(`Selecting previously unselected package ${name}.`);
  await out.wait(200);
  out.write(`Unpacking ${name} (${version}) ...`);
  await out.wait(300);
  out.write(`Setting up ${name} (${version}) ...`);
  markFunInstalled();
  out.write(label("palette.fun.installed", { name, version, count: funHelp().length }));
}

function progress(step) {
  const percent = String(Math.round((step / PROGRESS_WIDTH) * 100)).padStart(3);
  return `[${"#".repeat(step)}${".".repeat(PROGRESS_WIDTH - step)}] ${percent}%`;
}

function fortune() {
  const keys = Object.keys(palette.context.content.ui.palette.fortunes).filter((key) => key !== palette.fortune);
  palette.fortune = keys[Math.floor(Math.random() * keys.length)];
  return label(`palette.fortunes.${palette.fortune}`);
}

function uptime() {
  const time = new Date().toLocaleTimeString("en-GB");
  const minutes = Math.floor(performance.now() / 60000);
  return `${time} up ${minutes} min,  1 user,  load average: 3 lava lamps, 0 bugs, 1 coffee`;
}

function teapot() {
  return print("HTTP/1.1 418 I'm a teapot", label("palette.fun.coffee"));
}

async function hire(out) {
  out.write(label("palette.fun.hire"));
  await out.wait(LEAVE_MS);
  out.leave(onPage(() => {
    scrollToSection("contact");
    startMessage(label("palette.fun.hireSubject"));
  }));
}

async function train(out) {
  const art = out.write(h("span", {}, TRAIN), "palette-art");
  if (reducedMotion.matches) return;

  const animation = art.firstElementChild.animate(
    [{ transform: `translateX(${art.clientWidth}px)` }, { transform: "translateX(-100%)" }],
    { duration: TRAIN_MS, easing: "linear" }
  );
  out.signal.addEventListener("abort", () => animation.cancel(), { once: true });
  try {
    await animation.finished;
  } finally {
    art.remove();
  }
}

function backgroundGuide(key) {
  if (key === "effect") {
    const usage = "bg effect <" + [...EFFECTS, "reset"].join(" | ") + ">";
    return effectLocked("rain") ? usage + " · " + lockedHint() : usage;
  }
  const [min, max] = PARAMS[key];
  return "bg " + key + " <" + min + "–" + max + " | reset> · " + label("palette.bgUnits." + key);
}

function applyBackground(key, raw) {
  if (key === "effect") {
    const effect = parseEffect(raw);
    return effect === null ? null : setEffect(effect, fromTerminal());
  }
  const value = parseParam(key, raw);
  return value === null ? null : setParams({ [key]: value }, fromTerminal());
}

function backgroundStatus() {
  const { effect, params } = appearance();
  const values = { effect, ...params };
  return print(Object.entries(values).map(([key, value]) => key + " " + value).join(" · "));
}

function background(args) {
  const [key, raw] = args;
  if (!args.length) return backgroundStatus();
  if (key === "help" && args.length === 1) return print(label("palette.backgroundUsage"), ...BACKGROUND_KEYS.map(backgroundGuide));
  if (key === "reset" && args.length === 1) return print(label(resetPreferences(fromTerminal()) === ALREADY ? "appearance.reset.already" : "appearance.reset.done"));
  if (!BACKGROUND_KEYS.includes(key)) return fail(label("palette.backgroundUsage"));
  if (args.length === 1) return print(backgroundGuide(key));
  if (args.length === 2 && raw === "reset") return resetBackgroundKey(key);
  const result = args.length === 2 ? applyBackground(key, raw) : null;
  if (result === LOCKED) return fail(lockedHint());
  if (result === null) return fail(backgroundGuide(key));
  if (result === ALREADY && key === "effect") return print(label("appearance.already.effect", { name: label(`appearance.effects.${raw}`) }));
  return backgroundStatus();
}

function resetBackgroundKey(key) {
  if (resetSetting(key, fromTerminal()) === ALREADY) return print(label("appearance.reset.alreadyOne", { name: label(`settings.${key}`) }));
  return backgroundStatus();
}

const MATRIX_HELP = { missing: "appearance.matrix.lockedFun", locked: "palette.help.matrixLocked", open: "palette.help.matrix" };
const MATRIX_REPLIES = {
  on: { run: enterMatrix, [CHANGED]: "appearance.matrix.on", [ALREADY]: "appearance.matrix.alreadyOn", [LOCKED]: "appearance.matrix.lockedFun" },
  off: { run: leaveMatrix, [CHANGED]: "appearance.matrix.off", [ALREADY]: "appearance.matrix.alreadyOff" },
};

function matrix(args) {
  const [mode = "on"] = args;
  if (args.length > 1 || !Object.hasOwn(MATRIX_REPLIES, mode)) return fail("matrix [on|off]");
  const replies = MATRIX_REPLIES[mode];
  return print(label(replies[replies.run(fromTerminal())]));
}

function lockedHint() {
  return label(funInstalled ? "appearance.matrix.lockedRun" : "appearance.matrix.lockedFun");
}

function theme([value]) {
  if (!THEMES.includes(value)) return fail("theme: expected dark or light");
  if (setTheme(value, fromTerminal()) === ALREADY) return print(label("appearance.already.theme", { name: label(`appearance.themes.${value}`) }));
  return print();
}

function color(args) {
  if (args.length === 0) return print(`color ${appearance().color}`, colorUsage());
  if (args.length === 1 && args[0] === "reset") return resetColor();
  const choice = args.length === 1 ? parseColor(args[0]) : null;
  if (choice === null) return fail(colorUsage());
  if (setColor(choice, fromTerminal()) === ALREADY) return print(label("appearance.already.color", { name: label(`appearance.colors.${choice}`) }));
  return print();
}

function resetColor() {
  if (resetSetting("color", fromTerminal()) === ALREADY) return print(label("appearance.reset.alreadyOne", { name: label("settings.color") }));
  return print();
}

function colorUsage() {
  return "color <" + [...COLORS, "reset"].join(" | ") + ">";
}

async function logout(out) {
  out.write("logout");
  await out.wait(LEAVE_MS);
  out.leave();
}

function openSection(target = "") {
  if (!SECTIONS.includes(target)) return fail(`open: no such section: ${target} (${SECTIONS.join(", ")})`);
  return act(onPage(() => scrollToSection(target)));
}

/** No layout mobile o terminal cobre a página inteira: uma ação que muda a página só aparece com ele fechado. */
function onPage(action) {
  return () => {
    if (mobileLayout.matches) palette.dialog.close();
    action();
  };
}

function openProject(id) {
  if (!id) return fail("open: missing project id");
  if (!palette.context.content.projects.items.some((project) => project.id === id)) return fail(`open: no such project: ${id}`);
  return act(() => openProjectById(id, palette.input));
}

function listSkills(option) {
  if (!option) {
    return act(onPage(() => {
      clearSkillFilter();
      scrollToSection("skills");
    }));
  }

  const tag = /^--tag=(.+)$/.exec(option)?.[1];
  if (!tag) return fail(`ls: unrecognized option '${option}'`);
  if (!skillTags().some((known) => known.toLowerCase() === tag.toLowerCase())) return fail(`ls: no skill matches '${tag}'`);
  return act(onPage(() => {
    selectSkillByTag(tag);
    scrollToSection("skills");
  }));
}

function openCv() {
  openCvViewer(palette.context.content.profile);
}
