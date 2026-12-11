import { h } from "../core/dom.js";
import { label } from "../core/i18n.js";
import { mobileLayout } from "../core/layout.js";
import { readPreference, removePreference, savePreference } from "../core/storage.js";

const STORAGE_KEY = "portfolio-vim";
const SHORTCUTS = ["w", "wq", "q!"];

/**
 * Editor de notas do terminal: a nota fica salva neste navegador só com :w ou :wq; :q! descarta o que não foi salvo.
 * No layout mobile, tocar no texto no modo normal entra na inserção, e :w, :wq e :q! viram botões.
 */
export function createVim(dialog, shell, prompt) {
  const text = (key) => label("palette.fun.vim." + key);
  const buffer = h("textarea", { class: "vim-buffer", "data-i18n-aria-label": "palette.fun.vim.note", spellcheck: false });
  const status = h("p", { role: "status" });
  const button = (key) => h("button", { type: "button", class: "vim-key" }, key);
  const insert = button("i");
  const shortcuts = SHORTCUTS.map((name) => h("button", { type: "button", class: "vim-key vim-shortcut", "data-command": name }, ":" + name));
  const colon = button(":");
  const escape = button("Esc");
  const command = h("input", { class: "vim-input", type: "text", "data-i18n-aria-label": "palette.input", autocomplete: "off", autocapitalize: "off", spellcheck: false });
  const commandLine = h("form", { class: "vim-command" }, h("span", { "aria-hidden": "true" }, ":"), command,
    h("button", { type: "submit", class: "vim-key" }, "Enter"));
  const panel = h("div", { class: "vim-panel", hidden: true }, buffer, commandLine,
    h("div", { class: "vim-bar" }, status, insert, ...shortcuts, colon, escape));
  dialog.append(panel);

  let mode = "normal";
  let message = "";
  let saved = readPreference(STORAGE_KEY) ?? "";
  buffer.value = saved;

  function setMode(next, note = "") {
    mode = next;
    message = note;
    buffer.readOnly = mode !== "insert";
    commandLine.hidden = mode !== "command";
    for (const key of [insert, colon, ...shortcuts]) key.hidden = mode !== "normal";
    escape.hidden = mode === "normal";
    command.value = "";
    renderStatus();
    focus();
  }

  function renderStatus() {
    const modeLabel = (key) => h("span", { "data-i18n": "palette.fun.vim." + key }, text(key));
    const modeKey = mode === "normal" && mobileLayout.matches ? "normalMobile" : mode;
    status.replaceChildren(...(message ? [modeLabel(message), " "] : []), modeLabel(modeKey));
  }

  function focus() {
    (mode === "command" ? command : buffer).focus();
  }

  function leave() {
    panel.hidden = true;
    shell.hidden = false;
    if (dialog.open) prompt.focus();
  }

  function execute(name) {
    switch (name) {
      case "q":
        if (buffer.value !== saved) {
          setMode("normal", "unsaved");
          return;
        }
        break;
      case "q!":
        buffer.value = saved;
        break;
      case "w":
      case "wq":
        saved = buffer.value;
        savePreference(STORAGE_KEY, saved);
        if (name === "w") {
          setMode("normal", "saved");
          return;
        }
        break;
      default:
        setMode("command", "unknown");
        return;
    }
    leave();
  }

  commandLine.addEventListener("submit", (event) => {
    event.preventDefault();
    execute(command.value.trim());
  });
  for (const shortcut of shortcuts) shortcut.addEventListener("click", () => execute(shortcut.dataset.command));
  buffer.addEventListener("click", () => {
    if (mode !== "normal" || !mobileLayout.matches) return;
    buffer.blur();
    setMode("insert");
  });
  mobileLayout.addEventListener("change", renderStatus);
  insert.addEventListener("click", () => setMode("insert"));
  colon.addEventListener("click", () => setMode("command"));
  escape.addEventListener("click", () => setMode("normal"));
  panel.addEventListener("keydown", (event) => {
    if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "Escape") {
      event.preventDefault();
      setMode("normal");
    } else if (mode === "normal" && (event.key === "i" || event.key === ":")) {
      event.preventDefault();
      setMode(event.key === "i" ? "insert" : "command");
    }
  });
  dialog.addEventListener("close", leave);

  function open() {
    shell.hidden = true;
    panel.hidden = false;
    setMode("normal");
  }

  function forget() {
    saved = "";
    buffer.value = "";
    removePreference(STORAGE_KEY);
    if (!panel.hidden) leave();
  }

  return { open, leave, focus, forget };
}
