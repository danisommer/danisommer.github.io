import { h } from "./dom.js";

const SPACING = 22;
const FRAME_MS = 1000 / 60;
const OVERSCAN = 0.5;
const MARGIN = 0.25;
const MAX_RATIO = 2;
const LOOK = {
  hero: { size: [1.4, 2.6], alpha: [0.22, 0.95] },
  page: { size: [1.4, 2.4], alpha: [0.2, 0.85] },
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
const PULSE = { apex: 0.85, beats: 2, edge: 2, life: [4200, 5800] };
const WAVE = { speed: 0.95, width: 36, gain: 0.85, life: 1100 };
const HEAT = { radius: 66, rate: 0.00011, max: 0.5, halfLife: 18000, touch: 0.3, pruneEvery: 2000, floor: 0.01 };
const PACKET = { max: 2, rate: 0.14, length: [6, 14], speed: 0.014, tail: 2 };

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

/**
 * Fundo de pontos por camada: cada seção de `main` (a janela) ganha a própria grade, presa a ela, com os próprios
 * toques que surgem e somem, pulsações, pacotes, ondas e rastro de calor; o que não é camada fica sem pontos.
 * O cursor aceso e os toques do clique são compartilhados: valem em coordenadas da tela e acendem todas as camadas
 * por onde passam. Cada camada só mantém canvas alocado enquanto alguma parte dela está visível, e só desenha a
 * faixa que não está encoberta por uma camada seguinte, com uma folga para a rolagem assíncrona.
 * Pausa com a aba oculta; com movimento reduzido, as grades ficam paradas. Sem canvas 2D, nada é criado.
 *
 * Devolve `{ wave(x, pageY) }`: onda na camada que está à frente no ponto (x na janela, y na página); sem efeito
 * quando as grades estão paradas.
 */
export function initDotField() {
  if (!document.createElement("canvas").getContext("2d")) {
    console.warn("Canvas 2D indisponível: o fundo de pontos foi desativado.");
    return { wave() {} };
  }

  const field = {
    main: document.querySelector("main"),
    header: document.querySelector(".site-header"),
    layers: [...document.querySelectorAll("main > section[id]")].map(createLayer),
    ratio: 0,
    width: 0,
    height: 0,
    overscan: 0,
    margin: 0,
    canvasHeight: 0,
    top: 0,
    columns: 0,
    offsetX: 0,
    clicks: [],
    cursor: { x: 0, y: 0, targetX: 0, targetY: 0, strength: 0, targetStrength: 0 },
    now: 0,
    lastPrune: 0,
    lastFrame: null,
    frame: null,
  };

  const running = () => !document.hidden && !reducedMotion.matches;

  const loop = (now) => {
    field.frame = null;
    if (!running()) return;
    step(field, now);
    paint(field);
    field.frame = requestAnimationFrame(loop);
  };

  const still = () => {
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
    field.clicks = [];
    field.cursor.strength = 0;
    field.layers.forEach(resetLayer);
    still();
  };

  const readColors = () => {
    for (const layer of field.layers) {
      layer.color = getComputedStyle(layer.element).getPropertyValue("--color-text").trim();
    }
  };

  const resize = () => {
    const width = field.main.clientWidth;
    const height = window.innerHeight;
    const ratio = Math.min(MAX_RATIO, window.devicePixelRatio || 1);
    const regrid = width !== field.width;
    const canvasHeight = Math.round(height * (1 + 2 * OVERSCAN));

    field.height = height;
    field.overscan = Math.round(height * OVERSCAN);
    field.margin = Math.round(height * MARGIN);
    field.top = field.header.offsetHeight;

    if (regrid) {
      field.width = width;
      field.columns = Math.floor(width / SPACING);
      field.offsetX = (width - (field.columns - 1) * SPACING) / 2;
      field.layers.forEach((layer) => {
        layer.pulses.clear();
        layer.heat.clear();
        layer.packets = [];
      });
    }
    if (regrid || ratio !== field.ratio || canvasHeight > field.canvasHeight) {
      field.ratio = ratio;
      field.canvasHeight = regrid ? canvasHeight : Math.max(field.canvasHeight, canvasHeight);
      field.layers.filter((layer) => layer.allocated).forEach((layer) => allocate(field, layer));
    }
    drawIfStill();
  };

  window.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse") return;
    const { cursor } = field;

    if (cursor.strength < 0.01) {
      cursor.x = event.clientX;
      cursor.y = event.clientY;
    }
    cursor.targetX = event.clientX;
    cursor.targetY = event.clientY;
    cursor.targetStrength = 1;
  });

  document.documentElement.addEventListener("pointerleave", () => {
    field.cursor.targetStrength = 0;
  });

  window.addEventListener("pointerdown", (event) => {
    if (!running()) return;
    const now = performance.now();
    field.clicks.push(createDrop(event.clientX, event.clientY + window.scrollY, now));
    if (event.pointerType === "mouse") return;
    for (const layer of field.layers) {
      addHeat(field, layer, localX(layer, event.clientX), localY(layer, event.clientY), HEAT.touch, now);
    }
  });

  new MutationObserver(() => {
    readColors();
    drawIfStill();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  window.addEventListener("resize", resize);
  new ResizeObserver(resize).observe(field.main);
  window.addEventListener("scroll", drawIfStill, { passive: true });
  document.addEventListener("visibilitychange", sync);
  reducedMotion.addEventListener("change", sync);

  document.documentElement.classList.add("has-dot-field");
  readColors();
  resize();
  sync();

  return {
    wave(x, pageY) {
      if (!running()) return;
      const y = pageY - window.scrollY;
      const layer = layerAt(field.layers, y);
      if (!layer) return;
      Object.assign(layer, frameOf(layer.element));
      layer.waves.push({ x: localX(layer, x), y: localY(layer, y), born: performance.now() });
    },
  };
}

function createLayer(element) {
  const canvas = h("canvas");
  element.prepend(h("div", { class: "dot-field", "aria-hidden": "true" }, canvas));

  return {
    element,
    canvas,
    context: canvas.getContext("2d"),
    look: LOOK[element.classList.contains("hero") ? "hero" : "page"],
    color: "",
    allocated: false,
    canvasTop: null,
    left: 0,
    top: 0,
    height: 0,
    scale: 1,
    live: { top: 0, bottom: 0 },
    draw: null,
    drops: [],
    lastDrop: -Infinity,
    pulses: new Map(),
    waves: [],
    heat: new Map(),
    packets: [],
    lit: new Map(),
  };
}

function resetLayer(layer) {
  layer.drops = [];
  layer.waves = [];
  layer.packets = [];
  layer.pulses.clear();
  layer.heat.clear();
  layer.lit.clear();
}

function frameOf(element) {
  const box = element.getBoundingClientRect();
  const height = element.offsetHeight;
  return { left: box.left, top: box.top, height, scale: height > 0 ? box.height / height : 1 };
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

function measure(field) {
  let cover = Infinity;

  for (let index = field.layers.length - 1; index >= 0; index -= 1) {
    const layer = field.layers[index];
    Object.assign(layer, frameOf(layer.element));

    const boxBottom = layer.top + layer.height * layer.scale;
    const top = Math.max(layer.top, field.top);
    const bottom = Math.min(boxBottom, cover);
    const drawTop = Math.max(layer.top, top - field.margin);
    const drawBottom = Math.min(boxBottom, bottom + field.margin, field.height + field.margin);

    layer.live = { top, bottom: Math.min(bottom, field.height) };
    layer.draw = drawBottom > drawTop ? { top: drawTop, bottom: drawBottom } : null;
    cover = Math.min(cover, layer.top);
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

  field.lastFrame = now;
  field.now = now;
  cursor.x += dx * perFrames(follow, frames);
  cursor.y += dy * perFrames(follow, frames);
  cursor.strength += (cursor.targetStrength - cursor.strength) * perFrames(fade, frames);

  measure(field);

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
  const share = Math.max(0, layer.live.bottom - layer.live.top) / (field.height - field.top);
  const target = Math.round(targetDrops(field) * share);

  layer.drops = layer.drops.filter((drop) => now - drop.born < drop.life && drop.y + drop.radius > top && drop.y - drop.radius < bottom);
  if (layer.drops.length < target && now - layer.lastDrop >= spawnGap(layer.drops.length, target)) {
    const point = spawnPoint(field, layer, top, bottom);
    layer.drops.push(createDrop(point.x, point.y, now));
    layer.lastDrop = now;
  }
  for (const drop of layer.drops) {
    drop.strength = dropStrength(drop, now);
    if (atApex(drop) && happens(DROP.pulse.rate, frames)) addPulse(field, layer, drop.x, drop.y, drop.radius, DROP.pulse, now);
  }
  for (const drop of field.clicks) {
    const y = drop.y - scroll;
    if (atApex(drop) && inside(y, layer.live) && happens(DROP.pulse.rate, frames)) {
      addPulse(field, layer, localX(layer, drop.x), localY(layer, y), drop.radius / layer.scale, DROP.pulse, now);
    }
  }
  if (cursor.strength >= PULSE.apex && inside(cursor.y, layer.live) && happens(CURSOR.pulse.rate, frames)) {
    addPulse(field, layer, localX(layer, cursor.x), localY(layer, cursor.y), CURSOR.radius / layer.scale, CURSOR.pulse, now);
  }
  updatePulses(layer.pulses, now);

  layer.waves = layer.waves.filter((wave) => now - wave.born < WAVE.life);
  if (cursor.strength > 0.5) {
    addHeat(field, layer, localX(layer, cursor.x), localY(layer, cursor.y), HEAT.rate * frames * FRAME_MS * cursor.strength, now);
  }
  if (layer.packets.length < PACKET.max && happens(PACKET.rate * share, frames)) {
    const packet = createPacket(field, top, bottom, now);
    if (packet) layer.packets.push(packet);
  }
  updatePackets(field, layer, now);
}

function inside(y, { top, bottom }) {
  return y >= top && y < bottom;
}

function rowsWithin(top, bottom) {
  return [Math.max(0, Math.ceil((top - SPACING / 2) / SPACING)), Math.floor((bottom - SPACING / 2) / SPACING)];
}

function addHeat(field, layer, x, y, amount, now) {
  const radius = HEAT.radius / layer.scale;
  const reach = Math.ceil(radius / SPACING);
  const centerColumn = Math.round((x - field.offsetX) / SPACING);
  const centerRow = Math.round((y - SPACING / 2) / SPACING);
  const [firstRow, lastRow] = rowsWithin(localY(layer, layer.live.top), localY(layer, layer.live.bottom));

  for (let row = Math.max(firstRow, centerRow - reach); row <= Math.min(lastRow, centerRow + reach); row += 1) {
    for (let column = Math.max(0, centerColumn - reach); column <= Math.min(field.columns - 1, centerColumn + reach); column += 1) {
      const weight = falloff(field.offsetX + column * SPACING, row * SPACING + SPACING / 2, x, y, radius);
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

function createPacket(field, top, bottom, now) {
  const [firstRow, lastRow] = rowsWithin(top, bottom);
  if (lastRow < firstRow) return null;

  const row = firstRow + Math.floor(Math.random() * (lastRow - firstRow + 1));
  const column = Math.floor(Math.random() * field.columns);
  const length = Math.round(between(PACKET.length));
  const across = Math.random() < 0.5;
  const direction = (start, limit) => (start + length <= limit ? 1 : -1);

  return {
    row,
    column,
    length,
    born: now,
    rowStep: across ? 0 : direction(row, lastRow),
    columnStep: across ? direction(column, field.columns - 1) : 0,
  };
}

function updatePackets(field, layer, now) {
  layer.lit.clear();
  layer.packets = layer.packets.filter((packet) => {
    const head = Math.floor((now - packet.born) * PACKET.speed);
    if (head >= packet.length + PACKET.tail) return false;

    for (let behind = 0; behind <= PACKET.tail; behind += 1) {
      const index = head - behind;
      if (index < 0 || index >= packet.length) continue;
      const row = packet.row + packet.rowStep * index;
      const column = packet.column + packet.columnStep * index;
      if (column < 0 || column >= field.columns || row < 0) continue;
      const key = row * field.columns + column;
      layer.lit.set(key, Math.max(layer.lit.get(key) ?? 0, 1 - behind / (PACKET.tail + 1)));
    }
    return true;
  });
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

function spawnGap(count, target) {
  const [min, max] = DROP.gap;
  return min + (max - min) * (count / target);
}

function targetDrops({ width, height }) {
  const [min, max] = DROP.count;
  return Math.min(max, Math.max(min, Math.round((width * height) / DROP.areaPerDrop)));
}

function onScreen(y, radius, height) {
  return y > -radius && y < height + radius;
}

function spawnPoint(field, layer, top, bottom) {
  let best = null;
  let bestDistance = -1;

  for (let attempt = 0; attempt < DROP.candidates; attempt += 1) {
    const candidate = { x: Math.random() * field.width, y: top + Math.random() * (bottom - top) };
    const distance = Math.min(...layer.drops.map((drop) => Math.hypot(drop.x - candidate.x, drop.y - candidate.y)));
    if (distance > bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}

function createDrop(x, y, now) {
  return { x, y, born: now, life: between(DROP.life), radius: between(DROP.radius), strength: 0 };
}

function dropStrength(drop, now) {
  return DROP.gain * Math.sin(Math.PI * ((now - drop.born) / drop.life)) ** DROP.shape;
}

function atApex(drop) {
  return drop.strength >= DROP.gain * PULSE.apex;
}

function allocate(field, layer) {
  const { canvas, context } = layer;
  canvas.width = Math.round(field.width * field.ratio);
  canvas.height = Math.round(field.canvasHeight * field.ratio);
  canvas.style.height = `${field.canvasHeight}px`;
  context.setTransform(field.ratio, 0, 0, field.ratio, 0, 0);
  layer.allocated = true;
  layer.canvasTop = null;
}

function release(layer) {
  if (!layer.allocated) return;
  layer.canvas.width = 0;
  layer.canvas.height = 0;
  layer.allocated = false;
  layer.drops = [];
  layer.waves = [];
  layer.packets = [];
  layer.pulses.clear();
  layer.lit.clear();
}

function place(field, layer) {
  const from = localY(layer, layer.draw.top);
  const to = localY(layer, layer.draw.bottom);
  if (layer.canvasTop !== null && from >= layer.canvasTop && to <= layer.canvasTop + field.canvasHeight) return;

  const centered = (from + to - field.canvasHeight) / 2;
  const limit = Math.max(0, layer.height - field.canvasHeight);
  layer.canvasTop = Math.round(Math.min(limit, Math.max(0, centered)) * field.ratio) / field.ratio;
  layer.canvas.style.transform = `translateY(${layer.canvasTop}px)`;
}

function paint(field) {
  const scroll = window.scrollY;

  for (const layer of field.layers) {
    if (!layer.draw) {
      release(layer);
      continue;
    }
    if (!layer.allocated) allocate(field, layer);
    place(field, layer);
    drawLayer(field, layer, scroll);
  }
}

function drawLayer(field, layer, scroll) {
  const { context, look, canvasTop, pulses, heat, lit } = layer;
  const { size, alpha } = look;
  const { columns, offsetX, width, canvasHeight, now } = field;
  const from = Math.max(localY(layer, layer.draw.top), canvasTop);
  const to = Math.min(localY(layer, layer.draw.bottom), canvasTop + canvasHeight);
  const [firstRow, lastRow] = rowsWithin(from - SPACING / 2, to + SPACING / 2);

  context.clearRect(0, 0, width, canvasHeight);
  context.fillStyle = layer.color;

  for (let row = firstRow; row <= lastRow; row += 1) {
    const y = row * SPACING + SPACING / 2;
    const screenY = layer.top + y * layer.scale;

    for (let column = 0; column < columns; column += 1) {
      const x = offsetX + column * SPACING;
      const key = row * columns + column;
      const dim = pulses.get(key)?.dim ?? 0;
      const glow =
        sharedGlow(field, layer.left + x * layer.scale, screenY, scroll) +
        ownGlow(layer, x, y, now) +
        heatAt(heat, key, now) +
        (lit.get(key) ?? 0);
      const level = Math.min(1, glow) * (1 - dim);

      context.globalAlpha = alpha[0] + (alpha[1] - alpha[0]) * level;
      context.beginPath();
      context.arc(x, y - canvasTop, (size[0] + (size[1] - size[0]) * level) / 2, 0, Math.PI * 2);
      context.fill();
    }
  }
  context.globalAlpha = 1;
}

function sharedGlow({ cursor, clicks }, x, y, scroll) {
  let total = cursor.strength * CURSOR.gain * falloff(x, y, cursor.x, cursor.y, CURSOR.radius);
  for (const drop of clicks) {
    total += drop.strength * falloff(x, y, drop.x, drop.y - scroll, drop.radius);
  }
  return total;
}

function ownGlow({ drops, waves }, x, y, now) {
  let total = 0;
  for (const drop of drops) {
    total += drop.strength * falloff(x, y, drop.x, drop.y, drop.radius);
  }
  for (const wave of waves) {
    total += waveLevel(wave, x, y, now);
  }
  return total;
}

function waveLevel(wave, x, y, now) {
  const age = now - wave.born;
  if (age < 0) return 0;
  const band = 1 - Math.abs(Math.hypot(x - wave.x, y - wave.y) - age * WAVE.speed) / WAVE.width;
  if (band <= 0) return 0;
  return WAVE.gain * (1 - age / WAVE.life) * band * band;
}

function falloff(x, y, centerX, centerY, radius) {
  const distance = Math.hypot(x - centerX, y - centerY) / radius;
  if (distance >= 1) return 0;
  const inner = 1 - distance * distance;
  return inner * inner;
}

function between([min, max]) {
  return min + Math.random() * (max - min);
}
