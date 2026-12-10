import { readPreference, savePreference } from "./storage.js";

const STORAGE_KEY = "portfolio-background";
export const BACKGROUND_DEFAULTS = Object.freeze({ mode: "lava", color: "auto", speed: 1, size: 1, opacity: 1 });
export const BACKGROUND_RANGES = { speed: [0.25, 4], size: [0.5, 1.4], opacity: [0, 1] };

export const BACKGROUND_COLORS = [
  { pt: "azul", en: "blue", hex: "#60a5fa" },
  { pt: "verde", en: "green", hex: "#80cf89" },
  { pt: "âmbar", en: "amber", hex: "#f2b14c" },
  { pt: "violeta", en: "violet", hex: "#ac8aef" },
  { pt: "rosa", en: "pink", hex: "#ed80af" },
  { pt: "ciano", en: "cyan", hex: "#62ccd4" },
  { pt: "vermelho", en: "red", hex: "#ef8176" },
];

export function backgroundPreset(hex) {
  return BACKGROUND_COLORS.find((color) => color.hex === hex);
}

export function colorToken(name) {
  return name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export function backgroundValue(key, value) {
  if (key === "mode") return ["rain", "lava"].includes(value) ? value : null;
  if (key === "color") {
    if (typeof value !== "string") return null;
    const token = colorToken(value);
    if (token === "auto") return token;
    return BACKGROUND_COLORS.find((color) => color.en === token || colorToken(color.pt) === token)?.hex ?? null;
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
        settings.color = backgroundPreset(value.toLowerCase())?.hex ?? BACKGROUND_DEFAULTS.color;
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
  savePreference(STORAGE_KEY, JSON.stringify(settings));
}
