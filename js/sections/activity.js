import { DOT_SPACING } from "../core/dot-field.js";
import { h, svg } from "../core/dom.js";
import { loadGithubActivity } from "../core/github-activity.js";
import { dateFormat, label, pluralRules } from "../core/i18n.js";
import { externalLink } from "../core/links.js";

const CELL = DOT_SPACING;
const ROWS = 7;
const FRAME = 1;
const SIDE = [2, 6, 8, 10, 12];
const SQUIRCLE_CORNER = 0.05;
const DAY_FORMAT = { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" };
const TIP_GAP = 6;

const state = { activity: null, dotField: null, weeks: 0 };

/**
 * Guarda a grade do fundo, carrega a atividade uma vez e reencaixa a placa sempre que o layout do topo muda. Passar
 * o ponteiro (ou tocar) num dia mostra a contagem dele num balão acima da marca.
 */
export function setup({ dotField }) {
  state.dotField = dotField;
  const board = document.querySelector(".hero-activity-board");
  board.addEventListener("pointerover", (event) => pointAt(board, event.target));
  board.addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "touch") hideTip(board);
  });
  document.addEventListener("pointerdown", (event) => {
    if (!board.contains(event.target)) hideTip(board);
  });
  new ResizeObserver(fit).observe(document.querySelector(".hero"));
  loadGithubActivity().then(show, (error) => console.error(error));
}

/**
 * Contribuições no GitHub dos últimos 12 meses no topo da página, numa placa encaixada na grade do fundo e centrada
 * no bloco (na posição da grade mais próxima do centro): a moldura fica entre duas fileiras de pontos e cada dia
 * ocupa um ponto da grade (coluna = semana, linha = dia da semana): um quadradinho quando não há contribuição, senão
 * um squircle, maior e mais forte conforme o nível. O fundo da placa é opaco, então manchas, cursor e toques não entram nela. Sem espaço para o ano inteiro, mostra as semanas
 * mais recentes que cabem e avisa quantas. Refeita ao trocar o idioma.
 */
export function render() {
  const { activity } = state;
  if (!activity) return;

  const block = document.querySelector(".hero-activity");
  block.querySelector(".hero-activity-total").textContent = countLabel("activity.total", activity.total, locale());
  block.hidden = false;
  state.weeks = 0;
  fit();
}

function show(activity) {
  if (!activity) {
    console.info("data/github-activity.json ausente: a atividade do GitHub só aparece depois de rodar scripts/fetch-github-activity.mjs");
    return;
  }
  state.activity = activity;
  render();
}

function fit() {
  const { activity } = state;
  if (!activity) return;

  const block = document.querySelector(".hero-activity");
  const board = block.querySelector(".hero-activity-board");
  const snap = snapOffset(board);
  const columns = Math.floor((block.clientWidth - snap.x) / CELL);
  const weeks = Math.max(1, Math.min(activity.weeks.length, columns - 2 * FRAME));
  const width = (weeks + 2 * FRAME) * CELL;

  board.style.setProperty("--snap-x", `${centeredOnGrid(block.clientWidth - width, snap.x)}px`);
  board.style.setProperty("--snap-y", `${snap.y}px`);
  board.style.width = `${width}px`;
  board.style.height = `${(ROWS + 2 * FRAME) * CELL}px`;
  hideTip(board);
  if (weeks === state.weeks) return;

  state.weeks = weeks;
  const shown = activity.weeks.slice(-weeks);
  board.replaceChildren(matrix(shown, activity, locale()), h("p", { class: "activity-tip", hidden: true, "aria-hidden": "true" }));
  const notes = [
    legend(),
    ...(shown.length < activity.weeks.length ? [h("p", {}, label("activity.window", { weeks: shown.length }))] : []),
    h("p", {}, label("activity.updated", { date: formatDate(new Date(activity.generatedAt), locale()) })),
    externalLink(`https://github.com/${activity.login}`, `github.com/${activity.login}`, "link"),
  ];
  block.querySelector(".hero-activity-foot").replaceChildren(...notes);
}

function snapOffset(board) {
  const origin = state.dotField.gridOrigin(board);
  if (!origin) return { x: 0, y: 0 };

  const placed = layoutOffset(board, origin.layer);
  const naturalLeft = placed.x - (parseFloat(board.style.getPropertyValue("--snap-x")) || 0);
  const naturalTop = placed.y - (parseFloat(board.style.getPropertyValue("--snap-y")) || 0);
  return { x: towardGrid(origin.x - CELL / 2 - naturalLeft), y: towardGrid(origin.y - CELL / 2 - naturalTop) };
}

/**
 * Posição de `element` em relação a `ancestor` no layout, com precisão de subpixel e desfazendo os transforms do
 * caminho (as janelas encolhem o conteúdo das seções). Só aceita escala e translação; outro transform levanta erro.
 */
function layoutOffset(element, ancestor) {
  const box = element.getBoundingClientRect();
  return layoutPoint({ x: box.left, y: box.top }, element, ancestor);
}

function layoutPoint(point, node, ancestor) {
  if (node === ancestor) {
    const frame = ancestor.getBoundingClientRect();
    const scale = screenScale(ancestor);
    return { x: (point.x - frame.left) / scale.x, y: (point.y - frame.top) / scale.y };
  }

  const style = getComputedStyle(node);
  if (style.transform === "none") return layoutPoint(point, node.parentElement, ancestor);

  const { a, d, e, f } = scaleMatrix(style);
  const [originX, originY] = style.transformOrigin.split(" ").map(parseFloat);
  const frame = node.getBoundingClientRect();
  const scale = screenScale(node);
  const corner = layoutPoint({ x: frame.left, y: frame.top }, node.parentElement, ancestor);
  return {
    x: corner.x - (originX - a * originX + e) + (point.x - frame.left) / scale.x,
    y: corner.y - (originY - d * originY + f) + (point.y - frame.top) / scale.y,
  };
}

function screenScale(node) {
  if (!node) return { x: 1, y: 1 };
  const style = getComputedStyle(node);
  const outer = screenScale(node.parentElement);
  if (style.transform === "none") return outer;
  const { a, d } = scaleMatrix(style);
  return { x: outer.x * a, y: outer.y * d };
}

function scaleMatrix(style) {
  const matrix = new DOMMatrixReadOnly(style.transform);
  if (!matrix.is2D || matrix.b !== 0 || matrix.c !== 0) throw new Error(`Transform não suportado ao encaixar a placa: ${style.transform}`);
  return matrix;
}

function centeredOnGrid(free, snap) {
  const steps = Math.round((free / 2 - snap) / CELL);
  return snap + CELL * Math.max(0, Math.min(steps, Math.floor((free - snap) / CELL)));
}

function towardGrid(distance) {
  return ((distance % CELL) + CELL) % CELL;
}

function matrix(weeks, activity, locale) {
  const summary = countLabel("activity.total", activity.total, locale);
  const cropped = weeks.length < activity.weeks.length ? ` (${label("activity.window", { weeks: weeks.length })})` : "";

  return svg(
    "svg",
    {
      class: "activity-matrix",
      width: weeks.length * CELL,
      height: ROWS * CELL,
      viewBox: `0 0 ${weeks.length * CELL} ${ROWS * CELL}`,
      style: `left: ${FRAME * CELL}px; top: ${FRAME * CELL}px`,
      role: "img",
      "aria-label": summary + cropped,
    },
    weeks.flatMap((week, column) =>
      week.map((day) =>
        svg("path", {
          ...mark(column, day.weekday, day.level),
          "data-label": countLabel("activity.day", day.count, locale, { date: formatDay(day.date, locale) }),
        })
      )
    )
  );
}

function pointAt(board, target) {
  const cell = target.closest(".activity-matrix .activity-day");
  if (!cell) {
    hideTip(board);
    return;
  }

  const tip = board.querySelector(".activity-tip");
  tip.textContent = cell.dataset.label;
  tip.hidden = false;
  const area = board.getBoundingClientRect();
  const spot = cell.getBoundingClientRect();
  const centered = spot.left + spot.width / 2 - area.left - tip.offsetWidth / 2;
  tip.style.left = `${Math.max(0, Math.min(centered, area.width - tip.offsetWidth))}px`;
  tip.style.top = `${spot.top - area.top - tip.offsetHeight - TIP_GAP}px`;
}

function hideTip(board) {
  const tip = board.querySelector(".activity-tip");
  if (tip) tip.hidden = true;
}

function legend() {
  return h(
    "p",
    { class: "hero-activity-legend" },
    label("activity.less"),
    svg(
      "svg",
      { viewBox: `0 0 ${SIDE.length * CELL} ${CELL}`, width: SIDE.length * CELL, height: CELL, "aria-hidden": "true" },
      SIDE.map((_, level) => svg("path", mark(level, 0, level)))
    ),
    label("activity.more")
  );
}

function mark(column, row, level) {
  const side = SIDE[level];
  const inset = (CELL - side) / 2;
  const outline = level === 0 ? square : squircle;
  return {
    class: "activity-day",
    d: outline(column * CELL + inset, row * CELL + inset, side),
    "stroke-width": CELL - side,
    "data-level": level,
  };
}

function square(x, y, side) {
  return `M${x} ${y}h${side}v${side}h${-side}Z`;
}

function squircle(x, y, side) {
  const half = side / 2;
  const corner = side * SQUIRCLE_CORNER;
  const [left, centerX, right] = [x, x + half, x + side];
  const [top, centerY, bottom] = [y, y + half, y + side];

  return [
    `M${left} ${centerY}`,
    `C${left} ${top + corner} ${left + corner} ${top} ${centerX} ${top}`,
    `S${right} ${top + corner} ${right} ${centerY}`,
    `S${right - corner} ${bottom} ${centerX} ${bottom}`,
    `S${left} ${bottom - corner} ${left} ${centerY}Z`,
  ].join("");
}

function locale() {
  return document.documentElement.lang;
}

function countLabel(key, count, locale, values = {}) {
  return label(`${key}.${pluralForm(count, locale)}`, { count: count.toLocaleString(locale), ...values });
}

function pluralForm(count, locale) {
  if (count === 0) return "none";
  return pluralRules(locale).select(count) === "one" ? "one" : "other";
}

function formatDay(isoDay, locale) {
  return formatDate(new Date(`${isoDay}T00:00:00Z`), locale);
}

function formatDate(date, locale) {
  return dateFormat(locale, DAY_FORMAT).format(date);
}
