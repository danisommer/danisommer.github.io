import { funInstalled } from "./fun.js";
import { readPreference, savePreference } from "./storage.js";

const STORAGE_KEY = "portfolio-background";
export const BACKGROUND_DEFAULTS = Object.freeze({ mode: "lava", color: "auto", speed: 1, size: 1, opacity: 1 });
export const BACKGROUND_MODES = ["lava", "rain"];
export const BACKGROUND_RANGES = { speed: [0.25, 4], size: [0.5, 1.4], opacity: [0, 1] };

export const BACKGROUND_COLORS = [
  { pt: "Azul", en: "Blue", hex: "#2e72b2", legacyHex: "#60a5fa" },
  { pt: "Verde", en: "Green", hex: "#2f7d49", legacyHex: "#80cf89" },
  { pt: "Âmbar", en: "Amber", hex: "#98641e", legacyHex: "#f2b14c" },
  { pt: "Violeta", en: "Violet", hex: "#835cb1", legacyHex: "#ac8aef" },
  { pt: "Rosa", en: "Pink", hex: "#a7527c", legacyHex: "#ed80af" },
  { pt: "Ciano", en: "Cyan", hex: "#127b82", legacyHex: "#62ccd4" },
  { pt: "Vermelho", en: "Red", hex: "#af5348", legacyHex: "#ef8176" },
];

export function backgroundPreset(hex) {
  return BACKGROUND_COLORS.find((color) => color.hex === hex);
}

export function colorToken(name) {
  return name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export function backgroundValue(key, value) {
  if (key === "mode") {
    if (value === "rain" && !funInstalled) return null;
    return BACKGROUND_MODES.includes(value) ? value : null;
  }
  if (key === "color") {
    if (typeof value !== "string") return null;
    const token = colorToken(value);
    if (token === "auto") return token;
    return BACKGROUND_COLORS.find((color) => colorToken(color.en) === token || colorToken(color.pt) === token)?.hex ?? null;
  }
  if (!Object.hasOwn(BACKGROUND_RANGES, key) || !/^(?:\d+\.?\d*|\.\d+)$/.test(value)) return null;
  const [min, max] = BACKGROUND_RANGES[key];
  const number = Number(value);
  return number >= min && number <= max ? number : null;
}

export function loadBackground() {
  const settings = { ...BACKGROUND_DEFAULTS };
  try {
    const saved = JSON.parse(readPreference(STORAGE_KEY));
    for (const key of Object.keys(settings)) {
      const value = saved?.[key];
      if (key === "color" && typeof value === "string" && value.startsWith("#")) {
        const hex = value.toLowerCase();
        const preset = BACKGROUND_COLORS.find((color) => color.hex === hex || color.legacyHex === hex);
        settings.color = preset?.hex ?? BACKGROUND_DEFAULTS.color;
      } else if (typeof value === "string" || typeof value === "number") {
        settings[key] = backgroundValue(key, value) ?? settings[key];
      }
    }
  } catch {
    // Uma preferência inválida não impede a página de abrir.
  }
  return settings;
}

export function saveBackground(settings) {
  const color = backgroundPreset(settings.color)?.en.toLowerCase() ?? "auto";
  savePreference(STORAGE_KEY, JSON.stringify({ ...settings, color }));
}
