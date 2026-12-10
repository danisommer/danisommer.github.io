import { funInstalled } from "./fun.js";
import { readJSONPreference, readPreference, saveJSONPreference, savePreference } from "./storage.js";
import { record } from "./visit.js";

const STORAGE = { theme: "theme", color: "portfolio-color", background: "portfolio-background" };
const DECIMAL = /^(?:\d+\.?\d*|\.\d+)$/;

export const THEMES = ["dark", "light"];
export const COLORS = ["auto", "amber", "green", "blue", "violet", "rose"];
export const EFFECTS = ["lava", "rain", "focus"];
export const PARAMS = Object.freeze({ speed: [0.25, 4], size: [0.5, 1.4], opacity: [0, 1] });
export const DEFAULTS = Object.freeze({
  theme: "dark",
  color: "auto",
  effect: "lava",
  params: Object.freeze({ speed: 1, size: 1, opacity: 1 }),
});

export const CHANGED = "changed";
export const ALREADY = "already";
export const LOCKED = "locked";

const state = load();
const listeners = new Set();

/**
 * Aparência do site: tema, cor do site, efeito do fundo e parâmetros do efeito. É o único lugar que guarda, valida e salva
 * essas escolhas; terminal, menu e cabeçalho só pedem mudanças por estas funções e mostram o resultado
 * (CHANGED, ALREADY ou LOCKED). Quem desenha ou aplica a aparência escuta `onAppearanceChange`.
 */
export function appearance() {
  return { ...state, params: { ...state.params } };
}

/** Chama `listener(estado, chaves alteradas, contexto)` a cada mudança; o contexto traz, por exemplo, a `origin` do tema. */
export function onAppearanceChange(listener) {
  listeners.add(listener);
}

/** Troca o tema; `origin` é o elemento de onde a transição se espalha. */
export function setTheme(theme, { origin } = {}) {
  expect(THEMES.includes(theme), "Tema", theme);
  return update({ theme }, { origin });
}

/** Troca a cor do site (destaques e efeito do fundo); "auto" usa os destaques padrão e o efeito na cor do texto. */
export function setColor(color) {
  expect(COLORS.includes(color), "Cor", color);
  return update({ color });
}

/** Troca o efeito do fundo; um efeito ainda bloqueado não muda nada e devolve LOCKED. */
export function setEffect(effect) {
  expect(EFFECTS.includes(effect), "Efeito", effect);
  if (effectLocked(effect)) return LOCKED;
  return update({ effect });
}

/** Ajusta um ou mais parâmetros (`{ speed: 2 }`), cada um dentro da faixa de `PARAMS`. */
export function setParams(changes) {
  for (const [name, value] of Object.entries(changes)) expect(parseParam(name, value) === value, `Parâmetro ${name}`, value);
  return update({ params: { ...state.params, ...changes } });
}

/** Volta o fundo ao padrão (efeito e parâmetros); a cor do site não muda. */
export function resetBackground() {
  return update({ effect: DEFAULTS.effect, params: DEFAULTS.params });
}

export function effectLocked(effect) {
  return effect === "rain" && !funInstalled;
}

/** Valida um efeito digitado ou salvo; null se não existir. */
export function parseEffect(raw) {
  return EFFECTS.includes(raw) ? raw : null;
}

/** Valida uma cor digitada ou salva (um dos ids de `COLORS`); null se não existir. */
export function parseColor(raw) {
  return COLORS.includes(raw) ? raw : null;
}

/** Valida um parâmetro digitado ou salvo (número decimal com ponto, dentro da faixa); null fora disso. */
export function parseParam(name, raw) {
  if (!Object.hasOwn(PARAMS, name)) return null;
  const text = typeof raw === "number" ? String(raw) : raw;
  if (typeof text !== "string" || !DECIMAL.test(text)) return null;
  const value = Number(text);
  const [min, max] = PARAMS[name];
  return value >= min && value <= max ? value : null;
}

function update(changes, context = {}) {
  const changed = new Set(Object.keys(changes).filter((key) => !equal(state[key], changes[key])));
  if (changed.size === 0) return ALREADY;

  for (const key of changed) state[key] = changes[key];
  persist(changed);
  if (changed.has("theme")) record("theme.change", { value: state.theme });
  const snapshot = appearance();
  listeners.forEach((listener) => listener(snapshot, changed, context));
  return CHANGED;
}

function persist(changed) {
  if (changed.has("theme")) savePreference(STORAGE.theme, state.theme);
  if (changed.has("color")) savePreference(STORAGE.color, state.color);
  if (changed.has("effect") || changed.has("params")) saveJSONPreference(STORAGE.background, { effect: state.effect, ...state.params });
}

function load() {
  const background = readJSONPreference(STORAGE.background);
  const effect = parseEffect(background?.effect);
  return {
    theme: readPreference(STORAGE.theme) === "light" ? "light" : "dark",
    color: parseColor(readPreference(STORAGE.color)) ?? DEFAULTS.color,
    effect: effect !== null && !effectLocked(effect) ? effect : DEFAULTS.effect,
    params: Object.fromEntries(
      Object.entries(DEFAULTS.params).map(([name, fallback]) => [name, parseParam(name, background?.[name]) ?? fallback])
    ),
  };
}

function equal(current, next) {
  if (typeof current !== "object") return current === next;
  return Object.keys(current).every((key) => current[key] === next[key]);
}

function expect(valid, what, value) {
  if (!valid) throw new Error(`${what} inválido: ${value}`);
}
