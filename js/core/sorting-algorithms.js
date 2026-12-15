const BARS = { longest: 0.72, follow: 12 };
const TIME = { shuffle: 0.9, sort: 10, usualBars: 60, sweep: 0.9, done: 2.8 };
const LEVEL = { body: 0.2, tip: 0.75, litBody: 0.7, compared: 0.5, moved: 1 };
const LIT_FADE = 6;
const SWEEP_REACH = 2;

/**
 * Cada algoritmo ordena `values` no lugar e entrega, a cada comparação ou troca, as duas posições tocadas e o valor que
 * ficou em cada uma (`touch`).
 */
export const ALGORITHMS = { quicksort, mergeSort, heapsort, insertionSort };

/**
 * Palco do efeito Sorting Algorithms: uma barra horizontal por linha da camada, embaralhadas e ordenadas por um algoritmo
 * de `ALGORITHMS` depois do outro, todos no mesmo tempo (`TIME.sort` até `TIME.usualBars` barras; mais, com mais barras).
 * As barras tocadas acendem, e uma varredura marca o fim. Um clique embaralha de novo e passa ao próximo.
 */
export function createSortingAlgorithms(columns, rows) {
  const longest = columns * BARS.longest;
  const sizes = Array.from({ length: rows }, (_, index) => 1 + (index / (rows - 1)) * (longest - 1));
  const stage = {
    sizes,
    values: [],
    lengths: [...sizes],
    lit: sizes.map(() => 0),
    turn: Math.floor(Math.random() * Object.keys(ALGORITHMS).length),
    duration: TIME.sort * Math.sqrt(Math.max(1, rows / TIME.usualBars)),
    steps: [],
    played: 0,
    phase: "shuffle",
    time: 0,
  };
  restart(stage);

  return {
    warmUp: Math.random() * stage.duration,
    step: (seconds) => stepStage(stage, seconds),
    paint: (light) => paintBars(stage, light),
    tap: () => restart(stage),
  };
}

function restart(stage) {
  const algorithms = Object.values(ALGORITHMS);
  stage.values = shuffled(stage.sizes);
  stage.steps = [...algorithms[stage.turn % algorithms.length]([...stage.values])];
  stage.turn += 1;
  stage.played = 0;
  enter(stage, "shuffle");
}

function enter(stage, phase) {
  stage.phase = phase;
  stage.time = 0;
}

function stepStage(stage, seconds) {
  stage.time += seconds;
  PHASES[stage.phase](stage);
  const follow = 1 - Math.exp(-seconds * BARS.follow);
  const fade = Math.exp(-seconds * LIT_FADE);
  stage.values.forEach((value, index) => {
    stage.lengths[index] += (value - stage.lengths[index]) * follow;
    stage.lit[index] *= fade;
  });
}

const PHASES = {
  shuffle(stage) {
    if (stage.time >= TIME.shuffle) enter(stage, "sort");
  },
  sort(stage) {
    const due = Math.min(stage.steps.length, Math.floor((stage.time / stage.duration) * stage.steps.length));
    for (; stage.played < due; stage.played += 1) play(stage, stage.steps[stage.played]);
    if (stage.played === stage.steps.length) enter(stage, "done");
  },
  done(stage) {
    const front = (stage.time / TIME.sweep) * stage.lit.length;
    stage.lit.forEach((_, index) => {
      if (Math.abs(index - front) < SWEEP_REACH) stage.lit[index] = LEVEL.moved;
    });
    if (stage.time >= TIME.done) restart(stage);
  },
};

function play({ values, lit }, { places, left, level }) {
  places.forEach((place, index) => {
    values[place] = left[index];
    lit[place] = Math.max(lit[place], level);
  });
}

function paintBars({ lengths, lit }, light) {
  lengths.forEach((length, row) => {
    for (let column = 0; column < length; column += 1) {
      const tip = length - column <= 1.5;
      const level = tip ? Math.max(LEVEL.tip, lit[row]) : Math.max(LEVEL.body, lit[row] * LEVEL.litBody);
      light.put(column, row, level * Math.min(1, length - column));
    }
  });
}

function shuffled(sizes) {
  const values = [...sizes];
  for (let index = values.length - 1; index > 0; index -= 1) swap(values, index, Math.floor(Math.random() * (index + 1)));
  return values;
}

function swap(values, first, second) {
  [values[first], values[second]] = [values[second], values[first]];
}

function touch(values, first, second, level = LEVEL.moved) {
  return { places: [first, second], left: [values[first], values[second]], level };
}

function* quicksort(values, low = 0, high = values.length - 1) {
  if (low >= high) return;
  let wall = low;
  for (let index = low; index < high; index += 1) {
    yield touch(values, index, high, LEVEL.compared);
    if (values[index] >= values[high]) continue;
    swap(values, index, wall);
    yield touch(values, index, wall);
    wall += 1;
  }
  swap(values, wall, high);
  yield touch(values, wall, high);
  yield* quicksort(values, low, wall - 1);
  yield* quicksort(values, wall + 1, high);
}

function* mergeSort(values, low = 0, end = values.length) {
  if (end - low < 2) return;
  const middle = Math.floor((low + end) / 2);
  yield* mergeSort(values, low, middle);
  yield* mergeSort(values, middle, end);
  const left = values.slice(low, middle);
  const right = values.slice(middle, end);
  for (let index = low; index < end; index += 1) {
    const fromLeft = right.length === 0 || (left.length > 0 && left[0] <= right[0]);
    values[index] = (fromLeft ? left : right).shift();
    yield touch(values, index, index);
  }
}

function* heapsort(values) {
  for (let root = Math.floor(values.length / 2) - 1; root >= 0; root -= 1) yield* sink(values, root, values.length);
  for (let end = values.length - 1; end > 0; end -= 1) {
    swap(values, 0, end);
    yield touch(values, 0, end);
    yield* sink(values, 0, end);
  }
}

function* sink(values, root, end) {
  const left = 2 * root + 1;
  if (left >= end) return;
  const child = left + 1 < end && values[left + 1] > values[left] ? left + 1 : left;
  if (values[root] >= values[child]) return;
  swap(values, root, child);
  yield touch(values, root, child);
  yield* sink(values, child, end);
}

function* insertionSort(values) {
  for (let end = 1; end < values.length; end += 1) {
    for (let index = end; index > 0 && values[index - 1] > values[index]; index -= 1) {
      swap(values, index - 1, index);
      yield touch(values, index - 1, index);
    }
  }
}
