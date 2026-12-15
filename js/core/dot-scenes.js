import { createGaltonBoard } from "./galton-board.js";
import { createSortingAlgorithms } from "./sorting-algorithms.js";

const STAGES = { galton: createGaltonBoard, sort: createSortingAlgorithms };
const SLACK = 8;
const STEP = 1 / 30;
const LONGEST_FRAME = 0.25;

/** Efeitos de `EFFECTS` (appearance.js) que são cenas. */
export const SCENES = Object.keys(STAGES);

/**
 * Cena de um efeito numa camada do fundo: um palco só, do topo da camada até o fim da parte dela que aparece. Um palco
 * (galton-board.js, sorting-algorithms.js) conta em células da grade e tem `warmUp` (os segundos que ele já nasce
 * adiantado), `step(seconds)`, `paint(light)` e `tap(column, row)`. Ele recomeça quando a camada muda de largura ou
 * muda mais de `SLACK` linhas de altura.
 */
export function createScene(effect, now) {
  return { create: STAGES[effect], stage: null, columns: 0, rows: 0, values: new Float32Array(0), at: now };
}

/** Avança o palco, de `stageRows` linhas, pinta as da camada de `firstRow` a `lastRow` e devolve o nível dos pontos dela. */
export function drawScene(scene, { columns, rows, stageRows }, [firstRow, lastRow], now) {
  const seconds = Math.min(LONGEST_FRAME, (now - scene.at) / 1000);
  const first = Math.max(0, firstRow);
  const last = Math.min(rows - 1, lastRow);
  scene.at = now;
  if (scene.values.length !== columns * rows) scene.values = new Float32Array(columns * rows);
  fit(scene, columns, stageRows);
  advance(scene.stage, seconds);
  scene.values.fill(0, first * columns, (last + 1) * columns);
  scene.stage.paint(createLight(scene.values, columns, first, last));
  return scene.values;
}

/** Leva um clique ao palco. */
export function tapScene({ stage, columns, rows }, column, row) {
  stage.tap(Math.min(columns - 1, Math.max(0, column)), Math.min(rows - 1, Math.max(0, row)));
}

function fit(scene, columns, rows) {
  if (scene.columns === columns && Math.abs(scene.rows - rows) <= SLACK) return;
  scene.stage = scene.create(columns, rows);
  scene.columns = columns;
  scene.rows = rows;
  advance(scene.stage, scene.stage.warmUp);
}

function advance(stage, seconds) {
  for (let left = seconds; left > 0; left -= STEP) stage.step(Math.min(STEP, left));
}

/** Escrita dos níveis: em cada ponto vale o maior; `glow` acende em volta de uma posição entre pontos. */
function createLight(values, columns, first, last) {
  const put = (column, row, level) => {
    if (column < 0 || column >= columns || row < first || row > last) return;
    const key = row * columns + column;
    values[key] = Math.max(values[key], level);
  };
  const glow = (x, y, radius, level) => {
    for (let row = Math.ceil(y - radius); row <= y + radius; row += 1) {
      for (let column = Math.ceil(x - radius); column <= x + radius; column += 1) {
        const inner = 1 - ((column - x) ** 2 + (row - y) ** 2) / radius ** 2;
        if (inner > 0) put(column, row, level * inner * inner);
      }
    }
  };
  return { put, glow };
}
