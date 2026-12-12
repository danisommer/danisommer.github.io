import { h } from "./dom.js";

const TICK_MS = 40;
const DURATION = { base: 250, perChar: 1.5, min: 320, max: 700 };
const STAGGER_MS = 180;
const SKIP =
  "script, style, noscript, textarea, select, .decode-layer, .is-corrupted, .visually-hidden, .section-command, .visit-log-lines, .visit-log-latest, .palette-output > :not(.palette-welcome)";
const GLYPHS = {
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  lower: "abcdefghijklmnopqrstuvwxyz",
  digit: "0123456789",
  noise: "#%&*+=/\\<>?!",
};
const CORRUPT = { tick: 70, noise: 0.25, still: 0.6, range: [0.15, 1], waves: [0.0009, 0.0023], drift: 0.03, hop: 450 };

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const active = new Set();
const corrupted = new Set();
let corruptTimer = null;

/** Textos visíveis na janela agora; passe o resultado para `decodeChanged` depois de trocar o conteúdo. */
export function visibleTexts() {
  return new Set(visibleTextNodes().map((node) => node.data.trim()));
}

/** Decodifica os textos visíveis que não estavam em `previous` (ex.: depois de trocar o idioma), em onda de cima para baixo. */
export function decodeChanged(previous) {
  active.forEach((finish) => finish());
  decodeNodes(
    visibleTextNodes().filter((node) => !previous.has(node.data.trim())),
    { stagger: true }
  );
}

/**
 * Mostra cada nó de texto "se decodificando": uma camada aria-hidden por cima, com letras aleatórias (mantendo
 * maiúsculas, minúsculas, números, espaços e pontuação) que viram o texto real da esquerda para a direita. O texto
 * real fica no DOM e define o layout o tempo todo. Sem efeito com movimento reduzido.
 */
export function decodeNodes(nodes, { duration, stagger = false } = {}) {
  if (reducedMotion.matches || nodes.length === 0) return;

  const wrapped = nodes.map(wrap);
  wrapped.forEach((job) => measure(job, { duration, stagger }));
  wrapped.filter((job) => !job.box).forEach(unwrap);
  const jobs = wrapped.filter((job) => job.box);
  jobs.forEach(place);

  const started = performance.now();
  const tick = () => {
    const elapsed = performance.now() - started;
    const pending = jobs.filter((job) => !job.done);
    pending.forEach((job) => paint(job, elapsed));
    if (pending.length === 0) finish();
  };
  const finish = () => {
    clearInterval(timer);
    jobs.filter((job) => !job.done).forEach(unwrap);
    active.delete(finish);
  };
  const timer = setInterval(tick, TICK_MS);

  active.add(finish);
  tick();
}

/**
 * Texto corrompido em `element`, que vira aria-hidden: `text()` com parte das letras embaralhando sem parar, como um
 * dado corrompido. A parte embaralhada cresce e diminui devagar (de algumas letras a quase todas) e vai mudando de
 * lugar; enquanto `subtle()` for verdadeiro, só uma letra embaralha por vez, pulando de posição, e o texto fica legível.
 * Fora disso, `strength()` (de 0 a 1, 1 por padrão) escala a parte embaralhada. `text`, `subtle` e `strength` são lidos
 * a cada quadro, então a troca de idioma ou de estado vale sozinha; o texto estável para
 * leitores de tela vem por outro meio (ex.: aria-label de quem contém o elemento). Só anima enquanto o elemento está na
 * tela (fora dela, só acompanha as trocas de texto e de estado); com movimento reduzido, fica parado numa versão
 * embaralhada. Devolve a função que desfaz o efeito.
 */
export function corrupt(element, text, { subtle = () => false, strength = () => 1 } = {}) {
  const job = { element, text, subtle, strength, source: text(), seeds: [], phase: Math.random() * Math.PI * 2, focus: -1, hopAt: 0 };
  element.setAttribute("aria-hidden", "true");
  element.classList.add("is-corrupted");
  render(job, CORRUPT.still * strength());
  corrupted.add(job);
  corruptTimer ??= setInterval(stepCorruption, CORRUPT.tick);
  return () => {
    corrupted.delete(job);
    element.classList.remove("is-corrupted");
    element.removeAttribute("aria-hidden");
  };
}

function stepCorruption() {
  const now = performance.now();
  for (const job of corrupted) {
    if (!job.element.isConnected) corrupted.delete(job);
    else if (reducedMotion.matches || job.element.getClientRects().length === 0) settle(job);
    else churn(job, now);
  }
  if (corrupted.size > 0) return;
  clearInterval(corruptTimer);
  corruptTimer = null;
}

function settle(job) {
  const source = job.text();
  if (source === job.source && job.subtle() === job.wasSubtle && job.strength() === job.wasStrength) return;
  job.source = source;
  render(job, CORRUPT.still * job.strength());
}

function churn(job, now) {
  job.source = job.text();
  if (job.subtle() && now >= job.hopAt) {
    job.focus = -1;
    job.hopAt = now + CORRUPT.hop;
  }
  job.seeds = job.seeds.map((seed) => (Math.random() < CORRUPT.drift ? Math.random() : seed));
  render(job, intensity(job, now));
}

function intensity({ phase, strength }, now) {
  const [low, high] = CORRUPT.range;
  const [slow, fast] = CORRUPT.waves;
  const wave = (Math.sin(now * slow + phase) + Math.sin(now * fast + phase * 2)) / 4 + 0.5;
  return (low + (high - low) * wave) * strength();
}

function render(job, amount) {
  const chars = [...job.source];
  while (job.seeds.length < chars.length) job.seeds.push(Math.random());
  job.wasSubtle = job.subtle();
  job.wasStrength = job.strength();
  if (!job.wasSubtle) {
    job.element.textContent = chars.map((char, index) => (job.seeds[index] < amount ? noisy(char) : char)).join("");
    return;
  }
  const letters = chars.flatMap((char, index) => (glyphsFor(char) ? [index] : []));
  if (!letters.includes(job.focus)) job.focus = letters[Math.floor(Math.random() * letters.length)] ?? -1;
  job.element.textContent = chars.map((char, index) => (index === job.focus ? noisy(char) : char)).join("");
}

function noisy(char) {
  if (!glyphsFor(char)) return char;
  return Math.random() < CORRUPT.noise ? GLYPHS.noise[Math.floor(Math.random() * GLYPHS.noise.length)] : scramble(char);
}

function visibleTextNodes() {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      node.data.trim() && !node.parentElement.closest(SKIP) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT,
  });
  const range = document.createRange();
  const nodes = [];

  while (walker.nextNode()) {
    range.selectNodeContents(walker.currentNode);
    const box = range.getBoundingClientRect();
    const onScreen = box.height > 0 && box.bottom > 0 && box.top < window.innerHeight && box.right > 0 && box.left < window.innerWidth;
    if (onScreen) nodes.push(walker.currentNode);
  }
  return nodes;
}

function wrap(node) {
  const real = h("span", { class: "decode-real" });
  const layer = h("span", { class: "decode-layer", "aria-hidden": "true" });
  node.replaceWith(real);
  real.append(node);
  real.after(layer);
  return { node, real, layer, text: node.data, done: false };
}

function measure(job, { duration, stagger }) {
  const range = document.createRange();
  range.selectNodeContents(job.node);
  const lines = [...range.getClientRects()].filter((line) => line.width > 0);
  if (lines.length === 0) {
    job.box = null;
    return;
  }

  const origin = job.layer.getBoundingClientRect();
  const lineHeight = parseFloat(getComputedStyle(job.layer).lineHeight);
  const lead = Number.isNaN(lineHeight) ? 0 : (lineHeight - lines[0].height) / 2;
  const left = Math.min(...lines.map((line) => line.left));
  const top = Math.min(...lines.map((line) => line.top)) - lead;

  job.box = {
    left: left - origin.left,
    top: top - origin.top,
    width: Math.max(...lines.map((line) => line.right)) - left,
    height: Math.max(...lines.map((line) => line.bottom)) + lead - top,
    multiline: lines.length > 1,
  };
  job.duration = duration ?? clamp(DURATION.base + job.text.length * DURATION.perChar, DURATION.min, DURATION.max);
  job.delay = stagger ? clamp((top / window.innerHeight) * STAGGER_MS, 0, STAGGER_MS) : 0;
}

function place({ layer, box }) {
  layer.style.left = `${box.left}px`;
  layer.style.top = `${box.top}px`;
  if (!box.multiline) return;
  layer.classList.add("is-multiline");
  layer.style.width = `${box.width}px`;
  layer.style.height = `${box.height}px`;
}

function paint(job, elapsed) {
  const progress = clamp((elapsed - job.delay) / job.duration, 0, 1);
  if (progress === 1) {
    unwrap(job);
    return;
  }
  const settled = Math.floor(progress * job.text.length);
  job.layer.textContent = [...job.text].map((char, index) => (index < settled ? char : scramble(char))).join("");
}

function unwrap(job) {
  job.done = true;
  job.layer.remove();
  if (job.real.isConnected) job.real.replaceWith(...job.real.childNodes);
}

function scramble(char) {
  const set = glyphsFor(char);
  return set ? set[Math.floor(Math.random() * set.length)] : char;
}

function glyphsFor(char) {
  if (/\d/.test(char)) return GLYPHS.digit;
  if (char.toLowerCase() === char.toUpperCase()) return null;
  return char === char.toUpperCase() ? GLYPHS.upper : GLYPHS.lower;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
