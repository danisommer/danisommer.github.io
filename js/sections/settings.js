import { BACKGROUND_COLORS, BACKGROUND_DEFAULTS, BACKGROUND_MODES, BACKGROUND_RANGES, backgroundPreset, backgroundValue } from "../core/background.js";
import { funInstalled } from "../core/fun.js";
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

export function setup({ dotField }) {
  setupTriggers();
  const mode = panel.querySelector("[name=mode]");
  const color = panel.querySelector("[name=color]");
  mode.append(...BACKGROUND_MODES.map(choice));
  const rain = mode.querySelector('[value="rain"]');
  const hint = panel.querySelector("#settings-matrix-hint");
  const syncMatrix = () => {
    rain.disabled = !funInstalled;
    rain.dataset.i18n = funInstalled ? "settings.rain" : "settings.rainLocked";
    rain.textContent = label(rain.dataset.i18n);
    hint.hidden = funInstalled;
    if (funInstalled) mode.removeAttribute("aria-describedby");
    else mode.setAttribute("aria-describedby", hint.id);
  };
  syncMatrix();
  document.addEventListener("funinstalled", syncMatrix);
  color.append(choice("auto"), ...BACKGROUND_COLORS.map((preset) => h("option", { value: preset.en.toLowerCase() })));
  panel.querySelector(".settings-ranges").append(...Object.entries(BACKGROUND_RANGES).map(([key, limits]) => addRange(key, limits)));

  const syncBackground = () => {
    const settings = dotField.settings;
    mode.value = settings.mode;
    color.value = backgroundPreset(settings.color)?.en.toLowerCase() ?? "auto";
    for (const input of panel.querySelectorAll("input")) {
      if (input.type === "range" && sliderValue(input) === settings[input.name]) continue;
      input.value = settings[input.name];
    }
  };
  const applyBackground = (input) => {
    const value = backgroundValue(input.name, input.value);
    if (value !== null) dotField.configure({ [input.name]: value });
    else syncBackground();
  };

  panel.addEventListener("change", ({ target }) => {
    if (target === mode || target === color || target.type === "number") applyBackground(target);
  });
  panel.addEventListener("input", ({ target }) => {
    if (target.type === "range") dotField.configure({ [target.name]: sliderValue(target) });
  });
  panel.querySelector("[data-reset-background]").addEventListener("click", () => dotField.configure(BACKGROUND_DEFAULTS));
  document.addEventListener("backgroundchange", syncBackground);
  syncBackground();
}

export function render() {
  const language = getLanguage();
  const options = panel.querySelector("[name=color]").options;
  for (const preset of BACKGROUND_COLORS) {
    const option = Array.from(options).find((item) => item.value === preset.en.toLowerCase());
    option.textContent = preset[language];
  }
  for (const button of document.querySelectorAll(".settings-toggle")) button.title = label("settings.title");
}
