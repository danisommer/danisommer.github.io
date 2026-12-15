import { appearance, onAppearanceChange } from "./appearance.js";
import { h } from "./dom.js";
import { createScene, drawScene, SCENES, tapScene } from "./dot-scenes.js";
import { SPREAD, spreadCircle } from "./theme.js";

const SPACING = 22;

/** Distância, em px, entre dois pontos vizinhos da grade. */
export const DOT_SPACING = SPACING;
const FRAME_MS = 1000 / 60;
const AMBIENT_FPS = 30;
const MARGIN = 0.25;
const MAX_RATIO = 2;
const SPRITE_STEPS = 32;
const UNDRAWN = -1;
const BLEED_STEP = 4;
const LOOK = {
  hero: { size: [1.4, 2.6], alpha: [0.22, 0.95] },
  page: { size: [1.4, 2.4], alpha: [0.2, 0.85] },
  overlay: { size: [1.4, 2.4], alpha: [0.12, 0.6] },
};
const CURSOR = {
  radius: 100,
  gain: 0.75,
  follow: 0.2,
  followPerPx: 0.004,
  followMax: 0.7,
  fadeIn: 0.25,
  fadeOut: 0.06,
  pulse: { rate: 1.5, depth: 0.5, reach: 0.75 },
};
const DROP = {
  radius: [40, 85],
  life: [3600, 6400],
  gain: 1.5,
  shape: 0.7,
  gap: [100, 280],
  areaPerDrop: 220000,
  count: [3, 8],
  candidates: 8,
  pulse: { rate: 2, depth: 0.7, reach: 0.8 },
};
const DRAG = {
  radius: [22, 34],
  life: [1100, 1700],
  gain: 1.1,
  shape: 0.7,
  pulse: { rate: 0, depth: 0, reach: 0 },
  spacing: 26,
  interval: 30,
  cap: 48,
};
const FOCUS = {
  radius: [34, 70],
  life: [1400, 2600],
  gain: 0.6,
  shape: 0.7,
  gap: [60, 160],
  areaPerDrop: 50000,
  count: [3, 9],
  candidates: 8,
  pulse: { rate: 3, depth: 0.7, reach: 0.8 },
};
const PATCH = {
  areaPer: 900000,
  pair: 0.6,
  pairGap: [0, 50],
  pairSpread: [180, 280],
  radius: { large: [280, 380], small: [170, 250] },
  candidates: 12,
  inset: 0.15,
  rise: { reach: [280, 440], period: [14000, 22000] },
  sway: { reach: 70, period: 9500 },
  stretch: { front: 0.12, tail: 0.5, narrow: 0.15 },
  threshold: [0.16, 0.62],
  warp: { scale: 240, amount: 0.06, period: 12500 },
  shade: 0.15,
  gain: 0.6,
  glow: { depth: 0.12, period: 10000 },
  fadeIn: 3000,
  swap: 1600,
  refresh: 30,
};
const MODE = {
  page: { focus: DROP, overscan: 0.5, look: null },
  overlay: { focus: FOCUS, overscan: 0, look: LOOK.overlay },
};
const PULSE = { apex: 0.85, beats: 2, edge: 2, life: [4200, 5800] };
const WAVE = { speed: 0.95, width: 36, gain: 0.85, life: 1100 };
const RAIN = {
  glyphs: {
    latin: [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"],
    matrix: [..."ｦｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ0123456789"],
  },
  font: 0.68,
  steps: 12,
  alpha: [0.1, 0.6],
  speed: [5, 14],
  gap: [18, 40],
  trail: [6, 16],
  base: 0.55,
  flicker: [900, 2600],
  eras: 4,
  stamp: 1024,
};
const BITE = { ease: 0.18, span: 8192, repel: 800, regrow: 1600 };
const SWEEP = { width: WAVE.width, gain: WAVE.gain, stamp: RAIN.stamp * 16 };
const HEAT = { radius: 66, rate: 0.00011, max: 0.5, halfLife: 18000, touch: 0.3, pruneEvery: 2000, floor: 0.01 };
const FADING = ["lava", ...SCENES];
const OVERLAY_SETTINGS = Object.freeze({ effect: "focus", glyphs: "latin", speed: 1, size: 1, opacity: 1 });
const OPAQUE_HEX = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/;

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const probe = document.createElement("canvas").getContext("2d");
const canvasSupported = Boolean(probe);
const noise = createNoise();
let eraCount = 0;

/**
 * Fundo de pontos da página: cada seção de `main` (a janela) ganha a própria grade, presa a ela, com o efeito
 * escolhido, pulsações, ondas e rastro de calor; o que não é camada fica sem pontos. O efeito é o que acende os
 * pontos sozinho: as manchas de lava, a chuva de caracteres, os focos, toques que surgem, pulsam e somem (`DROP`, os
 * mesmos dos cliques), ou uma cena (`SCENES`, em dot-scenes.js), que também recebe os cliques. A opacidade só escala o
 * efeito: cursor, cliques, ondas e calor continuam iguais com ela em 0, e a velocidade acelera o relógio do efeito.
 * As manchas se comportam como uma lâmpada de lava: são permanentes (um grupo de uma ou duas por `PATCH.areaPer` de
 * área), sobem e descem em ciclos próprios, esticam como uma gota (a cauda para trás) enquanto se movem e, como o
 * brilho vem da soma de todas acima de um limiar, se fundem ao se encontrar e se separam depois. Os pares de uma
 * mesma coluna se movem em sentidos opostos, então se cruzam de tempos em tempos. Todos os pontos ficam na cor do
 * texto quando inativos e, acesos, vão até a cor do efeito (`--color-effect`: a do texto na cor automática, a de
 * destaque nas outras).
 * O cursor aceso e os toques do clique valem em coordenadas da tela e acendem todas as camadas por onde passam, também
 * quando a grade está encolhida por um transform (as janelas afastam o fundo junto com o conteúdo); cliques e
 * movimentos dentro de um diálogo são ignorados, e o cursor e o clique só tocam o fundo dentro de uma camada e onde
 * não há nada na frente dela (`onBackground`): sobre o conteúdo, a luz do cursor se apaga. Arrastar no
 * fundo depois do clique deixa um rastro de focos pequenos (`extendTrail`). A escala vai no `.dot-field-grid`, e o `.dot-field` em volta recorta
 * na caixa da camada: encolhida, a grade se estende além das bordas dela para cobrir a caixa inteira, e esses pontos
 * extras só reagem a cursor, cliques e ondas, nunca às manchas, que ficam dentro do enquadramento original. Cada camada só mantém canvas alocado
 * enquanto alguma parte dela está visível, e só desenha a faixa que não está encoberta por uma camada seguinte, com
 * uma folga para a rolagem assíncrona. Cada ponto é carimbado de uma tira pré-desenhada em posição inteira de pixel,
 * então todos rasterizam igual em qualquer escala; o canvas guarda o nível carimbado em cada ponto e só redesenha os
 * que mudaram; se o navegador descartar o conteúdo do canvas (`contextlost`), a camada para de desenhar e, quando
 * ele volta (`contextrestored`), é redesenhada inteira. Sem cursor em movimento, rolagem, cliques ou ondas, anima a `AMBIENT_FPS`. Pausa com a aba oculta; com
 * movimento reduzido, as grades ficam paradas. Sem canvas 2D, nada é criado.
 *
 * Na chuva, os caracteres (letras de A a Z; os do Matrix, `RAIN.glyphs.matrix`, quando `glyphs` pede) ocupam os
 * centros da mesma grade, e um caractere apagado demais pela opacidade dá lugar ao ponto. Os caracteres comem a luz
 * por onde passam: num foco (de clique ou do efeito), aquela parte não volta e o que sobra se reorganiza em pedaços
 * equilibrados (`biteTargets`); a luz do cursor volta aos poucos (`BITE.regrow`). Logo depois do clique, o foco novo
 * afasta os caracteres por `BITE.repel`, para aparecer inteiro antes de ser comido. Toda troca é gradual: ligar a
 * chuva faz as gotas entrarem pelo topo; desligá-la ou trocar os caracteres ou a cor vale para as gotas que nascem
 * depois, e as que já caíam terminam com o visual de antes (`rainEras`); a lava e as cenas acendem e apagam em
 * `PATCH.swap`; os focos terminam a própria vida. O efeito e os parâmetros vêm da aparência (appearance.js) e são reaplicados a cada mudança dela; as cores vêm dos tokens de cada
 * camada e são relidas quando o tema ou a cor do site mudam. Uma mudança pedida de um elemento (a `origin` dela) solta
 * desse ponto uma varredura (`startSweep`): um anel de luz que cobre a janela no tempo e na curva do círculo do tema
 * (`SPREAD`); numa troca de cor ou do modo Matrix, os pontos e os caracteres que ele ainda não alcançou continuam com o
 * visual de antes. Numa troca de tema, a View Transition já revela a página nova no mesmo círculo, então o fundo troca
 * na hora e só o anel aparece. gridOrigin() alinha elementos à grade.
 */
export function initDotField() {
  if (!canvasSupported) {
    console.warn("Canvas 2D indisponível: o fundo de pontos foi desativado.");
    return { wave() {}, gridOrigin: () => null };
  }

  const main = document.querySelector("main");
  const field = createField({
    mode: MODE.page,
    settings: pageSettings(appearance()),
    container: main,
    header: document.querySelector(".site-header"),
    elements: [...document.querySelectorAll("main > section[id]")],
    shown: () => true,
    accepts: (target) => !(target instanceof Element && target.closest("dialog")),
  });
  onAppearanceChange((state, changed, { origin }) => {
    const recolor = !changed.has("theme") && ["color", "matrix"].some((key) => changed.has(key));
    if (origin) field.sweep(origin, { recolor, onRoot: recolor || changed.has("theme") });
    if (["effect", "params", "matrix"].some((key) => changed.has(key))) field.configure(pageSettings(state));
  });

  return {
    wave(x, pageY) {
      if (!field.running()) return;
      const y = pageY - window.scrollY;
      const layer = layerAt(field.layers, y);
      if (!layer) return;
      Object.assign(layer, frameOf(layer));
      layer.waves.push({ x: localX(layer, x), y: localY(layer, y), born: performance.now() });
    },
    gridOrigin(element) {
      const section = element.closest("main > section[id]");
      if (!section) return null;
      return { layer: section, x: gridOffset(main.clientWidth), y: SPACING / 2 };
    },
  };
}

function pageSettings({ effect, params, matrix }) {
  return { effect, glyphs: matrix.active ? "matrix" : "latin", ...params };
}

/**
 * Fundo de pontos do painel de um `<dialog>` (o próprio diálogo ou um elemento dentro dele): uma grade do tamanho do
 * painel, atrás do conteúdo e fora da área escurecida, mais apagada que a da página, sem manchas, com toques que surgem e somem depressa
 * (`FOCUS`); não reage ao cursor nem aos cliques. O painel não deve rolar: o conteúdo rolável fica num
 * filho dele, para a grade ficar parada. Só anima e só mantém canvas enquanto o diálogo está aberto. Sem canvas 2D,
 * nada é criado.
 */
export function attachDotField(panel) {
  if (!canvasSupported) return;
  const dialog = panel.closest("dialog");
  if (!dialog) throw new Error("attachDotField: o painel precisa estar dentro de um <dialog>.");

  panel.classList.add("has-dots");
  const field = createField({
    mode: MODE.overlay,
    container: panel,
    header: null,
    elements: [panel],
    shown: () => dialog.open,
  });
  new MutationObserver(field.sync).observe(dialog, { attributes: true, attributeFilter: ["open"] });
}

function createField({ mode, settings = OVERLAY_SETTINGS, container, header, elements, shown, accepts }) {
  const field = {
    mode,
    main: container,
    header,
    layers: elements.map((element) => createLayer(element, mode)),
    ratio: 0,
    width: 0,
    height: 0,
    overscan: 0,
    margin: 0,
    canvasHeight: 0,
    top: 0,
    columns: 0,
    offsetX: 0,
    bleed: 0,
    clicks: [],
    sweep: null,
    pendingSweep: null,
    cursor: { x: 0, y: 0, targetX: 0, targetY: 0, strength: 0, targetStrength: 0 },
    now: 0,
    lastPrune: 0,
    lastFrame: null,
    scrolled: false,
    settings,
    ambientTime: 0,
    fades: new Map(FADING.map((effect) => [effect, steadyFade(settings.effect === effect)])),
    frame: null,
    moving: false,
  };

  const running = () => !document.hidden && !reducedMotion.matches && shown();

  const loop = (now) => {
    field.frame = null;
    if (!running()) return;
    field.frame = requestAnimationFrame(loop);
    if (!lively(field) && field.lastFrame !== null && now - field.lastFrame < 1000 / AMBIENT_FPS - FRAME_MS / 2) return;
    field.moving = true;
    step(field, now);
    paint(field);
  };

  const still = () => {
    field.moving = false;
    measure(field);
    paint(field);
  };

  const drawIfStill = () => {
    if (!running()) still();
  };

  const sync = () => {
    if (running()) {
      field.frame ??= requestAnimationFrame(loop);
      return;
    }
    if (field.frame !== null) cancelAnimationFrame(field.frame);
    field.frame = null;
    field.lastFrame = null;
    field.clicks = [];
    field.sweep = null;
    field.pendingSweep = null;
    field.cursor.strength = 0;
    field.layers.forEach(resetLayer);
    still();
  };

  const readColors = () => {
    for (const layer of field.layers) {
      const style = getComputedStyle(layer.element);
      layer.color = cssValue(style, "--color-text");
      layer.effectColor = cssValue(style, "--color-effect");
    }
  };

  const resize = () => {
    const width = field.main.clientWidth;
    const height = window.innerHeight;
    const ratio = Math.min(MAX_RATIO, window.devicePixelRatio || 1);
    const regrid = width !== field.width;
    const canvasHeight = Math.round(height * (1 + 2 * field.mode.overscan));

    field.height = height;
    field.overscan = Math.round(height * field.mode.overscan);
    field.margin = Math.round(height * MARGIN);
    field.top = field.header?.offsetHeight ?? 0;

    if (regrid) {
      field.width = width;
      field.columns = Math.floor(width / SPACING);
      field.offsetX = gridOffset(width);
      field.layers.forEach((layer) => {
        layer.pulses.clear();
        layer.heat.clear();
        layer.patchLight = null;
      });
    }
    if (regrid || ratio !== field.ratio || canvasHeight > field.canvasHeight) {
      field.ratio = ratio;
      field.canvasHeight = regrid ? canvasHeight : Math.max(field.canvasHeight, canvasHeight);
      field.layers.filter((layer) => layer.allocated).forEach((layer) => allocate(field, layer));
    }
    drawIfStill();
  };

  if (accepts) followPointer(field, running, accepts);

  for (const layer of field.layers) {
    layer.canvas.addEventListener("contextlost", () => {
      layer.lost = true;
    });
    layer.canvas.addEventListener("contextrestored", () => {
      layer.lost = false;
      layer.drawn = null;
      drawIfStill();
    });
  }

  const restyle = () => {
    readColors();
    drawIfStill();
  };

  const configure = (next) => {
    if (next.effect !== field.settings.effect) {
      for (const effect of FADING) {
        field.fades.set(effect, { from: effectShare(field, effect), to: Number(next.effect === effect), start: field.ambientTime });
      }
    }
    field.settings = next;
    restyle();
  };

  new MutationObserver(() => {
    if (field.pendingSweep) startSweep(field, field.pendingSweep.origin, field.pendingSweep);
    field.pendingSweep = null;
    restyle();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-color", "data-matrix"] });

  window.addEventListener("resize", resize);
  new ResizeObserver(resize).observe(field.main);
  window.addEventListener(
    "scroll",
    () => {
      field.scrolled = true;
      drawIfStill();
    },
    { passive: true }
  );
  document.addEventListener("visibilitychange", sync);
  reducedMotion.addEventListener("change", sync);

  document.documentElement.classList.add("has-dot-field");
  readColors();
  resize();
  sync();

  const sweep = (origin, { recolor, onRoot }) => {
    if (!running()) return;
    if (onRoot) field.pendingSweep = { origin, recolor };
    else startSweep(field, origin, { recolor });
  };

  return { layers: field.layers, running, sync, restyle, configure, sweep };
}

/**
 * Começa uma varredura a partir do centro de `origin` (nada, se ele não estiver na tela); uma anterior termina na hora.
 * Uma troca que muda os atributos de aparência da raiz (`onRoot`: tema, cor, Matrix) espera por eles para começar, junto
 * com a troca de cores na tela e com o círculo da View Transition do tema, que só começa depois de capturar a página.
 * Com `recolor`, a primeira troca de sprites de cada camada durante ela guarda os de antes (`sweepFrom`) para os
 * pontos que o anel ainda não alcançou, desenhados no centro da célula quando ela cresceu (a chuva ligou); se ela
 * encolheu, a camada troca na hora.
 */
function startSweep(field, origin, { recolor }) {
  const circle = spreadCircle(origin);
  if (!circle) return;
  for (const layer of field.layers) layer.sweepFrom = null;
  field.sweep = { ...circle, recolor, born: performance.now(), reach: 0 };
}

/** Avança o raio da varredura pela curva de `SPREAD` e a encerra, com os sprites de antes, quando ela cobre a janela. */
function advanceSweep(field, now) {
  const { sweep } = field;
  if (!sweep) return;
  const progress = (now - sweep.born) / SPREAD.duration;
  if (progress >= 1) {
    field.sweep = null;
    for (const layer of field.layers) layer.sweepFrom = null;
    return;
  }
  sweep.reach = sweep.radius * spreadEase(SPREAD.curve, Math.max(0, progress));
}

/** Valor de um `cubic-bezier(x1, y1, x2, y2)` do CSS em `progress`, achando por bissecção o parâmetro da curva. */
function spreadEase([x1, y1, x2, y2], progress) {
  const at = (first, second, t) => 3 * first * t * (1 - t) ** 2 + 3 * second * t * t * (1 - t) + t ** 3;
  let low = 0;
  let high = 1;
  for (let round = 0; round < 24; round += 1) {
    const middle = (low + high) / 2;
    if (at(x1, x2, middle) < progress) low = middle;
    else high = middle;
  }
  return at(y1, y2, (low + high) / 2);
}

function reached({ x, y, reach }, dotX, dotY) {
  return (dotX - x) ** 2 + (dotY - y) ** 2 <= reach * reach;
}

function ringGlow({ x, y, reach }, dotX, dotY) {
  const band = 1 - Math.abs(Math.hypot(dotX - x, dotY - y) - reach) / SWEEP.width;
  return band > 0 ? SWEEP.gain * band * band : 0;
}

function followPointer(field, running, accepts) {
  let trail = null;

  window.addEventListener("pointermove", (event) => {
    if (trail) extendTrail(field, trail, event, running);
    if (event.pointerType !== "mouse") return;
    const { cursor } = field;

    if (!accepts(event.target) || !onBackground(field, event)) {
      cursor.targetStrength = 0;
      return;
    }
    if (cursor.strength < 0.01) {
      cursor.x = event.clientX;
      cursor.y = event.clientY;
    }
    cursor.targetX = event.clientX;
    cursor.targetY = event.clientY;
    cursor.targetStrength = 1;
  });

  window.addEventListener("pointerout", (event) => {
    if (event.relatedTarget === null) field.cursor.targetStrength = 0;
  });

  window.addEventListener("pointerdown", (event) => {
    if (!running() || !accepts(event.target) || !onBackground(field, event)) return;
    const now = performance.now();
    field.clicks.push(createDrop(event.clientX, event.clientY + window.scrollY, now, DROP));
    tapLayer(field, event);
    if (!event.shiftKey) {
      document.getSelection().removeAllRanges();
      trail = { pointer: event.pointerId, x: event.clientX, y: event.clientY, at: now };
    }
    if (event.pointerType === "mouse") return;
    for (const layer of field.layers) {
      addHeat(field, layer, localX(layer, event.clientX), localY(layer, event.clientY), HEAT.touch, now);
    }
  });

  const release = (event) => {
    if (trail?.pointer === event.pointerId) trail = null;
  };
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);
  document.addEventListener("selectstart", (event) => {
    if (trail) event.preventDefault();
  });
}

function tapLayer(field, { target, clientX, clientY }) {
  const layer = field.layers.find(({ element }) => element.contains(target));
  const scene = layer.scenes.get(field.settings.effect);
  if (!scene) return;
  tapScene(scene, Math.round((localX(layer, clientX) - field.offsetX) / SPACING), Math.round((localY(layer, clientY) - SPACING / 2) / SPACING));
}

/**
 * Deixa um rastro de focos pequenos (`DRAG`) por onde o ponteiro, ainda pressionado depois de um clique no fundo,
 * passa sobre o fundo: um a cada `DRAG.spacing` px, sem passar de `DRAG.cap` focos de clique vivos. Um arrasto que
 * começa no fundo desenha em vez de selecionar texto (o `selectstart` é cancelado enquanto ele dura, e o clique limpa a
 * seleção que havia, como o navegador faria); um que começa no texto, ou com Shift, seleciona como sempre.
 */
function extendTrail(field, trail, event, running) {
  if (event.pointerId !== trail.pointer || (event.buttons & 1) === 0 || !running()) return;
  if (!onBackground(field, event)) return;
  const now = performance.now();
  const far = Math.hypot(event.clientX - trail.x, event.clientY - trail.y) >= DRAG.spacing;
  if (!far || now - trail.at < DRAG.interval || field.clicks.length >= DRAG.cap) return;
  field.clicks.push(createDrop(event.clientX, event.clientY + window.scrollY, now, DRAG));
  Object.assign(trail, { x: event.clientX, y: event.clientY, at: now });
}

const SOLID = "a[href], button, input, select, textarea, label, summary, [contenteditable], [tabindex]:not([tabindex='-1']), img, svg, video, canvas, iframe, object, embed";
const SIDES = ["Top", "Right", "Bottom", "Left"];

/**
 * Se o evento cai no fundo à vista: dentro de uma camada e sem nada na frente dela, nem um controle, uma mídia ou uma
 * caixa pintada (fundo ou contorno completo) entre o alvo e a camada, nem o texto do próprio alvo. Fora das camadas
 * (header, rodapé, painéis) nunca é fundo; as sobras vazias de blocos de texto são.
 */
function onBackground(field, { target, clientX, clientY }) {
  if (!(target instanceof Element)) return false;
  const layers = new Set(field.layers.map((layer) => layer.element));
  for (let node = target; node; node = node.parentElement) {
    if (layers.has(node)) return !overText(target, clientX, clientY);
    if (node.matches(SOLID) || paints(getComputedStyle(node))) return false;
  }
  return false;
}

function paints(style) {
  if (style.backgroundImage !== "none" || !clear(style.backgroundColor)) return true;
  return SIDES.every((side) => style[`border${side}Style`] !== "none" && parseFloat(style[`border${side}Width`]) > 0 && !clear(style[`border${side}Color`]));
}

function clear(color) {
  return color === "transparent" || /^rgba\((?:[^,]*,){3}\s*0(?:\.0*)?\)$|\/\s*0(?:\.0*)?\s*\)$/.test(color);
}

/** Se (`x`, `y`) cai sobre o texto do próprio elemento, contando o vão entre as linhas como parte delas. */
function overText(element, x, y) {
  const range = document.createRange();
  const lineHeight = parseFloat(getComputedStyle(element).lineHeight);
  return [...element.childNodes].some((node) => {
    if (node.nodeType !== Node.TEXT_NODE || !node.data.trim()) return false;
    range.selectNodeContents(node);
    return [...range.getClientRects()].some((rect) => {
      const gap = Number.isFinite(lineHeight) ? Math.max(0, (lineHeight - rect.height) / 2) : 0;
      return x >= rect.left && x <= rect.right && y >= rect.top - gap && y <= rect.bottom + gap;
    });
  });
}

function lively({ cursor, clicks, sweep, layers, scrolled }) {
  return (
    Math.abs(cursor.targetX - cursor.x) + Math.abs(cursor.targetY - cursor.y) > 0.5 ||
    Math.abs(cursor.targetStrength - cursor.strength) > 0.01 ||
    clicks.length > 0 ||
    sweep !== null ||
    scrolled ||
    layers.some((layer) => layer.waves.length > 0)
  );
}

function gridOffset(width) {
  return (width - (Math.floor(width / SPACING) - 1) * SPACING) / 2;
}

function createLayer(element, mode) {
  const canvas = h("canvas");
  const holder = h("div", { class: "dot-field-grid" }, canvas);
  element.prepend(h("div", { class: "dot-field", "aria-hidden": "true" }, holder));

  return {
    element,
    holder,
    canvas,
    context: canvas.getContext("2d"),
    look: mode.look ?? LOOK[element.classList.contains("hero") ? "hero" : "page"],
    color: "",
    effectColor: "",
    sprites: null,
    sweepFrom: null,
    allocated: false,
    lost: false,
    drawn: null,
    canvasTop: null,
    left: 0,
    top: 0,
    scale: 1,
    height: 0,
    hidden: 0,
    box: { left: 0, right: 0, top: 0, bottom: 0 },
    span: { left: 0, right: 0 },
    live: { top: 0, bottom: 0 },
    draw: null,
    seed: { x: Math.random() * 1000, y: Math.random() * 1000, z: Math.random() * 1000, rain: Math.floor(Math.random() * 2 ** 31) },
    rainColumns: new Map(),
    rainEras: [],
    patches: [],
    patchGroups: 0,
    patchLight: null,
    scenes: new Map(),
    drops: [],
    lastDrop: -Infinity,
    pulses: new Map(),
    waves: [],
    heat: new Map(),
    bites: new Map(),
    gnawed: new Map(),
  };
}

function resetLayer(layer) {
  layer.sweepFrom = null;
  layer.drops = [];
  layer.waves = [];
  layer.pulses.clear();
  layer.heat.clear();
  layer.bites.clear();
  layer.gnawed.clear();
}

function frameOf({ element, holder }) {
  const grid = holder.getBoundingClientRect();
  const scale = holder.offsetWidth > 0 ? grid.width / holder.offsetWidth : 1;
  const { left, right, top, bottom } = element.getBoundingClientRect();
  const hidden = parseFloat(element.style.getPropertyValue("--window-hold")) || 0;
  return { left: grid.left, top: grid.top, scale, height: grid.height / scale, hidden, box: { left, right, top, bottom } };
}

function layerAt(layers, y) {
  for (let index = layers.length - 1; index >= 0; index -= 1) {
    const box = layers[index].element.getBoundingClientRect();
    if (y >= box.top && y < box.bottom) return layers[index];
  }
  return null;
}

function localX(layer, x) {
  return (x - layer.left) / layer.scale;
}

function localY(layer, y) {
  return (y - layer.top) / layer.scale;
}

function screenX(layer, x) {
  return layer.left + x * layer.scale;
}

function screenY(layer, y) {
  return layer.top + y * layer.scale;
}

function measure(field) {
  let cover = Infinity;

  for (let index = field.layers.length - 1; index >= 0; index -= 1) {
    const layer = field.layers[index];
    Object.assign(layer, frameOf(layer));

    const { box } = layer;
    const top = Math.max(box.top, field.top);
    const bottom = Math.min(box.bottom, cover);
    const drawTop = Math.max(box.top, top - field.margin);
    const drawBottom = Math.min(box.bottom, bottom + field.margin, field.height + field.margin);

    layer.span = { left: localX(layer, box.left), right: localX(layer, box.right) };
    layer.live = { top, bottom: Math.min(bottom, field.height) };
    layer.draw = drawBottom > drawTop ? { top: drawTop, bottom: drawBottom } : null;
    cover = Math.min(cover, box.top);
  }
}

function step(field, now) {
  const { cursor } = field;
  const scroll = window.scrollY;
  const frames = field.lastFrame === null ? 1 : Math.min(4, (now - field.lastFrame) / FRAME_MS);
  const dx = cursor.targetX - cursor.x;
  const dy = cursor.targetY - cursor.y;
  const follow = Math.min(CURSOR.followMax, CURSOR.follow + Math.hypot(dx, dy) * CURSOR.followPerPx);
  const fade = cursor.targetStrength > cursor.strength ? CURSOR.fadeIn : CURSOR.fadeOut;

  if (field.lastFrame !== null) field.ambientTime += (now - field.lastFrame) * field.settings.speed;
  field.lastFrame = now;
  field.scrolled = false;
  field.now = now;
  cursor.x += dx * perFrames(follow, frames);
  cursor.y += dy * perFrames(follow, frames);
  cursor.strength += (cursor.targetStrength - cursor.strength) * perFrames(fade, frames);

  measure(field);
  advanceSweep(field, now);

  field.clicks = field.clicks.filter((drop) => now - drop.born < drop.life && onScreen(drop.y - scroll, drop.radius, field.height));
  for (const drop of field.clicks) drop.strength = dropStrength(drop, now);

  const pruning = now - field.lastPrune >= HEAT.pruneEvery;
  if (pruning) field.lastPrune = now;

  for (const layer of field.layers) {
    if (pruning) pruneHeat(layer.heat, now);
    if (layer.draw) stepLayer(field, layer, now, frames, scroll);
  }
}

function stepLayer(field, layer, now, frames, scroll) {
  const { cursor } = field;
  const top = localY(layer, layer.live.top);
  const bottom = localY(layer, layer.live.bottom);
  const time = field.ambientTime;
  const focusing = field.settings.effect === "focus" && field.settings.opacity > 0;

  layer.drops = layer.drops.filter((drop) => time - drop.born < drop.life && drop.y + drop.radius > top && drop.y - drop.radius < bottom);
  if (focusing) spawnFocus(field, layer, field.mode.focus, top, bottom, time);
  for (const drop of layer.drops) {
    drop.strength = dropStrength(drop, time);
    if (atApex(drop) && happens(drop.pulse.rate, frames)) addPulse(field, layer, drop.x, drop.y, drop.radius, drop.pulse, now);
  }
  for (const drop of field.clicks) {
    const y = drop.y - scroll;
    if (atApex(drop) && inside(y, layer.live) && happens(drop.pulse.rate, frames)) {
      addPulse(field, layer, localX(layer, drop.x), localY(layer, y), drop.radius, drop.pulse, now);
    }
  }
  if (cursor.strength >= PULSE.apex && inside(cursor.y, layer.live) && happens(CURSOR.pulse.rate, frames)) {
    addPulse(field, layer, localX(layer, cursor.x), localY(layer, cursor.y), CURSOR.radius, CURSOR.pulse, now);
  }
  updatePulses(layer.pulses, now);
  updateBites(field, layer, scroll, frames, now);

  layer.waves = layer.waves.filter((wave) => now - wave.born < WAVE.life);
  if (cursor.strength > 0.5) {
    addHeat(field, layer, localX(layer, cursor.x), localY(layer, cursor.y), HEAT.rate * frames * FRAME_MS * cursor.strength, now);
  }
}

function inside(y, { top, bottom }) {
  return y >= top && y < bottom;
}

function rowsBetween(top, bottom) {
  return [Math.ceil((top - SPACING / 2) / SPACING), Math.floor((bottom - SPACING / 2) / SPACING)];
}

/** Primeira e última coluna da grade que a camada desenha, incluindo as de sobra quando ela está encolhida. */
function columnsOf(field, layer) {
  const minX = Math.max(layer.span.left - SPACING / 2, SPACING / 2 - field.bleed);
  const maxX = Math.min(layer.span.right + SPACING / 2, field.width + field.bleed - SPACING / 2);
  return [Math.ceil((minX - field.offsetX) / SPACING), Math.floor((maxX - field.offsetX) / SPACING)];
}

function rowsWithin(top, bottom) {
  const [first, last] = rowsBetween(top, bottom);
  return [Math.max(0, first), last];
}

function addHeat(field, layer, x, y, amount, now) {
  const reach = Math.ceil(HEAT.radius / SPACING);
  const centerColumn = Math.round((x - field.offsetX) / SPACING);
  const centerRow = Math.round((y - SPACING / 2) / SPACING);
  const [firstRow, lastRow] = rowsWithin(localY(layer, layer.live.top), localY(layer, layer.live.bottom));

  for (let row = Math.max(firstRow, centerRow - reach); row <= Math.min(lastRow, centerRow + reach); row += 1) {
    for (let column = Math.max(0, centerColumn - reach); column <= Math.min(field.columns - 1, centerColumn + reach); column += 1) {
      const weight = falloff(field.offsetX + column * SPACING, row * SPACING + SPACING / 2, x, y, HEAT.radius);
      if (weight === 0) continue;
      const key = row * field.columns + column;
      layer.heat.set(key, { value: Math.min(HEAT.max, heatAt(layer.heat, key, now) + amount * weight), at: now });
    }
  }
}

function heatAt(heat, key, now) {
  const entry = heat.get(key);
  if (!entry) return 0;
  return entry.value * 0.5 ** ((now - entry.at) / HEAT.halfLife);
}

function pruneHeat(heat, now) {
  for (const key of heat.keys()) {
    if (heatAt(heat, key, now) < HEAT.floor) heat.delete(key);
  }
}

function perFrames(rate, frames) {
  return 1 - (1 - rate) ** frames;
}

function happens(ratePerSecond, frames) {
  return Math.random() < 1 - Math.exp((-ratePerSecond * frames * FRAME_MS) / 1000);
}

function addPulse(field, layer, centerX, centerY, radius, { depth, reach }, now) {
  const angle = Math.random() * Math.PI * 2;
  const distance = Math.sqrt(Math.random()) * reach * radius;
  const column = Math.round((centerX + Math.cos(angle) * distance - field.offsetX) / SPACING);
  const row = Math.round((centerY + Math.sin(angle) * distance - SPACING / 2) / SPACING);
  const key = row * field.columns + column;

  if (column < 0 || column >= field.columns || row < 0 || layer.pulses.has(key)) return;

  const dotX = field.offsetX + column * SPACING;
  const dotY = row * SPACING + SPACING / 2;
  const edge = Math.min(1, Math.hypot(dotX - centerX, dotY - centerY) / (reach * radius)) ** PULSE.edge;
  if (Math.random() > edge) return;
  layer.pulses.set(key, { born: now, life: between(PULSE.life), depth: depth * edge, dim: 0 });
}

function updatePulses(pulses, now) {
  for (const [key, pulse] of pulses) {
    const progress = (now - pulse.born) / pulse.life;
    if (progress >= 1) {
      pulses.delete(key);
      continue;
    }
    pulse.dim = pulse.depth * (1 - progress) * Math.sin(Math.PI * PULSE.beats * progress) ** 2;
  }
}

function spawnFocus(field, layer, focus, top, bottom, now) {
  const share = Math.max(0, layer.live.bottom - layer.live.top) / (field.height - field.top);
  const target = Math.round(targetDrops(field, focus) * share);
  if (layer.drops.length >= target || now - layer.lastDrop < spawnGap(focus, layer.drops.length, target)) return;

  const point = spawnPoint(field, layer, focus, top, bottom);
  layer.drops.push(createDrop(point.x, point.y, now, focus));
  layer.lastDrop = now;
}

function spawnGap({ gap }, count, target) {
  const [min, max] = gap;
  return min + (max - min) * (count / target);
}

function targetDrops({ width, height }, { count, areaPerDrop }) {
  const [min, max] = count;
  return Math.min(max, Math.max(min, Math.round((width * height) / areaPerDrop)));
}

function onScreen(y, radius, height) {
  return y > -radius && y < height + radius;
}

function spawnPoint(field, layer, { candidates }, top, bottom) {
  let best = null;
  let bestDistance = -1;

  for (let attempt = 0; attempt < candidates; attempt += 1) {
    const candidate = { x: Math.random() * field.width, y: top + Math.random() * (bottom - top) };
    const distance = Math.min(...layer.drops.map((drop) => Math.hypot(drop.x - candidate.x, drop.y - candidate.y)));
    if (distance > bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}

function createDrop(x, y, now, { life, radius, gain, shape, pulse }) {
  return { x, y, born: now, life: between(life), radius: between(radius), gain, shape, pulse, strength: 0 };
}

function dropStrength(drop, now) {
  const age = now - drop.born;
  if (age < 0) return 0;
  return drop.gain * Math.sin(Math.PI * (age / drop.life)) ** drop.shape;
}

function atApex(drop) {
  return drop.strength >= drop.gain * PULSE.apex;
}

function allocate(field, layer) {
  const { canvas } = layer;
  canvas.width = Math.round((field.width + 2 * field.bleed) * field.ratio);
  canvas.height = Math.round(field.canvasHeight * field.ratio);
  canvas.style.width = `${canvas.width / field.ratio}px`;
  canvas.style.height = `${canvas.height / field.ratio}px`;
  layer.allocated = true;
  layer.drawn = null;
  layer.canvasTop = null;
}

function release(layer) {
  if (!layer.allocated) return;
  layer.canvas.width = 0;
  layer.canvas.height = 0;
  layer.allocated = false;
  layer.drawn = null;
  layer.drops = [];
  layer.waves = [];
  layer.pulses.clear();
}

function place(field, layer) {
  const from = localY(layer, layer.draw.top);
  const to = localY(layer, layer.draw.bottom);
  if (layer.canvasTop !== null && from >= layer.canvasTop && to <= layer.canvasTop + field.canvasHeight) return;

  const centered = (from + to - field.canvasHeight) / 2;
  const lowest = Math.min(0, from);
  const limit = Math.max(lowest, Math.max(layer.height, to) - field.canvasHeight);
  layer.canvasTop = Math.round(Math.min(limit, Math.max(lowest, centered)) * field.ratio) / field.ratio;
  layer.canvas.style.transform = `translate(${-field.bleed}px, ${layer.canvasTop}px)`;
}

function ensureBleed(field) {
  const overflow = Math.max(
    0,
    ...field.layers.filter((layer) => layer.draw).map(({ span }) => Math.max(-span.left, span.right - field.width))
  );
  if (overflow === 0 || overflow + SPACING <= field.bleed) return;

  const step = BLEED_STEP * SPACING;
  field.bleed = Math.ceil((overflow + SPACING) / step) * step;
  field.layers.filter((layer) => layer.allocated).forEach((layer) => allocate(field, layer));
}

function paint(field) {
  const scroll = window.scrollY;

  ensureBleed(field);
  for (const layer of field.layers) {
    if (!layer.draw) {
      release(layer);
      continue;
    }
    if (!layer.allocated) allocate(field, layer);
    place(field, layer);
    if (layer.lost) continue;
    drawLayer(field, layer, scroll);
  }
}

/**
 * Tira de sprites da camada: na primeira linha, o ponto em `SPRITE_STEPS` níveis, da cor do texto à do efeito; com a
 * chuva ligada, cada linha seguinte traz todos os caracteres, na cor do efeito, num nível de `RAIN.steps`. Enquanto há
 * caracteres na tela (da chuva atual ou de uma era), as células têm o espaçamento da grade; sem eles, só o tamanho do
 * ponto, que redesenha menos pixels.
 */
function spritesFor(field, layer) {
  const { effect, size: scale } = field.settings;
  const glyphs = effect === "rain" ? RAIN.glyphs[field.settings.glyphs] : [];
  const rain = glyphs.length > 0;
  const wide = rain || Boolean(layer.sprites?.set) || layer.rainEras.some((era) => era.sprites.set);
  const key = [layer.color, layer.effectColor, field.ratio, scale, rain && field.settings.glyphs, wide].join("|");
  if (layer.sprites?.key === key) return layer.sprites;

  const { size, alpha } = layer.look;
  const activeSize = size[1] * scale;
  const dot = 2 * Math.ceil(Math.max(size[0], activeSize) * field.ratio / 2 + 1);
  const cell = wide ? 2 * Math.floor((SPACING * field.ratio) / 2) : dot;
  const columns = Math.max(SPRITE_STEPS, glyphs.length);
  const canvas = h("canvas", { width: cell * columns, height: cell * (rain ? 1 + RAIN.steps : 1) });
  const context = canvas.getContext("2d");
  const resting = opaqueRgb(layer.color);
  const lit = opaqueRgb(layer.effectColor);

  for (let step = 0; step < SPRITE_STEPS; step += 1) {
    const level = step / (SPRITE_STEPS - 1);
    context.fillStyle = mixRgb(resting, lit, level);
    const diameter = size[0] + (activeSize - size[0]) * level;
    context.globalAlpha = alpha[0] + (alpha[1] - alpha[0]) * level;
    fillDot(context, step * cell + cell / 2, cell / 2, diameter * field.ratio / 2);
  }
  if (rain) drawGlyphs(context, layer, glyphs, cell, field.ratio, scale);
  const next = { key, canvas, cell, glyphs, set: rain ? field.settings.glyphs : null, effectColor: layer.effectColor };
  const swept = Boolean(field.sweep?.recolor) && layer.sprites !== null && layer.sprites.cell <= cell;
  layer.rainEras = rainErasAfter(layer.rainEras, layer.sprites, next, field.ambientTime, swept);
  if (swept) layer.sweepFrom ??= layer.sprites;
  layer.sprites = next;
  return next;
}

/**
 * Eras da chuva depois de trocar a tira de sprites. Quando a chuva liga, desliga ou muda de caracteres ou de cor, a tira
 * anterior vira uma era, que desenha as gotas que já existiam em `until`: com caracteres, elas terminam de cair como
 * eram; sem eles (a chuva acabou de ligar), ficam escondidas, e a chuva nova entra pelo topo. Fica no máximo
 * `RAIN.eras`; uma era com caracteres de outro tamanho de célula não pode mais ser desenhada e sai. Uma troca só de cor
 * durante uma varredura (`swept`) não vira era: a cor dos caracteres troca onde o anel passa. Com movimento reduzido, as
 * trocas são imediatas.
 */
function rainErasAfter(eras, previous, next, until, swept) {
  if (reducedMotion.matches || !previous) return [];
  const kept = eras.filter((era) => !era.sprites.set || era.sprites.cell === next.cell);
  const same = previous.set === next.set && (!next.set || swept || previous.effectColor === next.effectColor);
  if (same || (previous.set && previous.cell !== next.cell)) return kept;
  eraCount += 1;
  const era = { until, sprites: previous, stamp: RAIN.stamp * (1 + (eraCount % 15)) };
  return [...kept, era].slice(-RAIN.eras);
}

function fillDot(context, x, y, radius) {
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fill();
}

/** Uma linha de caracteres por degrau de `RAIN.steps`; o degrau `n` tem `n + 1` partes de `RAIN.alpha[1]`. */
function drawGlyphs(context, layer, glyphs, cell, ratio, scale) {
  context.fillStyle = layer.effectColor;
  context.font = `${Math.round(SPACING * RAIN.font * ratio * scale)}px ${cssValue(getComputedStyle(layer.element), "--font-mono")}`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (let step = 0; step < RAIN.steps; step += 1) {
    context.globalAlpha = (RAIN.alpha[1] * (step + 1)) / RAIN.steps;
    glyphs.forEach((glyph, index) => context.fillText(glyph, index * cell + cell / 2, (step + 1) * cell + cell / 2));
  }
}

function spriteOrigin({ cell, glyphs }, sprite) {
  if (sprite < SPRITE_STEPS) return [sprite * cell, 0];
  const glyph = sprite - SPRITE_STEPS;
  return [(glyph % glyphs.length) * cell, (1 + Math.floor(glyph / glyphs.length)) * cell];
}

function cssValue(style, name) {
  const value = style.getPropertyValue(name).trim();
  if (!value) throw new Error(`${name} não definido para o fundo de pontos.`);
  return value;
}

/** Canais [r, g, b] de uma cor CSS opaca; erro se a cor for inválida ou tiver transparência. */
function opaqueRgb(color) {
  if (!CSS.supports("color", color)) throw new Error(`Cor inválida para o fundo de pontos: ${color}`);
  probe.fillStyle = color;
  const channels = OPAQUE_HEX.exec(probe.fillStyle);
  if (!channels) throw new Error(`O fundo de pontos só mistura cores opacas: ${color}`);
  return channels.slice(1).map((channel) => Number.parseInt(channel, 16));
}

function mixRgb(from, to, amount) {
  return `rgb(${from.map((channel, index) => Math.round(channel + (to[index] - channel) * amount)).join(", ")})`;
}

function steadyFade(shown) {
  return { from: Number(shown), to: Number(shown), start: -Infinity };
}

/** Quanto de um efeito de `FADING` aparece: a troca o acende ou apaga em `PATCH.swap`; com movimento reduzido, na hora. */
function effectShare({ fades, ambientTime }, effect) {
  const { from, to, start } = fades.get(effect);
  if (reducedMotion.matches) return to;
  return from + (to - from) * smoothstep(0, PATCH.swap, ambientTime - start);
}

/** Cenas à vista na camada, com os níveis já pintados nas linhas pedidas; a que terminou de apagar é esquecida. */
function litScenes(field, layer, rows, span) {
  const [, lastStageRow] = rowsBetween(0, layer.height - layer.hidden);
  const grid = { columns: field.columns, rows, stageRows: lastStageRow + 1 };
  return SCENES.flatMap((effect) => {
    const share = effectShare(field, effect);
    if (share === 0) {
      layer.scenes.delete(effect);
      return [];
    }
    if (!layer.scenes.has(effect)) layer.scenes.set(effect, createScene(effect, field.ambientTime));
    const values = drawScene(layer.scenes.get(effect), grid, span, field.ambientTime);
    return [{ share, values }];
  });
}

function sceneLevel(scenes, key) {
  return scenes.reduce((sum, { share, values }) => sum + share * values[key], 0);
}

function ensurePatches(field, layer, now) {
  const target = Math.max(1, Math.round((field.width * layer.height) / PATCH.areaPer));
  while (layer.patchGroups < target) {
    layer.patches.push(...createPatchGroup(field, layer, field.moving ? now : -Infinity));
    layer.patchGroups += 1;
  }
}

function createPatchGroup(field, layer, born) {
  const anchor = patchAnchor(field, layer);
  const { large, small } = PATCH.radius;
  if (Math.random() >= PATCH.pair) return [createPatch(anchor.x, anchor.y, large, Math.random() * Math.PI * 2, born)];

  const gap = between(PATCH.pairGap);
  const spread = between(PATCH.pairSpread);
  const phase = Math.random() * Math.PI * 2;
  return [
    createPatch(anchor.x - gap, anchor.y - spread, large, phase, born),
    createPatch(anchor.x + gap, anchor.y + spread, small, phase + Math.PI, born),
  ];
}

function patchAnchor(field, layer) {
  let best = null;
  let bestDistance = -1;

  for (let attempt = 0; attempt < PATCH.candidates; attempt += 1) {
    const candidate = { x: field.width * (PATCH.inset + Math.random() * (1 - 2 * PATCH.inset)), y: Math.random() * layer.height };
    const distance = Math.min(...layer.patches.map((patch) => Math.hypot(patch.x - candidate.x, patch.y - candidate.y)));
    if (distance > bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}

function createPatch(x, y, radius, phase, born) {
  return {
    x,
    y,
    radius: between(radius),
    rise: between(PATCH.rise.reach),
    period: between(PATCH.rise.period),
    phase,
    sway: Math.random() * Math.PI * 2,
    glow: Math.random() * Math.PI * 2,
    born,
  };
}

function patchesAt(layer, now) {
  const { sway, glow, stretch } = PATCH;

  return layer.patches.map((patch) => {
    const angle = (now / patch.period) * Math.PI * 2 + patch.phase;
    const velocity = Math.cos(angle);
    const speed = Math.abs(velocity);
    return {
      x: patch.x + sway.reach * Math.sin((now / sway.period) * Math.PI * 2 + patch.sway),
      y: patch.y + patch.rise * Math.sin(angle),
      heading: Math.sign(velocity),
      width: patch.radius * (1 - stretch.narrow * speed),
      front: patch.radius * (1 + stretch.front * speed),
      tail: patch.radius * (1 + stretch.tail * speed),
      weight:
        smoothstep(0, PATCH.fadeIn, now - patch.born) *
        (1 - glow.depth * (0.5 + 0.5 * Math.sin((now / glow.period) * Math.PI * 2 + patch.glow))),
    };
  });
}

function patchLightRows(field, layer) {
  const rows = Math.ceil(layer.height / SPACING) + 1;
  if (layer.patchLight && layer.patchLight.stamps.length >= rows) return layer.patchLight;

  layer.patchLight = { values: new Float32Array(rows * field.columns), stamps: new Float64Array(rows).fill(-Infinity) };
  return layer.patchLight;
}

function refreshPatchRow(field, layer, light, patches, row, now) {
  if (now - light.stamps[row] < PATCH.refresh) return;

  const y = row * SPACING + SPACING / 2;
  const offset = row * field.columns;
  const near = patches.filter((patch) => Math.abs(patch.y - y) < patch.tail);
  light.values.fill(0, offset, offset + field.columns);
  light.stamps[row] = now;
  if (near.length === 0) return;

  const { warp, shade, threshold, gain } = PATCH;
  const { seed } = layer;
  const time = now / warp.period + seed.z;

  for (let column = 0; column < field.columns; column += 1) {
    const x = field.offsetX + column * SPACING;
    let sum = 0;

    for (const patch of near) {
      const dx = (x - patch.x) / patch.width;
      const offset = y - patch.y;
      const dy = offset / (offset * patch.heading < 0 ? patch.tail : patch.front);
      const inner = 1 - (dx * dx + dy * dy);
      if (inner > 0) sum += inner * inner * patch.weight;
    }
    if (sum === 0) continue;

    const bend = noise(x / warp.scale + seed.x, y / warp.scale + seed.y, time);
    const level = smoothstep(threshold[0], threshold[1], sum * (1 + warp.amount * bend));
    light.values[offset + column] = gain * level * (1 - shade * (0.5 + 0.5 * bend));
  }
}

function drawLayer(field, layer, scroll) {
  const { context, canvasTop } = layer;
  const { columns, offsetX, canvasHeight, now, ratio } = field;
  const sprites = spritesFor(field, layer);
  const drawn = drawnCells(field, layer, sprites);
  const { cell } = sprites;
  const { effect, opacity } = field.settings;
  const raining = opacity > 0 && (effect === "rain" || layer.rainEras.some((era) => era.sprites.set));
  const lavaShare = opacity > 0 ? effectShare(field, "lava") : 0;
  const lava = lavaShare > 0;
  if (lava) ensurePatches(field, layer, field.ambientTime);
  const patches = lava ? patchesAt(layer, field.ambientTime) : null;
  const light = lava ? patchLightRows(field, layer) : null;
  const half = sprites.cell / 2;
  const from = Math.max(localY(layer, layer.draw.top), canvasTop);
  const to = Math.min(localY(layer, layer.draw.bottom), canvasTop + canvasHeight);
  const [firstRow, lastRow] = rowsBetween(from - SPACING / 2, to + SPACING / 2);
  const [, lastGridRow] = rowsBetween(0, layer.height);
  const [firstColumn, lastColumn] = columnsOf(field, layer);
  const clicked = field.clicks.length > 0;
  if (raining) pruneRainEras(layer, firstColumn, lastColumn, Math.max(lastRow, lastGridRow), field.ambientTime);
  const rain = raining ? rainHeads(layer, firstColumn, lastColumn, field.ambientTime) : null;
  const eras = layer.rainEras;
  const scenes = opacity > 0 ? litScenes(field, layer, lastGridRow + 1, [firstRow, lastRow]) : [];
  const { sweep } = field;
  const sweepFrom = sweep ? layer.sweepFrom : null;

  for (let row = firstRow; row <= lastRow; row += 1) {
    const y = row * SPACING + SPACING / 2;
    const dotY = screenY(layer, y);
    const drawY = Math.round((y - canvasTop) * ratio) - half;
    const gridRow = row >= 0 && row <= lastGridRow;
    const rowSlot = (row - drawn.rowBase) * drawn.stride - drawn.columnBase;
    if (light && gridRow) refreshPatchRow(field, layer, light, patches, row, field.ambientTime);

    for (let column = firstColumn; column <= lastColumn; column += 1) {
      const x = offsetX + column * SPACING;
      const dotX = screenX(layer, x);
      const spot = cellKey(row, column);
      const touch = cursorGlow(field.cursor, dotX, dotY);
      const clickLight = clicked ? clickGlow(field.clicks, layer.bites, dotX, dotY, spot, scroll) : 0;
      const ring = sweep ? ringGlow(sweep, dotX, dotY) : 0;
      const glow = touch * regrowth(layer.gnawed, spot, now) + clickLight + ownGlow(layer, x, y, spot, now, opacity) + ring;
      const level = gridRow && column >= 0 && column < columns ? gridLevel(layer, light, lavaShare, scenes, opacity, row * columns + column, glow, now) : Math.min(1, glow);
      const drop = rain?.[column - firstColumn];
      const era = drop ? eraOf(drop, row, eras) : null;
      const before = sweepFrom && !reached(sweep, dotX, dotY) ? sweepFrom : null;
      const strip = era?.sprites ?? before ?? sprites;
      const falling = drop ? rainSprite(drop, strip.glyphs, layer.seed.rain, column, row, level, opacity, field.ambientTime) : -1;
      const glyph = falling >= 0 && clicked && repelled(field.clicks, dotX, dotY, scroll, now) ? -1 : falling;
      if (glyph >= 0) {
        if (touch > 0) layer.gnawed.set(spot, now);
        if (clicked) biteAt(field.clicks, layer.bites, dotX, dotY, spot, scroll);
        if (layer.drops.length > 0) biteAt(layer.drops, layer.bites, x, y, spot, 0);
      }
      const [image, sprite, stamp] = glyph < 0
        ? [before ?? sprites, Math.round(level * (SPRITE_STEPS - 1)), before ? SWEEP.stamp : 0]
        : [strip, glyph, era?.stamp ?? (before ? SWEEP.stamp : 0)];
      const slot = rowSlot + column;
      if (drawn.steps[slot] === stamp + sprite) continue;

      const drawX = Math.round((x + field.bleed) * ratio) - half;
      if (drawn.steps[slot] !== UNDRAWN) context.clearRect(drawX, drawY, cell, cell);
      const [sourceX, sourceY] = spriteOrigin(image, sprite);
      const inset = (cell - image.cell) / 2;
      context.drawImage(image.canvas, sourceX, sourceY, image.cell, image.cell, drawX + inset, drawY + inset, image.cell, image.cell);
      drawn.steps[slot] = stamp + sprite;
    }
  }
}

/**
 * Nível de sprite carimbado em cada ponto do canvas da camada, para só redesenhar o que mudou (as células dos pontos
 * não se sobrepõem). Recomeça, com o canvas limpo, quando o canvas muda de lugar, de tamanho ou de sprites.
 */
function drawnCells(field, layer, sprites) {
  const { drawn, canvasTop } = layer;
  if (drawn && drawn.sprites === sprites && drawn.canvasTop === canvasTop) return drawn;

  const stride = Math.ceil((field.width + 2 * field.bleed) / SPACING) + 3;
  const rows = Math.ceil(field.canvasHeight / SPACING) + 3;
  layer.context.setTransform(1, 0, 0, 1, 0, 0);
  layer.context.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
  layer.drawn = {
    sprites,
    canvasTop,
    stride,
    rowBase: Math.floor(canvasTop / SPACING) - 1,
    columnBase: Math.floor((-field.bleed - field.offsetX) / SPACING) - 1,
    steps: new Int16Array(rows * stride).fill(UNDRAWN),
  };
  return layer.drawn;
}

function rainHeads(layer, firstColumn, lastColumn, now) {
  const heads = [];
  for (let column = firstColumn; column <= lastColumn; column += 1) {
    const { phase, speed, gap, trail } = rainColumn(layer, column);
    const headAt = (time) => Math.floor(phase + (speed * time) / 1000);
    heads.push({ head: headAt(now), gap, trail, bounds: layer.rainEras.map((era) => headAt(era.until)) });
  }
  return heads;
}

/**
 * Era da gota que passa por `row`, ou null para a tira atual. Cada gota da coluna é uma faixa de `gap` em `gap` linhas
 * que só desce; ela pertence à era mais antiga em que já tinha entrado na camada (cabeça na linha 0 ou abaixo).
 */
function eraOf({ head, gap, bounds }, row, eras) {
  const birth = Math.floor((head - row) / gap) * gap;
  const index = bounds.findIndex((bound) => birth <= bound);
  return index < 0 ? null : eras[index];
}

/** Descarta as eras cujas gotas já passaram todas de `bottom` em todas as colunas. */
function pruneRainEras(layer, firstColumn, lastColumn, bottom, now) {
  if (layer.rainEras.length === 0) return;
  layer.rainEras = layer.rainEras.filter((era) => {
    for (let column = firstColumn; column <= lastColumn; column += 1) {
      const { phase, speed, gap, trail } = rainColumn(layer, column);
      const youngest = Math.floor(Math.floor(phase + (speed * era.until) / 1000) / gap) * gap;
      if (Math.floor(phase + (speed * now) / 1000) - youngest - trail < bottom) return true;
    }
    return false;
  });
}

function rainColumn(layer, column) {
  const cached = layer.rainColumns.get(column);
  if (cached) return cached;

  const pick = (salt, [min, max]) => min + hash(layer.seed.rain, column, salt) * (max - min);
  const params = {
    phase: pick(1, [0, 1000]),
    speed: pick(2, RAIN.speed),
    gap: Math.round(pick(3, RAIN.gap)),
    trail: Math.round(pick(4, RAIN.trail)),
  };
  layer.rainColumns.set(column, params);
  return params;
}

/**
 * Sprite do caractere da chuva neste ponto, ou -1 quando nenhuma coluna passa por ele, quando a gota é de uma era sem
 * caracteres ou quando a opacidade deixa o caractere apagado demais (aí fica o ponto). A escolha do caractere depende só
 * da semente e do tempo, então trocar o conjunto de caracteres não reinicia a chuva.
 */
function rainSprite({ head, gap, trail }, glyphs, seed, column, row, level, opacity, now) {
  if (glyphs.length === 0) return -1;
  const distance = (((head - row) % gap) + gap) % gap;
  if (distance >= trail) return -1;

  const [low, high] = RAIN.alpha;
  const strength = Math.min(1, (1 - distance / trail) * (RAIN.base + (1 - RAIN.base) * level));
  const step = Math.round((opacity * (low + (high - low) * strength) * RAIN.steps) / high) - 1;
  if (step < 0) return -1;

  const salt = hash(seed, column, row);
  const epoch = Math.floor(now / (RAIN.flicker[0] + salt * (RAIN.flicker[1] - RAIN.flicker[0])) + salt * 7);
  const glyph = Math.floor(hash(seed ^ epoch, column, row) * glyphs.length);
  return SPRITE_STEPS + step * glyphs.length + glyph;
}

function hash(a, b, c) {
  let value = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  value = Math.imul(value ^ (value >>> 15), 0x85ebca6b);
  value = Math.imul(value ^ (value >>> 13), 0xc2b2ae35);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
}

function gridLevel({ pulses, heat }, light, lavaShare, scenes, opacity, key, glow, now) {
  const dim = pulses.get(key)?.dim ?? 0;
  const effect = opacity * (lavaShare * (light?.values[key] ?? 0) + sceneLevel(scenes, key));
  return Math.min(1, glow + effect + heatAt(heat, key, now)) * (1 - dim);
}

function cursorGlow(cursor, x, y) {
  return cursor.strength * CURSOR.gain * falloff(x, y, cursor.x, cursor.y, CURSOR.radius);
}

function clickGlow(clicks, bites, x, y, cell, scroll) {
  let total = 0;
  for (const drop of clicks) {
    const base = falloff(x, y, drop.x, drop.y - scroll, drop.radius);
    if (base === 0) continue;
    total += drop.strength * (bites.get(drop)?.shade.get(cell) ?? base);
  }
  return total;
}

/**
 * Marca a célula `cell`, onde um caractere da chuva aparece, como comida em cada foco de `drops` que a cobre. `x`, `y`
 * e os focos estão no mesmo espaço; `shiftY` desloca os focos para ele (a rolagem, nos cliques).
 */
function biteAt(drops, bites, x, y, cell, shiftY) {
  for (const drop of drops) {
    if (falloff(x, y, drop.x, drop.y - shiftY, drop.radius) === 0) continue;
    const bite = bites.get(drop) ?? { eaten: new Set(), shade: new Map() };
    bite.eaten.add(cell);
    bites.set(drop, bite);
  }
}

/**
 * Se um foco de clique recém-criado afasta os caracteres deste ponto: por `BITE.repel` depois do clique, a área livre
 * encolhe da borda do foco até o centro, e os caracteres voltam por fora.
 */
function repelled(clicks, x, y, scroll, now) {
  for (const drop of clicks) {
    const age = now - drop.born;
    if (age < BITE.repel && falloff(x, y, drop.x, drop.y - scroll, drop.radius) > age / BITE.repel) return true;
  }
  return false;
}

/** Quanto da luz do cursor já voltou na célula `cell` depois que um caractere passou por ela (de 0 a 1). */
function regrowth(gnawed, cell, now) {
  const at = gnawed.get(cell);
  return at === undefined ? 1 : smoothstep(0, BITE.regrow, now - at);
}

/**
 * Aproxima a luz de cada célula dos focos mordidos da forma nova (`biteTargets`), esquece os focos que acabaram e as
 * células em que a luz do cursor já voltou.
 */
function updateBites(field, layer, scroll, frames, now) {
  for (const [cell, at] of layer.gnawed) {
    if (now - at >= BITE.regrow) layer.gnawed.delete(cell);
  }
  if (layer.bites.size === 0) return;
  const rate = perFrames(BITE.ease, frames);
  for (const [drop, bite] of layer.bites) {
    const place = placeOf(field, layer, drop, scroll);
    if (!place) {
      layer.bites.delete(drop);
      continue;
    }
    const shade = new Map();
    for (const { key, base, target } of biteTargets(field, layer, place, bite.eaten)) {
      const current = bite.shade.get(key) ?? base;
      shade.set(key, current + (target - current) * rate);
    }
    bite.shade = shade;
  }
}

/** Centro e raio na tela de um foco ainda vivo (de clique ou do efeito da camada), ou null se ele já acabou. */
function placeOf(field, layer, drop, scroll) {
  if (field.clicks.includes(drop)) return { x: drop.x, y: drop.y - scroll, radius: drop.radius };
  if (layer.drops.includes(drop)) return { x: screenX(layer, drop.x), y: screenY(layer, drop.y), radius: drop.radius * layer.scale };
  return null;
}

/**
 * Luz de cada célula visível de um foco mordido, em fração do brilho dele: zero nas comidas; as outras se juntam em
 * pedaços ligados, e cada pedaço guarda a própria luz e a redistribui num foco centrado nele, claro no meio e
 * dissipado nas bordas. O centro anda com o centro do pedaço e a borda mantém a folga do foco inteiro, então um foco
 * intacto fica igual ao original. `place` é o centro e o raio do foco na tela.
 */
function biteTargets(field, layer, place, eaten) {
  const cells = coveredCells(field, layer, place);
  if (!cells.some((cell) => eaten.has(cell.key))) return cells.map((cell) => ({ ...cell, target: cell.base }));

  const whole = centroid(cells);
  const margin = place.radius - Math.max(...cells.map((cell) => Math.hypot(cell.x - place.x, cell.y - place.y)));
  const gone = cells.filter((cell) => eaten.has(cell.key)).map((cell) => ({ ...cell, target: 0 }));
  const kept = pieces(cells, eaten).flatMap((piece) => {
    const own = centroid(piece);
    return reshape(piece, place.x + own.x - whole.x, place.y + own.y - whole.y, margin);
  });
  return [...gone, ...kept];
}

/** Células desta camada, visíveis na caixa dela, que o foco em `place` ilumina, com a posição na tela e o brilho original. */
function coveredCells(field, layer, place) {
  const { box } = layer;
  const reach = place.radius / layer.scale;
  const x = localX(layer, place.x);
  const y = localY(layer, place.y);
  const [firstColumn, lastColumn] = columnsOf(field, layer);
  const [firstRow, lastRow] = rowsBetween(y - reach, y + reach);
  const fromColumn = Math.max(firstColumn, Math.ceil((x - reach - field.offsetX) / SPACING));
  const toColumn = Math.min(lastColumn, Math.floor((x + reach - field.offsetX) / SPACING));
  const cells = [];

  for (let row = firstRow; row <= lastRow; row += 1) {
    const dotY = screenY(layer, row * SPACING + SPACING / 2);
    if (dotY < box.top || dotY > box.bottom) continue;
    for (let column = fromColumn; column <= toColumn; column += 1) {
      const dotX = screenX(layer, field.offsetX + column * SPACING);
      const base = falloff(dotX, dotY, place.x, place.y, place.radius);
      if (base > 0) cells.push({ key: cellKey(row, column), row, column, x: dotX, y: dotY, base });
    }
  }
  return cells;
}

/** Grupos de células não comidas ligadas pelos lados. */
function pieces(cells, eaten) {
  const open = new Map(cells.filter((cell) => !eaten.has(cell.key)).map((cell) => [cell.key, cell]));
  const found = [];
  for (const [key, cell] of open) {
    open.delete(key);
    const piece = [cell];
    for (let index = 0; index < piece.length; index += 1) {
      const { row, column } = piece[index];
      for (const next of [cellKey(row - 1, column), cellKey(row + 1, column), cellKey(row, column - 1), cellKey(row, column + 1)]) {
        const neighbor = open.get(next);
        if (!neighbor) continue;
        open.delete(next);
        piece.push(neighbor);
      }
    }
    found.push(piece);
  }
  return found;
}

/** Redistribui a luz original do pedaço num foco centrado em (`centerX`, `centerY`) que alcança todas as células dele. */
function reshape(piece, centerX, centerY, margin) {
  const reach = Math.max(...piece.map((cell) => Math.hypot(cell.x - centerX, cell.y - centerY))) + margin;
  const shape = piece.map((cell) => falloff(cell.x, cell.y, centerX, centerY, reach));
  const light = piece.reduce((sum, cell) => sum + cell.base, 0);
  const total = shape.reduce((sum, value) => sum + value, 0);
  return piece.map((cell, index) => ({ ...cell, target: total > 0 ? (light * shape[index]) / total : light / piece.length }));
}

function centroid(cells) {
  const x = cells.reduce((sum, cell) => sum + cell.x, 0) / cells.length;
  const y = cells.reduce((sum, cell) => sum + cell.y, 0) / cells.length;
  return { x, y };
}

function cellKey(row, column) {
  return (row + BITE.span / 2) * BITE.span + column + BITE.span / 2;
}

function ownGlow({ drops, waves, bites }, x, y, cell, now, opacity) {
  let total = 0;
  for (const drop of drops) {
    const base = falloff(x, y, drop.x, drop.y, drop.radius);
    if (base === 0) continue;
    total += opacity * drop.strength * (bites.get(drop)?.shade.get(cell) ?? base);
  }
  for (const wave of waves) {
    total += waveLevel(wave, x, y, now);
  }
  return total;
}

function waveLevel(wave, x, y, now) {
  const age = now - wave.born;
  if (age < 0) return 0;
  const dx = x - wave.x;
  const dy = y - wave.y;
  const band = 1 - Math.abs(Math.sqrt(dx * dx + dy * dy) - age * WAVE.speed) / WAVE.width;
  if (band <= 0) return 0;
  return WAVE.gain * (1 - age / WAVE.life) * band * band;
}

function falloff(x, y, centerX, centerY, radius) {
  const dx = (x - centerX) / radius;
  const dy = (y - centerY) / radius;
  const inner = 1 - (dx * dx + dy * dy);
  if (inner <= 0) return 0;
  return inner * inner;
}

function smoothstep(edge0, edge1, value) {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function between([min, max]) {
  return min + Math.random() * (max - min);
}

function createNoise() {
  const gradients = [
    [1, 1, 0],
    [-1, 1, 0],
    [1, -1, 0],
    [-1, -1, 0],
    [1, 0, 1],
    [-1, 0, 1],
    [1, 0, -1],
    [-1, 0, -1],
    [0, 1, 1],
    [0, -1, 1],
    [0, 1, -1],
    [0, -1, -1],
  ];
  const offsets = [
    [1, 0, 0, 1, 1, 0],
    [1, 0, 0, 1, 0, 1],
    [0, 0, 1, 1, 0, 1],
    [0, 0, 1, 0, 1, 1],
    [0, 1, 0, 0, 1, 1],
    [0, 1, 0, 1, 1, 0],
  ];
  const order = Array.from({ length: 256 }, (_, index) => index);
  for (let index = order.length - 1; index > 0; index -= 1) {
    const other = Math.floor(Math.random() * (index + 1));
    [order[index], order[other]] = [order[other], order[index]];
  }
  const perm = Uint8Array.from([...order, ...order]);
  const skew = 1 / 3;
  const unskew = 1 / 6;

  const corner = (i, j, k, x, y, z) => {
    const t = 0.6 - x * x - y * y - z * z;
    if (t < 0) return 0;
    const [gx, gy, gz] = gradients[perm[i + perm[j + perm[k]]] % 12];
    return t * t * t * t * (gx * x + gy * y + gz * z);
  };

  return (x, y, z) => {
    const s = (x + y + z) * skew;
    const i = Math.floor(x + s);
    const j = Math.floor(y + s);
    const k = Math.floor(z + s);
    const t = (i + j + k) * unskew;
    const x0 = x - i + t;
    const y0 = y - j + t;
    const z0 = z - k + t;
    const [i1, j1, k1, i2, j2, k2] = offsets[simplexCell(x0, y0, z0)];
    const ii = i & 255;
    const jj = j & 255;
    const kk = k & 255;

    return (
      32 *
      (corner(ii, jj, kk, x0, y0, z0) +
        corner(ii + i1, jj + j1, kk + k1, x0 - i1 + unskew, y0 - j1 + unskew, z0 - k1 + unskew) +
        corner(ii + i2, jj + j2, kk + k2, x0 - i2 + 2 * unskew, y0 - j2 + 2 * unskew, z0 - k2 + 2 * unskew) +
        corner(ii + 1, jj + 1, kk + 1, x0 - 1 + 3 * unskew, y0 - 1 + 3 * unskew, z0 - 1 + 3 * unskew))
    );
  };
}

function simplexCell(x, y, z) {
  if (x >= y) {
    if (y >= z) return 0;
    return x >= z ? 1 : 2;
  }
  if (y < z) return 3;
  return x < z ? 4 : 5;
}
