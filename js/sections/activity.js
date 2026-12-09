import { h, svg } from "../core/dom.js";
import { loadGithubActivity } from "../core/github-activity.js";
import { label } from "../core/i18n.js";
import { externalLink } from "../core/links.js";

const CELL = 12;
const RADIUS = [1.4, 2.3, 3, 3.8, 4.6];
const DAY_FORMAT = { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" };

const state = { activity: null };

/** Carrega a atividade uma vez; sem o arquivo gerado pelo deploy, o bloco continua oculto. */
export function setup() {
  loadGithubActivity().then(show, (error) => console.error(error));
}

/**
 * Matriz de pontos com as contribuições no GitHub dos últimos 12 meses, dentro de "Sobre": uma coluna por semana,
 * uma linha por dia da semana, tamanho e intensidade pelo nível do dia. Refeita ao trocar o idioma.
 */
export function render() {
  const { activity } = state;
  if (!activity) return;

  const locale = document.documentElement.lang;
  const block = document.querySelector(".about-activity");
  block.querySelector(".about-activity-body").replaceChildren(
    h("p", { class: "about-activity-total" }, countLabel("activity.total", activity.total, locale)),
    matrix(activity, locale),
    h(
      "div",
      { class: "about-activity-foot" },
      legend(),
      h("p", {}, label("activity.updated", { date: formatDate(new Date(activity.generatedAt), locale) })),
      externalLink(`https://github.com/${activity.login}`, `github.com/${activity.login}`, "link")
    )
  );
  block.hidden = false;
}

function show(activity) {
  if (!activity) {
    console.info("data/github-activity.json ausente: a atividade do GitHub só aparece depois de rodar scripts/fetch-github-activity.mjs");
    return;
  }
  state.activity = activity;
  render();
}

function matrix(activity, locale) {
  return svg(
    "svg",
    {
      class: "activity-matrix",
      viewBox: `0 0 ${activity.weeks.length * CELL} ${7 * CELL}`,
      role: "img",
      "aria-label": countLabel("activity.total", activity.total, locale),
    },
    activity.weeks.flatMap((week, column) =>
      week.map((day) =>
        svg(
          "circle",
          { ...dot(column, day.weekday, day.level), "data-level": day.level },
          svg("title", {}, countLabel("activity.day", day.count, locale, { date: formatDay(day.date, locale) }))
        )
      )
    )
  );
}

function legend() {
  return h(
    "p",
    { class: "about-activity-legend" },
    label("activity.less"),
    svg(
      "svg",
      { viewBox: `0 0 ${RADIUS.length * CELL} ${CELL}`, width: RADIUS.length * CELL, height: CELL, "aria-hidden": "true" },
      RADIUS.map((_, level) => svg("circle", { ...dot(level, 0, level), "data-level": level }))
    ),
    label("activity.more")
  );
}

function dot(column, row, level) {
  const radius = RADIUS[level];
  return { cx: column * CELL + CELL / 2, cy: row * CELL + CELL / 2, r: radius, "stroke-width": CELL - 2 * radius };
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
