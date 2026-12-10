import {
  ALREADY,
  COLORS,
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

const PLURAL = { color: "colors", effect: "effects" };

function choose(apply, kind, value) {
  if (apply(value) !== ALREADY || !appearance().matrix.active) return;
  notify(label(`appearance.already.${kind}`, { name: label(`appearance.${PLURAL[kind]}.${value}`) }));
}

function addRange(key, [min, max]) {
  const id = "settings-" + key;
  const attrs = { name: key, min, max, "aria-labelledby": id };
  const range = h("input", { ...attrs, type: "range", step: RANGE_STEP });
  const number = h("input", { ...attrs, id: id + "-value", type: "number", step: "any", inputmode: "decimal" });
  const unit = key === "opacity" ? "" : "×";
  const bounds = h("span", { class: "settings-bounds" }, min + "–" + max + unit);
  return h("div", { class: "settings-range" },
    h("label", { id, for: id + "-value", "data-i18n": "settings." + key }), bounds, range, number);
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
    effect.lock("rain", locked ? "settings.rainLocked" : null);
    hint.hidden = !locked;
    if (locked) effect.button.setAttribute("aria-describedby", hint.id);
    else effect.button.removeAttribute("aria-describedby");
  };
  const syncControls = () => {
    const state = appearance();
    color.set(state.color);
    effect.set(state.effect);
    for (const input of ranges.querySelectorAll("input")) input.value = state.params[input.name];
  };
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
  panel.querySelector("[data-reset-preferences]").addEventListener("click", () => {
    if (resetPreferences() === ALREADY) notify(label("appearance.reset.already"));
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
}
