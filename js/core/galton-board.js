const BINS = { share: 0.42, rows: [4, 14] };
const SPREAD = { deviations: 2.2, stride: [1, 2], pins: 2.5 };
const BALL = { row: 0.12, fall: 20, radius: 1.15, gap: [0.5, 1.5], perSecond: 5 };
const CYCLE = { fill: 11, hold: 2.6, curve: 0.8, drain: 1 };
const TAP = { balls: 12, gap: 0.07, most: 600 };
const LEVEL = { pin: 0.2, hit: 0.8, bar: 0.62 };
const HIT_FADE = 3;

/**
 * Palco do efeito Galton Board: uma tábua da altura da camada. As bolinhas entram no topo, desviam ao acaso para um lado
 * em cada linha de pinos e se empilham no fim; quando a pilha mais alta enche, a curva normal esperada se acende sobre o
 * histograma e ele se esvazia. Um clique solta `TAP.balls` bolinhas dali. As posições (`place`) contam a partir do centro,
 * em passos de `stride` colunas.
 */
export function createGaltonBoard(columns, rows) {
  const board = createBoard(columns, rows);
  return {
    warmUp: board.depth * BALL.row + Math.random() * board.ballGap * (board.height / board.tallestShare),
    step: (seconds) => stepBoard(board, seconds),
    paint: (light) => paintBoard(board, light),
    tap(column, row) {
      if (board.balls.length + TAP.balls <= TAP.most) dropFrom(board, column, row);
    },
  };
}

/**
 * A largura comporta `SPREAD.deviations` desvios padrão para cada lado. Numa tábua curta, cada desvio anda mais colunas
 * para ocupá-la. Numa alta demais para a largura, os pinos puxam de leve para o centro (`pull`), o que estabiliza a
 * variância e mantém a distribuição normal.
 */
function createBoard(columns, rows) {
  const center = Math.floor((columns - 1) / 2);
  const height = clamp(Math.floor(rows * BINS.share), BINS.rows);
  const depth = rows - height - 2;
  const widest = center / SPREAD.deviations;
  const stride = clamp(Math.round(widest / Math.sqrt(depth)), SPREAD.stride);
  const room = (widest / stride) ** 2;
  const varianceAt = depth > room ? (row) => room * (1 - (1 - 1 / room) ** row) : (row) => row;
  const tallestShare = 2 / Math.sqrt(2 * Math.PI * varianceAt(depth));
  const limit = Math.floor((center - 1) / stride);

  return {
    center,
    stride,
    limit,
    depth,
    height,
    floor: rows - 1,
    tallestShare,
    pull: depth > room ? 1 / (2 * room) : 0,
    variance: varianceAt(depth),
    ballGap: Math.max(1 / BALL.perSecond, (CYCLE.fill * tallestShare) / height),
    pins: pinsOf(depth, limit, varianceAt),
    bars: new Map(),
    balls: [],
    hits: new Map(),
    phase: "fill",
    time: 0,
    wait: 0,
  };
}

/** Pinos por onde quase todas as bolinhas passam: um funil que se abre com a variância de cada linha. */
function pinsOf(depth, limit, varianceAt) {
  return Array.from({ length: depth }, (_, index) => index + 1).flatMap((row) => {
    const reach = Math.min(limit, row, Math.ceil(SPREAD.pins * Math.sqrt(varianceAt(row))));
    const edge = reach - ((reach + row) % 2);
    return Array.from({ length: edge + 1 }, (_, index) => ({ place: index * 2 - edge, row }));
  });
}

function stepBoard(board, seconds) {
  board.time += seconds;
  board.wait -= seconds;
  while (board.wait <= 0) {
    board.balls.push(createBall(0, 0));
    board.wait += board.ballGap * (BALL.gap[0] + Math.random() * (BALL.gap[1] - BALL.gap[0]));
  }
  PHASES[board.phase](board);
  fadeHits(board.hits, seconds);
  board.balls = board.balls.filter((ball) => !moveBall(board, ball, seconds));
}

const PHASES = {
  fill(board) {
    if (Math.max(0, ...board.bars.values()) >= board.height) enter(board, "hold");
  },
  hold(board) {
    if (board.time >= CYCLE.hold) enter(board, "drain");
  },
  drain(board) {
    if (board.time < CYCLE.drain) return;
    board.bars.clear();
    enter(board, "fill");
  },
};

function enter(board, phase) {
  board.phase = phase;
  board.time = 0;
}

function createBall(place, row, delay = 0) {
  return { place, next: place, row, time: -delay, y: null };
}

/** Solta as bolinhas do clique no pino mais próximo dele. */
function dropFrom(board, column, row) {
  const start = clamp(row, [0, board.depth - 1]);
  const place = clamp(Math.round((column - board.center) / board.stride), [-board.limit, board.limit]);
  const inward = place > 0 ? -1 : 1;
  const pin = (place + start) % 2 === 0 ? place : place + inward;
  for (let index = 0; index < TAP.balls; index += 1) board.balls.push(createBall(pin, start, index * TAP.gap));
}

/** Avança a bolinha, de pino em pino e depois em queda livre até a pilha; devolve se ela chegou lá. */
function moveBall(board, ball, seconds) {
  ball.time += seconds;
  while (ball.y === null && ball.time >= BALL.row) {
    ball.time -= BALL.row;
    ball.place = ball.next;
    ball.row += 1;
    if (ball.row > board.depth) ball.y = ball.row;
    else bounce(board, ball);
  }
  if (ball.y === null) return false;

  ball.y += seconds * BALL.fall;
  const stacked = board.bars.get(ball.place) ?? 0;
  if (ball.y < board.floor - stacked) return false;
  if (board.phase === "fill") board.bars.set(ball.place, Math.min(board.height, stacked + 1));
  return true;
}

function bounce({ limit, pull, hits }, ball) {
  const side = Math.random() < 0.5 - ball.place * pull ? 1 : -1;
  ball.next = Math.abs(ball.place + side) > limit ? ball.place - side : ball.place + side;
  hits.set(`${ball.place},${ball.row}`, { place: ball.place, row: ball.row, level: LEVEL.hit });
}

function fadeHits(hits, seconds) {
  for (const [key, hit] of hits) {
    hit.level -= seconds * HIT_FADE;
    if (hit.level <= 0) hits.delete(key);
  }
}

function paintBoard(board, light) {
  const columnOf = (place) => board.center + place * board.stride;
  for (const { place, row } of board.pins) light.put(columnOf(place), row, LEVEL.pin);
  for (const { place, row, level } of board.hits.values()) light.put(columnOf(place), row, level);
  paintBars(board, light, columnOf);
  if (board.phase !== "fill") paintCurve(board, light);
  for (const ball of board.balls) paintBall(ball, light, columnOf);
}

function paintBars(board, light, columnOf) {
  const kept = remaining(board);
  const side = board.stride - 1;
  for (const [place, stacked] of board.bars) {
    const height = stacked * kept;
    for (let step = 0; step < height; step += 1) {
      const level = LEVEL.bar * Math.min(1, height - step);
      for (let column = columnOf(place) - side; column <= columnOf(place) + side; column += 1) light.put(column, board.floor - step, level);
    }
  }
}

function paintCurve(board, light) {
  const { center, stride, variance, height, floor, phase, time } = board;
  const shown = phase === "hold" ? time / CYCLE.curve : 1;
  for (let distance = 0; distance <= Math.min(1, shown) * center; distance += 1) {
    const level = height * Math.exp(-((distance / stride) ** 2) / (2 * variance));
    if (level <= 0.4) return;
    light.glow(center - distance, floor + 1 - level, BALL.radius, remaining(board));
    light.glow(center + distance, floor + 1 - level, BALL.radius, remaining(board));
  }
}

function paintBall(ball, light, columnOf) {
  if (ball.time < 0) return;
  if (ball.y !== null) {
    light.glow(columnOf(ball.place), ball.y, BALL.radius, 1);
    return;
  }
  const progress = ball.time / BALL.row;
  light.glow(columnOf(ball.place + (ball.next - ball.place) * progress), ball.row + progress ** 2, BALL.radius, 1);
}

function remaining({ phase, time }) {
  return phase === "drain" ? Math.max(0, 1 - time / CYCLE.drain) : 1;
}

function clamp(value, [min, max]) {
  return Math.min(max, Math.max(min, value));
}
