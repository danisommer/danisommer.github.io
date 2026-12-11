import {
  ALREADY,
  COLORS,
  DEFAULTS,
  EFFECTS,
  PARAMS,
  appearance,
  effectLocked,
  onAppearanceChange,
  parseParam,
  resetPreferences,
  setColor,
  setEffect,
  setParams,
} from "../core/appearance.js";
import { h } from "../core/dom.js";
import { createDropdown } from "../core/dropdown.js";
import { funInstalled } from "../core/fun.js";
import { label } from "../core/i18n.js";
import { notify } from "../core/notice.js";

const RANGE_STEP = 0.05;
const panel = document.getElementById("site-settings");
let anchor = null;

const isOpen = () => panel.matches(":popover-open");

function position() {
  if (!anchor?.getClientRects().length) {
    panel.hidePopover();
    return;
  }
  const rect = anchor.getBoundingClientRect();
  const width = document.documentElement.clientWidth;
  const above = rect.top > window.innerHeight - rect.bottom;
  panel.style.right = Math.max(8, Math.min(width - panel.offsetWidth - 8, width - rect.right)) + "px";
  panel.style.top = above ? "auto" : rect.bottom + 6 + "px";
  panel.style.bottom = above ? window.innerHeight - rect.top + 6 + "px" : "auto";
  panel.style.maxHeight = Math.max(0, (above ? rect.top : window.innerHeight - rect.bottom) - 14) + "px";
}

function setupPanel() {
  for (const toggle of document.querySelectorAll(".settings-toggle")) {
    toggle.addEventListener("click", () => {
      anchor = toggle;
    });
  }
  document.addEventListener("click", (event) => {
    if (!isOpen() || panel.contains(event.target)) return;
    if (!event.target.closest(".settings-toggle, [data-theme-toggle], [data-lang]")) panel.hidePopover();
  }, true);
  document.body.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented || !isOpen()) return;
    event.preventDefault();
    const focused = panel.contains(document.activeElement);
    panel.hidePopover();
    if (focused) anchor?.focus();
  });
  panel.addEventListener("toggle", (event) => {
    if (event.newState !== "open") return;
    position();
    panel.querySelector("[role=combobox]").focus();
  });
  window.addEventListener("resize", () => {
    if (isOpen()) position();
  });
  window.addEventListener("scroll", (event) => {
    if (isOpen() && !panel.contains(event.target)) position();
  }, { capture: true, passive: true });
}

function mountDropdown(name, ids, prefix, onSelect) {
  const dropdown = createDropdown({
    id: `settings-${name}`,
    labelledby: `settings-${name}-label`,
    options: ids.map((value) => ({ value, key: prefix + value })),
    onSelect,
  });
  panel.querySelector(`[data-dropdown="${name}"]`).replaceWith(dropdown.element);
  return dropdown;
}

const RESETS = {
  color: { key: "settings.color", fresh: (state) => state.color === DEFAULTS.color, reset: () => setColor(DEFAULTS.color) },
  effect: { key: "settings.mode", fresh: (state) => state.effect === DEFAULTS.effect, reset: () => setEffect(DEFAULTS.effect) },
  ...Object.fromEntries(
    Object.keys(PARAMS).map((name) => [
      name,
      {
        key: `settings.${name}`,
        fresh: (state) => state.params[name] === DEFAULTS.params[name],
        reset: () => setParams({ [name]: DEFAULTS.params[name] }),
      },
    ])
  ),
};

function choose(apply, kind, value) {
  if (apply(value) !== ALREADY || !appearance().matrix.active) return;
  notify(() => label(`appearance.already.${kind}`, { name: label(`appearance.${kind}s.${value}`) }));
}

function addRange(key, [min, max]) {
  const id = "settings-" + key;
  const attrs = { name: key, min, max, "aria-labelledby": id };
  const range = h("input", { ...attrs, type: "range", step: RANGE_STEP });
  const number = h("input", { ...attrs, id: id + "-value", type: "number", step: "any", inputmode: "decimal" });
  const unit = key === "opacity" ? "" : "×";
  const bounds = h("span", { class: "settings-bounds" }, min + "–" + max + unit);
  const head = h("div", { class: "settings-head" },
    h("label", { id, for: id + "-value", "data-i18n": "settings." + key }),
    h("button", { type: "button", class: "settings-reset", "data-reset": key, hidden: true }, "↺"));
  return h("div", { class: "settings-range" }, head, bounds, range, number);
}

export function setup() {
  setupPanel();
  const color = mountDropdown("color", COLORS, "appearance.colors.", (value) => choose(setColor, "color", value));
  const effect = mountDropdown("effect", EFFECTS, "appearance.effects.", (value) => choose(setEffect, "effect", value));
  const hint = panel.querySelector("#settings-locked-hint");
  const ranges = panel.querySelector(".settings-ranges");
  ranges.append(...Object.entries(PARAMS).map(([key, limits]) => addRange(key, limits)));

  const syncLock = () => {
    const locked = effectLocked("rain");
    effect.lock("rain", locked ? "settings.rainLocked" : null, { subtle: () => funInstalled });
    hint.hidden = !locked;
    if (locked) effect.button.setAttribute("aria-describedby", hint.id);
    else effect.button.removeAttribute("aria-describedby");
  };
  const syncControls = () => {
    const state = appearance();
    color.set(state.color);
    effect.set(state.effect);
    for (const input of ranges.querySelectorAll("input")) input.value = state.params[input.name];
    for (const button of panel.querySelectorAll("[data-reset]")) button.hidden = RESETS[button.dataset.reset].fresh(state);
  };
  const controlOf = (name) => ({ color: color.button, effect: effect.button })[name] ?? ranges.querySelector(`input[type=range][name=${name}]`);
  const applyParam = ({ name, value }) => {
    const param = parseParam(name, value);
    if (param === null) syncControls();
    else setParams({ [name]: param });
  };

  ranges.addEventListener("input", ({ target }) => {
    if (target.type === "range") applyParam(target);
  });
  ranges.addEventListener("change", ({ target }) => {
    if (target.type === "number") applyParam(target);
  });
  panel.addEventListener("click", ({ target }) => {
    const button = target.closest("[data-reset]");
    if (!button) return;
    RESETS[button.dataset.reset].reset();
    if (button.hidden) controlOf(button.dataset.reset).focus();
  });
  panel.querySelector("[data-reset-preferences]").addEventListener("click", () => {
    if (resetPreferences() === ALREADY) notify(() => label("appearance.reset.already"));
  });
  onAppearanceChange((state, changed) => {
    if (changed.has("matrix")) syncLock();
    if (["color", "effect", "params"].some((key) => changed.has(key))) syncControls();
  });
  syncLock();
  syncControls();
}

export function render() {
  for (const button of document.querySelectorAll(".settings-toggle")) button.title = label("settings.title");
  for (const button of panel.querySelectorAll("[data-reset]")) {
    const text = label("settings.resetOne", { name: label(RESETS[button.dataset.reset].key) });
    button.setAttribute("aria-label", text);
    button.title = text;
  }
}
