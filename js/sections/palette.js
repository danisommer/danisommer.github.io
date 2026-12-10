import { startDigitalRain } from "../core/digital-rain.js";
import { h } from "../core/dom.js";
import { label } from "../core/i18n.js";
import { openCvViewer } from "../core/cv-viewer.js";
import { setTheme } from "../core/theme.js";
import { record } from "../core/visit.js";
import { startMessage } from "./contact.js";
import { openProjectById } from "./projects.js";
import { clearSkillFilter, selectSkillByTag, skillTags } from "./skills.js";
import { showVisitLog } from "./visit-log.js";
import { scrollToSection } from "./windows.js";

const SECTIONS = ["experience", "projects", "skills", "about", "contact"];
const THEMES = ["dark", "light"];
const LANGUAGES = ["pt", "en"];
const FUN_PACKAGE = { name: "fun", version: "1.0", size: "4.2 kB" };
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
  ["history", "history"],
  ["clear", "clear"],
  ["sudo …", "sudo"],
  [`apt install ${FUN_PACKAGE.name}`, "apt"],
];
const HELP_COLUMN = 26;
const MAX_OPTIONS = 8;
const HISTORY_LINES = 200;
const RECALL_LIMIT = 100;
const TITLE = "[portfolio] 6:shell";
const INTERRUPT = "interrupt";
const CLOSED = "closed";
const PROGRESS_WIDTH = 20;
const PROGRESS_MS = 60;
const PING_COUNT = 4;
const PING_MS = 700;
const PIX_ADDRESS = "192.0.2.1";
const LEAVE_MS = 700;
const TRAIN_MS = 4000;
const MATRIX_MS = 8000;
const IEX = [
  "Erlang/OTP 27 [erts-15.0] [source] [64-bit] [smp:8:8] [ds:8:8:10] [async-threads:1] [jit]",
  "Interactive Elixir (1.17.0) - press Ctrl+C to exit (type h() ENTER for help)",
  'iex(1)> "let it crash"',
  '"let it crash"',
];
const TRAIN = [
  "      o  O  o  O  o",
  "     o",
  "    _||_      ______________     ______________",
  "   |    |____|  __    __    |___|  __    __    |",
  "   | DZ |    | |__|  |__|   |   | |__|  |__|   |",
  " __|____|____|______________|___|______________|_",
  " \\_(O)(O)__/  \\_(O)____(O)_/     \\_(O)____(O)_/",
].join("\n");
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
  installed: false,
  stream: null,
  fortune: null,
  matrix: null,
};

const print = (...lines) => ({ lines });
const table = (...lines) => ({ lines, className: "palette-table" });
const fail = (line) => ({ lines: [line], error: true });
const act = (action) => ({ action });
const stream = (play) => ({ play });

const COMMANDS = {
  help: () => table(...HELP.map(helpRow), ...(palette.installed ? funHelpRows() : [])),
  open: ([target, id]) => (target === "project" ? openProject(id) : openSection(target)),
  cat: ([file = ""]) => (file === "cv" ? act(openCv) : fail(`cat: ${file}: No such file or directory`)),
  ls: ([dir = "", ...option]) => (dir === "skills" ? listSkills(option.join(" ")) : fail(`ls: cannot access '${dir}': No such file or directory`)),
  theme: ([value]) => (THEMES.includes(value) ? act(() => setTheme(value)) : fail("theme: expected dark or light")),
  lang: ([value]) => (LANGUAGES.includes(value) ? act(() => palette.context.changeLanguage(value)) : fail("lang: expected pt or en")),
  whoami: () => print(label("palette.whoami", { name: palette.context.content.profile.name })),
  log: () => act(showVisitLog),
  history: () => print(...palette.history.map((line, index) => `${String(index + 1).padStart(5)}  ${line}`)),
  clear: () => ({ clear: true }),
  sudo: () => print(label("palette.sudo")),
  apt: (args) => aptInstall(args),
  "apt-get": (args) => aptInstall(args),
};

const FUN = {
  fortune: () => print(fortune()),
  uptime: () => print(uptime()),
  ping: ([host = ""]) => (host === "pix" ? stream(pingPix) : fail(`ping: ${host}: Name or service not known`)),
  iex: () => print(...IEX),
  git: ([command = ""]) =>
    command === "blame"
      ? print(label("palette.fun.blame", { name: palette.context.content.profile.name }))
      : fail(`git: '${command}' is not a git command. See 'git --help'.`),
  coffee: () => teapot(),
  make: ([target = ""]) => (target === "coffee" ? teapot() : fail(`make: *** No rule to make target '${target}'.  Stop.`)),
  hire: ([name = ""]) => (name.toLowerCase() === candidate() ? stream(hire) : fail(label("palette.fun.hireOther", { name: candidate() }))),
  sl: () => stream(train),
  matrix: () => stream(matrix),
  vim: () => print(label("palette.fun.vim")),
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
 * autocompletar até o fim da visita. Comandos com saída em etapas travam o prompt até terminar; Ctrl+C interrompe, e
 * fechar o shell também. O menu normal continua igual.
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
  palette.dialog.addEventListener("close", () => palette.stream?.abort(CLOSED));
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
    "history",
    "clear",
    `apt install ${FUN_PACKAGE.name}`,
    ...(palette.installed ? funHelp().map(([usage]) => usage) : []),
  ];
}

function run(text) {
  const line = text.trim();
  if (!line || palette.stream) return;

  const [name, ...args] = line.split(/\s+/);
  record("command.run", { input: `"${line}"` });
  remember(line);
  const result = execute(name, args);

  palette.input.value = "";
  palette.recall = null;
  refresh();
  if (result.clear) {
    palette.output.replaceChildren();
    return;
  }
  write(`$ ${line}`, false, "palette-echo");
  if (result.action) {
    palette.dialog.close();
    result.action();
    return;
  }
  if (result.play) {
    play(result.play);
    return;
  }
  result.lines.forEach((output) => write(output, result.error, result.className));
}

function execute(name, args) {
  if (Object.hasOwn(COMMANDS, name)) return COMMANDS[name](args);
  if (!Object.hasOwn(FUN, name)) return fail(`${name}: command not found (try help)`);
  if (!palette.installed) return print(`Command '${name}' not found, but can be installed with:`, `apt install ${FUN_PACKAGE.name}`);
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
        palette.dialog.close();
        action?.();
      },
    });
  } catch (error) {
    if (!signal.aborted) throw error;
    if (signal.reason === INTERRUPT) write("^C");
  } finally {
    palette.stream = null;
    palette.input.readOnly = false;
    if (palette.dialog.open) palette.input.focus();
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

function helpRow([usage, key]) {
  return `${usage.padEnd(HELP_COLUMN)}${label(`palette.help.${key}`)}`;
}

function funHelp() {
  return [
    ["fortune", "fortune"],
    ["uptime", "uptime"],
    ["ping pix", "ping"],
    ["iex", "iex"],
    ["git blame", "blame"],
    ["make coffee", "coffee"],
    [`hire ${candidate()}`, "hire"],
    ["sl", "sl"],
    ["matrix", "matrix"],
    ["vim", "vim"],
    ["rm -rf /", "rm"],
    ["exit", "exit"],
  ];
}

function funHelpRows() {
  const { name, version } = FUN_PACKAGE;
  return [helpRow([`# ${name} ${version}`, "funHeader"]), ...funHelp().map(helpRow)];
}

function candidate() {
  return palette.context.content.profile.name.split(" ")[0].toLowerCase();
}

function aptInstall([operation = "", ...packages]) {
  const { name, version } = FUN_PACKAGE;
  if (operation !== "install") return fail(`E: Invalid operation ${operation}`);
  if (packages.length === 0) return fail("E: No packages specified");
  const unknown = packages.find((requested) => requested !== name);
  if (unknown) return fail(`E: Unable to locate package ${unknown}`);
  if (palette.installed) {
    return print(`${name} is already the newest version (${version}).`, "0 upgraded, 0 newly installed, 0 to remove and 0 not upgraded.");
  }
  return stream(download);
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
  palette.installed = true;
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

async function pingPix(out) {
  out.write(`PING pix (${PIX_ADDRESS}) 56(84) bytes of data.`);
  for (let sequence = 1; sequence <= PING_COUNT; sequence += 1) {
    await out.wait(PING_MS);
    const seconds = (0.2 + Math.random() * 0.6).toFixed(1);
    out.write(`64 bytes from ${PIX_ADDRESS}: icmp_seq=${sequence} ttl=64 time=${seconds} s (${label("palette.fun.settled")})`);
  }
  out.write("--- pix ping statistics ---");
  out.write(`${PING_COUNT} packets transmitted, ${PING_COUNT} received, 0% packet loss, time ${(PING_COUNT - 1) * PING_MS}ms`);
  out.write(label("palette.fun.ping"));
}

async function hire(out) {
  out.write(label("palette.fun.hire"));
  await out.wait(LEAVE_MS);
  out.leave(() => {
    scrollToSection("contact");
    startMessage(label("palette.fun.hireSubject"));
  });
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

async function matrix(out) {
  out.write(label("palette.fun.matrix"));
  await out.wait(LEAVE_MS);
  out.leave(enterMatrix);
}

function enterMatrix() {
  palette.matrix?.();
  greenDots(true);
  const stopRain = reducedMotion.matches ? () => {} : startDigitalRain(MATRIX_MS);
  const timer = setTimeout(() => {
    greenDots(false);
    palette.matrix = null;
  }, MATRIX_MS);
  palette.matrix = () => {
    clearTimeout(timer);
    stopRain();
    greenDots(false);
  };
}

function greenDots(on) {
  document.documentElement.classList.toggle("is-matrix", on);
  palette.context.dotField.restyle();
}

async function logout(out) {
  out.write("logout");
  await out.wait(LEAVE_MS);
  out.leave();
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
