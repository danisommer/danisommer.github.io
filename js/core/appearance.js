import { funInstalled } from "./fun.js";
import { readJSONPreference, readPreference, removePreference, saveJSONPreference, savePreference } from "./storage.js";
import { record } from "./visit.js";

const STORAGE = { theme: "theme", color: "portfolio-color", background: "portfolio-background", matrix: "portfolio-matrix" };
const LOOK = ["theme", "color", "effect"];
const DECIMAL = /^(?:\d+\.?\d*|\.\d+)$/;

export const THEMES = ["dark", "light"];
export const COLORS = ["auto", "amber", "green", "blue", "violet", "rose"];
export const EFFECTS = ["lava", "focus", "galton", "sort", "rain"];
export const PARAMS = Object.freeze({ speed: [0.25, 4], size: [0.5, 1.4], opacity: [0, 1] });
export const DEFAULTS = Object.freeze({
  color: "auto",
  effect: "lava",
  params: Object.freeze({ speed: 1, size: 1, opacity: 1 }),
});

const MATRIX = Object.freeze({ theme: "dark", color: "auto", effect: "rain", params: DEFAULTS.params });
const OUTSIDE = Object.freeze({ unlocked: true, active: false, saved: null });
const SEALED = Object.freeze({ unlocked: false, active: false, saved: null });

export const CHANGED = "changed";
export const ALREADY = "already";
export const LOCKED = "locked";

const systemLight = window.matchMedia("(prefers-color-scheme: light)");
let themeChosen = THEMES.includes(readPreference(STORAGE.theme));
const state = load();
const listeners = new Set();
systemLight.addEventListener("change", followSystem);

/**
 * Aparência do site: tema, cor do site, efeito do fundo, parâmetros do efeito e o modo Matrix (`matrix`: `unlocked`,
 * `active` e `saved`, a aparência de antes de entrar). É o único lugar que guarda, valida e salva essas escolhas;
 * terminal, menu e cabeçalho só pedem mudanças por estas funções e mostram o resultado (CHANGED, ALREADY ou LOCKED).
 * Quem desenha ou aplica a aparência escuta `onAppearanceChange`. No modo Matrix, trocar tema, cor ou efeito por outro
 * valor sai do modo e mantém o que está na tela com a troca; os parâmetros nunca tiram do modo. Até alguém escolher um
 * tema, ele acompanha o do sistema, também quando o sistema muda, e não é salvo; o modo Matrix, sempre escuro, não
 * conta como escolha.
 */
export function appearance() {
  return { ...state, params: { ...state.params }, matrix: { ...state.matrix } };
}

/**
 * Chama `listener(estado, chaves alteradas, contexto)` a cada mudança; o contexto traz a `origin` (o elemento de onde a
 * troca foi pedida, quando quem pediu a informou), `reset` quando a mudança veio de `resetPreferences` e, quando uma
 * troca tirou do modo Matrix, o que foi (`matrixLeftBy`: "theme", "color", "effect" ou "reset").
 */
export function onAppearanceChange(listener) {
  listeners.add(listener);
}

/** Troca o tema e o salva como escolha, que passa a valer no lugar do tema do sistema; `origin` é o elemento de onde a transição se espalha. */
export function setTheme(theme, { origin } = {}) {
  expect(THEMES.includes(theme), "Tema", theme);
  if (theme === state.theme) return ALREADY;
  themeChosen = true;
  return update({ theme }, { origin });
}

/**
 * Troca a cor do site (destaques e efeito do fundo); "auto" usa os destaques padrão e o efeito na cor do texto. Nesta e
 * nas trocas abaixo, `origin` é o elemento de onde a troca foi pedida.
 */
export function setColor(color, { origin } = {}) {
  expect(COLORS.includes(color), "Cor", color);
  return update({ color }, { origin });
}

/** Troca o efeito do fundo; um efeito ainda bloqueado não muda nada e devolve LOCKED. */
export function setEffect(effect, { origin } = {}) {
  expect(EFFECTS.includes(effect), "Efeito", effect);
  if (effectLocked(effect)) return LOCKED;
  return update({ effect }, { origin });
}

/** Ajusta um ou mais parâmetros (`{ speed: 2 }`), cada um dentro da faixa de `PARAMS`. */
export function setParams(changes, { origin } = {}) {
  for (const [name, value] of Object.entries(changes)) expect(parseParam(name, value) === value, `Parâmetro ${name}`, value);
  return update({ params: { ...state.params, ...changes } }, { origin });
}

/**
 * Volta cor, efeito e parâmetros ao padrão. O tema fica como está, porque o padrão dele depende de quem visita. No modo
 * Matrix, troca o efeito e sai dele.
 */
export function resetPreferences({ origin } = {}) {
  return update({ color: DEFAULTS.color, effect: DEFAULTS.effect, params: DEFAULTS.params }, { reset: true, origin });
}

/**
 * Volta um ajuste ao padrão: "color", "effect" ou um parâmetro de `PARAMS`. Vale como qualquer troca dele (trocar o
 * efeito no modo Matrix sai do modo).
 */
export function resetSetting(name, options = {}) {
  if (name === "color") return setColor(DEFAULTS.color, options);
  if (name === "effect") return setEffect(DEFAULTS.effect, options);
  expect(Object.hasOwn(PARAMS, name), "Ajuste", name);
  return setParams({ [name]: DEFAULTS.params[name] }, options);
}

/** Se um ajuste ("color", "effect" ou um parâmetro) está no padrão em `state`. */
export function atDefault(name, state = appearance()) {
  if (name === "color" || name === "effect") return state[name] === DEFAULTS[name];
  expect(Object.hasOwn(PARAMS, name), "Ajuste", name);
  return state.params[name] === DEFAULTS.params[name];
}

/** A cor que está na tela em `state`: no modo Matrix, a automática vira "green", como em `css/tokens.css`. */
export function shownColor(state = appearance()) {
  return state.matrix.active && state.color === "auto" ? "green" : state.color;
}

/**
 * Entra no modo Matrix: guarda a aparência atual e aplica tema escuro, cor automática (que vira verde no modo), Matrix
 * Rain e os parâmetros padrão; a primeira entrada libera o Matrix Rain para sempre. LOCKED sem o pacote fun; ALREADY se
 * o modo já estiver ativo, sem tocar no que foi guardado.
 */
export function enterMatrix({ origin } = {}) {
  if (!funInstalled) return LOCKED;
  if (state.matrix.active) return ALREADY;
  return update({ ...MATRIX, matrix: { unlocked: true, active: true, saved: look(state) } }, { origin });
}

/** Sai do modo Matrix e volta à aparência guardada na entrada; ALREADY fora do modo. */
export function leaveMatrix({ origin } = {}) {
  if (!state.matrix.active) return ALREADY;
  return update({ ...beforeMatrix(), matrix: OUTSIDE }, { origin });
}

/**
 * Esquece tudo o que o modo Matrix deixou (o pacote fun foi removido): sai do modo, se estiver nele, de volta à aparência
 * guardada, bloqueia o Matrix Rain de novo (um fundo de chuva vira Lava Lamps) e apaga o que estava salvo dele.
 */
export function forgetMatrix({ origin } = {}) {
  const kept = state.matrix.active ? beforeMatrix() : look(state);
  return update({ ...kept, effect: kept.effect === "rain" ? DEFAULTS.effect : kept.effect, matrix: SEALED }, { origin });
}

/** O Matrix Rain fica bloqueado até a primeira entrada no modo Matrix. */
export function effectLocked(effect) {
  return effect === "rain" && !state.matrix.unlocked;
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

function update(requested, context = {}) {
  const changed = new Set(Object.keys(requested).filter((key) => !equal(state[key], requested[key])));
  if (changed.size === 0) return ALREADY;
  const swap = state.matrix.active && !changed.has("matrix") ? LOOK.find((key) => changed.has(key)) : undefined;
  const cause = swap && context.reset ? "reset" : swap;
  const changes = cause ? { ...requested, matrix: OUTSIDE } : requested;
  if (cause) changed.add("matrix");
  const wasActive = state.matrix.active;

  for (const key of changed) state[key] = changes[key];
  persist(changed);
  if (changed.has("theme")) record("theme.change", { value: state.theme });
  if (state.matrix.active !== wasActive) record(state.matrix.active ? "matrix.on" : "matrix.off");
  const snapshot = appearance();
  const told = cause ? { ...context, matrixLeftBy: cause } : context;
  listeners.forEach((listener) => listener(snapshot, changed, told));
  return CHANGED;
}

/** Sem tema escolhido, acompanha o do sistema; no modo Matrix, sempre escuro, a troca fica para a saída dele. */
function followSystem() {
  if (themeChosen || state.matrix.active) return;
  update({ theme: systemTheme() });
}

function systemTheme() {
  return systemLight.matches ? "light" : "dark";
}

/** A aparência guardada na entrada do modo Matrix, com o tema do sistema de agora se nenhum tema foi escolhido. */
function beforeMatrix() {
  const saved = state.matrix.saved;
  return themeChosen ? saved : { ...saved, theme: systemTheme() };
}

function persist(changed) {
  if (changed.has("theme") && themeChosen) savePreference(STORAGE.theme, state.theme);
  if (changed.has("color")) savePreference(STORAGE.color, state.color);
  if (changed.has("effect") || changed.has("params")) saveJSONPreference(STORAGE.background, { effect: state.effect, ...state.params });
  if (changed.has("matrix") && state.matrix.unlocked) saveJSONPreference(STORAGE.matrix, state.matrix);
  else if (changed.has("matrix")) removePreference(STORAGE.matrix);
}

function load() {
  const background = readJSONPreference(STORAGE.background);
  const matrix = loadMatrix(readJSONPreference(STORAGE.matrix));
  const saved = { theme: readPreference(STORAGE.theme), color: readPreference(STORAGE.color), effect: background?.effect, params: background };
  const current = look(saved, matrix.unlocked);
  return { ...current, theme: matrix.active ? MATRIX.theme : current.theme, matrix };
}

function loadMatrix(saved) {
  const unlocked = saved?.unlocked === true;
  const active = unlocked && saved.active === true;
  return { unlocked, active, saved: active ? look(saved.saved ?? {}) : null };
}

/**
 * Tema, cor, efeito e parâmetros válidos a partir de valores salvos; o que não valer (ou um Matrix Rain ainda bloqueado)
 * cai no padrão, e o tema, no do sistema.
 */
function look({ theme, color, effect, params }, rainUnlocked = true) {
  const chosen = parseEffect(effect);
  return {
    theme: THEMES.includes(theme) ? theme : systemTheme(),
    color: parseColor(color) ?? DEFAULTS.color,
    effect: chosen !== null && (chosen !== "rain" || rainUnlocked) ? chosen : DEFAULTS.effect,
    params: Object.fromEntries(
      Object.entries(DEFAULTS.params).map(([name, fallback]) => [name, parseParam(name, params?.[name]) ?? fallback])
    ),
  };
}

function equal(current, next) {
  if (typeof current !== "object" || current === null) return current === next;
  return Object.keys(current).every((key) => current[key] === next[key]);
}

function expect(valid, what, value) {
  if (!valid) throw new Error(`${what} inválido: ${value}`);
}
