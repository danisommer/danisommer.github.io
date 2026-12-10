import {
  BACKGROUND_COLORS,
  EFFECTS,
  PARAMS,
  appearance,
  effectLocked,
  onAppearanceChange,
  parseColor,
  parseEffect,
  parseParam,
  resetBackground,
  setColor,
  setEffect,
  setParams,
} from "../core/appearance.js";
import { h, svg } from "../core/dom.js";
import { getLanguage, label } from "../core/i18n.js";

const panel = document.getElementById("site-settings");
let anchor;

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

function setupTriggers() {
  for (const themeButton of document.querySelectorAll("[data-theme-toggle]")) {
    const glyph = svg("svg", { width: 16, height: 16, viewBox: "0 0 20 20", fill: "none", stroke: "currentColor", "stroke-width": 1.5, "aria-hidden": true },
      svg("path", { d: "M2 6h5m4 0h7M2 14h9m4 0h3" }),
      svg("circle", { cx: 9, cy: 6, r: 2 }), svg("circle", { cx: 13, cy: 14, r: 2 }));
    const button = h("button", { type: "button", class: "theme-toggle settings-toggle", popovertarget: panel.id,
      "aria-haspopup": "dialog", "data-i18n-aria-label": "settings.title" }, glyph);
    themeButton.after(button);
    button.addEventListener("click", () => { anchor = button; });
  }
  document.addEventListener("click", (event) => {
    if (!panel.matches(":popover-open") || panel.contains(event.target)) return;
    if (!event.target.closest(".settings-toggle, [data-theme-toggle], [data-lang]")) panel.hidePopover();
  }, true);
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !panel.matches(":popover-open")) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    panel.hidePopover();
    anchor?.focus();
  }, true);
  panel.addEventListener("toggle", () => {
    if (panel.matches(":popover-open")) position();
  });
  window.addEventListener("resize", () => {
    if (panel.matches(":popover-open")) position();
  });
  window.addEventListener("scroll", (event) => {
    if (panel.matches(":popover-open") && !panel.contains(event.target)) position();
  }, { capture: true, passive: true });
}

function choice(value) {
  return h("option", { value, "data-i18n": "settings." + value });
}

function addRange(key, limits) {
  const [min, max] = limits;
  const id = "settings-" + key;
  const attrs = { name: key, min, max, step: "any", "aria-labelledby": id };
  const range = h("input", { ...attrs, type: "range" });
  const number = h("input", { ...attrs, id: id + "-value", type: "number", inputmode: "decimal" });
  const unit = key === "opacity" ? "" : "×";
  const bounds = h("span", { class: "settings-bounds" }, min + "–" + max + unit);
  return h("div", { class: "settings-range" },
    h("label", { id, for: id + "-value", "data-i18n": "settings." + key }), bounds, range, number);
}

function sliderValue(input) {
  const value = input.valueAsNumber * 100;
  return Math.trunc(value + Number.EPSILON * value) / 100;
}

const APPLY = {
  mode: (raw) => {
    const effect = parseEffect(raw);
    return effect === null ? null : setEffect(effect);
  },
  color: (raw) => {
    const color = parseColor(raw);
    return color === null ? null : setColor(color);
  },
};

function applyControl({ name, value }) {
  if (Object.hasOwn(APPLY, name)) return APPLY[name](value);
  const param = parseParam(name, value);
  return param === null ? null : setParams({ [name]: param });
}

export function setup() {
  setupTriggers();
  const mode = panel.querySelector("[name=mode]");
  const color = panel.querySelector("[name=color]");
  mode.append(...EFFECTS.map(choice));
  const rain = mode.querySelector('[value="rain"]');
  const hint = panel.querySelector("#settings-matrix-hint");
  const syncMatrix = () => {
    const locked = effectLocked("rain");
    rain.disabled = locked;
    rain.dataset.i18n = locked ? "settings.rainLocked" : "settings.rain";
    rain.textContent = label(rain.dataset.i18n);
    hint.hidden = !locked;
    if (locked) mode.setAttribute("aria-describedby", hint.id);
    else mode.removeAttribute("aria-describedby");
  };
  syncMatrix();
  document.addEventListener("funinstalled", syncMatrix);
  color.append(choice("auto"), ...BACKGROUND_COLORS.map((preset) => h("option", { value: preset.id })));
  panel.querySelector(".settings-ranges").append(...Object.entries(PARAMS).map(([key, limits]) => addRange(key, limits)));

  const syncBackground = () => {
    const { effect, color: current, params } = appearance();
    mode.value = effect;
    color.value = current;
    for (const input of panel.querySelectorAll("input")) {
      if (input.type === "range" && sliderValue(input) === params[input.name]) continue;
      input.value = params[input.name];
    }
  };
  const apply = (control) => {
    if (applyControl(control) === null) syncBackground();
  };

  panel.addEventListener("change", ({ target }) => {
    if (target === mode || target === color || target.type === "number") apply(target);
  });
  panel.addEventListener("input", ({ target }) => {
    if (target.type === "range") setParams({ [target.name]: sliderValue(target) });
  });
  panel.querySelector("[data-reset-background]").addEventListener("click", resetBackground);
  onAppearanceChange((state, changed) => {
    if (["color", "effect", "params"].some((key) => changed.has(key))) syncBackground();
  });
  syncBackground();
}

export function render() {
  const language = getLanguage();
  const options = panel.querySelector("[name=color]").options;
  for (const preset of BACKGROUND_COLORS) {
    const option = Array.from(options).find((item) => item.value === preset.id);
    option.textContent = preset[language];
  }
  for (const button of document.querySelectorAll(".settings-toggle")) button.title = label("settings.title");
}
