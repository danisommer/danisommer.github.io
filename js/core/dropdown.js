import { corrupt } from "./decode.js";
import { h } from "./dom.js";
import { label } from "./i18n.js";

const TYPEAHEAD_MS = 500;
const PAGE = 10;

/**
 * Lista de escolha do site (combobox só de seleção, no padrão WAI-ARIA APG): um campo com o valor atual que abre, logo
 * abaixo e no fluxo do conteúdo, as opções no estilo das sugestões do terminal, com `*` na atual. Setas, Home/End,
 * PageUp/PageDown e as letras iniciais movem a opção ativa; Enter, Espaço, Alt+↑ e Tab escolhem; Esc fecha sem escolher
 * e não deixa a tecla fechar mais nada. O rótulo de cada opção é texto comum de `data-i18n`, então a troca de idioma o
 * embaralha como o resto da página. `onSelect(valor)` é chamado a cada escolha, inclusive da opção atual: quem cria a
 * lista decide o que fazer e mostra o resultado com `set(valor)`. `lock(valor, chave, { subtle })` deixa uma opção
 * corrompida (`corrupt` de decode.js, com o mesmo `subtle`): ela aparece e recebe foco, mas é anunciada pelo texto de
 * `chave` e não pode ser escolhida; `lock(valor, null)` a libera.
 */
export function createDropdown({ id, labelledby, options, onSelect }) {
  const keys = new Map(options.map((option) => [option.value, option.key]));
  const value = h("span", { class: "dropdown-value" });
  const button = h(
    "div",
    {
      class: "dropdown-button",
      id,
      role: "combobox",
      tabindex: "0",
      "aria-haspopup": "listbox",
      "aria-expanded": "false",
      "aria-controls": `${id}-list`,
      "aria-labelledby": labelledby,
    },
    value,
    h("span", { class: "dropdown-caret", "aria-hidden": "true" }, "▾")
  );
  const items = options.map((option) =>
    h("li", { role: "option", id: `${id}-${option.value}`, "aria-selected": "false", "data-value": option.value, "data-i18n": option.key })
  );
  const list = h("ul", { class: "palette-options dropdown-list", id: `${id}-list`, role: "listbox", "aria-labelledby": labelledby, tabindex: "-1", hidden: true }, ...items);
  const state = { current: null, active: -1, typed: "", typedAt: 0, locks: new Map() };

  const isOpen = () => !list.hidden;
  const indexOf = (target) => Math.max(0, items.findIndex((item) => item.dataset.value === target));

  const activate = (index) => {
    state.active = Math.max(0, Math.min(items.length - 1, index));
    items.forEach((item, position) => item.setAttribute("aria-selected", String(position === state.active)));
    button.setAttribute("aria-activedescendant", items[state.active].id);
    items[state.active].scrollIntoView({ block: "nearest" });
  };

  const open = (index = indexOf(state.current)) => {
    list.hidden = false;
    button.setAttribute("aria-expanded", "true");
    activate(index);
  };

  const close = () => {
    list.hidden = true;
    button.setAttribute("aria-expanded", "false");
    button.removeAttribute("aria-activedescendant");
    state.active = -1;
  };

  const choose = (index) => {
    const item = items[index];
    if (item.getAttribute("aria-disabled") === "true") return;
    close();
    onSelect(item.dataset.value);
  };

  const typeahead = (char) => {
    const now = performance.now();
    state.typed = (now - state.typedAt < TYPEAHEAD_MS ? state.typed : "") + char.toLowerCase();
    state.typedAt = now;
    const start = isOpen() ? state.active : indexOf(state.current);
    const from = state.typed.length > 1 ? start : start + 1;
    const match = [...items.slice(from), ...items.slice(0, from)].find((item) => spokenName(item).toLowerCase().startsWith(state.typed));
    if (!match) return;
    if (isOpen()) activate(items.indexOf(match));
    else open(items.indexOf(match));
  };

  const closedKeys = {
    ArrowDown: () => open(),
    ArrowUp: () => open(),
    Enter: () => open(),
    " ": () => open(),
    Home: () => open(0),
    End: () => open(items.length - 1),
  };
  const openKeys = {
    ArrowDown: () => activate(state.active + 1),
    ArrowUp: (event) => (event.altKey ? choose(state.active) : activate(state.active - 1)),
    Home: () => activate(0),
    End: () => activate(items.length - 1),
    PageDown: () => activate(state.active + PAGE),
    PageUp: () => activate(state.active - PAGE),
    Enter: () => choose(state.active),
    " ": () => choose(state.active),
    Escape: () => close(),
  };

  button.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey) return;
    const handlers = isOpen() ? openKeys : closedKeys;
    if (Object.hasOwn(handlers, event.key)) {
      event.preventDefault();
      handlers[event.key](event);
    } else if (event.key === "Tab" && isOpen()) {
      choose(state.active);
      close();
    } else if (event.key.length === 1 && !event.altKey) {
      event.preventDefault();
      typeahead(event.key);
    }
  });
  button.addEventListener("click", () => (isOpen() ? close() : open()));
  button.addEventListener("blur", close);
  list.addEventListener("mousedown", (event) => event.preventDefault());
  list.addEventListener("click", (event) => {
    const item = event.target.closest("[role=option]");
    if (item) choose(items.indexOf(item));
  });

  const set = (next) => {
    if (!keys.has(next)) throw new Error(`Opção inexistente na lista ${id}: ${next}`);
    state.current = next;
    value.dataset.i18n = keys.get(next);
    value.textContent = label(keys.get(next));
    items.forEach((item) => item.toggleAttribute("data-current", item.dataset.value === next));
  };

  const corruptOption = (item, lockedKey, subtle) => {
    const glitch = h("span");
    item.removeAttribute("data-i18n");
    item.setAttribute("aria-disabled", "true");
    item.dataset.i18nAriaLabel = lockedKey;
    item.setAttribute("aria-label", label(lockedKey));
    item.replaceChildren(glitch);
    state.locks.set(item.dataset.value, corrupt(glitch, () => label(keys.get(item.dataset.value)), { subtle }));
  };

  const releaseOption = (item) => {
    const key = keys.get(item.dataset.value);
    item.removeAttribute("aria-disabled");
    item.removeAttribute("aria-label");
    item.removeAttribute("data-i18n-aria-label");
    item.dataset.i18n = key;
    item.textContent = label(key);
  };

  const lock = (target, lockedKey, { subtle } = {}) => {
    if (!keys.has(target)) throw new Error(`Opção inexistente na lista ${id}: ${target}`);
    const item = items[indexOf(target)];
    state.locks.get(target)?.();
    state.locks.delete(target);
    if (lockedKey === null) releaseOption(item);
    else corruptOption(item, lockedKey, subtle);
  };

  return { element: h("div", { class: "dropdown" }, button, list), button, set, lock };
}

function spokenName(item) {
  return item.getAttribute("aria-label") ?? item.textContent;
}
