import { h } from "../core/dom.js";
import { label } from "../core/i18n.js";
import { readPreference, removePreference, savePreference } from "../core/storage.js";

const STORAGE_KEY = "portfolio-vim";

/** Editor de notas do terminal: a nota fica salva neste navegador só com :w ou :wq; :q! descarta o que não foi salvo. */
export function createVim(dialog, shell, prompt) {
  const text = (key) => label("palette.fun.vim." + key);
  const buffer = h("textarea", { class: "vim-buffer", "data-i18n-aria-label": "palette.fun.vim.note", spellcheck: false });
  const status = h("p", { role: "status" });
  const button = (key) => h("button", { type: "button", class: "vim-key" }, key);
  const insert = button("i");
  const colon = button(":");
  const escape = button("Esc");
  const command = h("input", { class: "vim-input", type: "text", "data-i18n-aria-label": "palette.input", autocomplete: "off", autocapitalize: "off", spellcheck: false });
  const commandLine = h("form", { class: "vim-command" }, h("span", { "aria-hidden": "true" }, ":"), command,
    h("button", { type: "submit", class: "vim-key" }, "Enter"));
  const panel = h("div", { class: "vim-panel", hidden: true }, buffer, commandLine,
    h("div", { class: "vim-bar" }, status, insert, colon, escape));
  dialog.append(panel);

  let mode = "normal";
  let saved = readPreference(STORAGE_KEY) ?? "";
  buffer.value = saved;

  function setMode(next, message = "") {
    mode = next;
    buffer.readOnly = mode !== "insert";
    commandLine.hidden = mode !== "command";
    insert.hidden = colon.hidden = mode !== "normal";
    escape.hidden = mode === "normal";
    command.value = "";
    const modeLabel = (key) => h("span", { "data-i18n": "palette.fun.vim." + key }, text(key));
    status.replaceChildren(...(message ? [modeLabel(message), " "] : []), modeLabel(mode));
    focus();
  }

  function focus() {
    (mode === "command" ? command : buffer).focus();
  }

  function leave() {
    panel.hidden = true;
    shell.hidden = false;
    if (dialog.open) prompt.focus();
  }

  function execute(event) {
    event.preventDefault();
    const name = command.value.trim();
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

  commandLine.addEventListener("submit", execute);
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
