import { DOT_SPACING } from "../core/dot-field.js";
import { h, svg } from "../core/dom.js";
import { loadGithubActivity } from "../core/github-activity.js";
import { label } from "../core/i18n.js";
import { externalLink } from "../core/links.js";

const CELL = DOT_SPACING;
const ROWS = 7;
const FRAME = 1;
const SIDE = [4, 6, 8, 10, 12];
const DAY_FORMAT = { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" };
const TIP_GAP = 6;

const state = { activity: null, dotField: null, weeks: 0 };

/**
 * Guarda a grade do fundo, carrega a atividade uma vez e reencaixa a placa sempre que o layout do topo muda. Passar
 * o ponteiro (ou tocar) num dia mostra a contagem dele num balão acima do quadrado.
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
 * é um quadrado num ponto da grade (coluna = semana, linha = dia da semana), maior e mais forte conforme o nível. O fundo da
 * placa é opaco, então manchas, cursor e toques não entram nela. Sem espaço para o ano inteiro, mostra as semanas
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

  const box = board.getBoundingClientRect();
  const naturalLeft = box.left - (parseFloat(board.style.getPropertyValue("--snap-x")) || 0);
  const naturalTop = box.top - (parseFloat(board.style.getPropertyValue("--snap-y")) || 0);
  return { x: towardGrid(origin.x - CELL / 2 - naturalLeft), y: towardGrid(origin.y - CELL / 2 - naturalTop) };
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
        svg("rect", {
          ...square(column, day.weekday, day.level),
          "data-level": day.level,
          "data-label": countLabel("activity.day", day.count, locale, { date: formatDay(day.date, locale) }),
        })
      )
    )
  );
}

function pointAt(board, target) {
  const cell = target.closest(".activity-matrix rect");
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
      SIDE.map((_, level) => svg("rect", { ...square(level, 0, level), "data-level": level }))
    ),
    label("activity.more")
  );
}

function square(column, row, level) {
  const side = SIDE[level];
  const inset = (CELL - side) / 2;
  return { x: column * CELL + inset, y: row * CELL + inset, width: side, height: side, "stroke-width": CELL - side };
}

function locale() {
  return document.documentElement.lang;
}

function countLabel(key, count, locale, values = {}) {
  return label(`${key}.${pluralForm(count, locale)}`, { count: count.toLocaleString(locale), ...values });
}

function pluralForm(count, locale) {
  if (count === 0) return "none";
  return new Intl.PluralRules(locale).select(count) === "one" ? "one" : "other";
}

function formatDay(isoDay, locale) {
  return formatDate(new Date(`${isoDay}T00:00:00Z`), locale);
}

function formatDate(date, locale) {
  return new Intl.DateTimeFormat(locale, DAY_FORMAT).format(date);
}
