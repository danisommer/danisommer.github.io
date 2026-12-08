import { h } from "../core/dom.js";
import { formatNumericPeriod, label, t } from "../core/i18n.js";

const GROUPS = [
  { title: "experience.groups.education", types: ["junior-enterprise", "education"] },
  { title: "experience.groups.other", types: ["volunteering", "courses"] },
];
const LOG_KEYS = { ArrowDown: 1, ArrowUp: -1 };

export function render({ experience }) {
  const { items } = experience;
  const jobs = leadFirst(items.filter((item) => item.type === "work")).map((item, index) => renderJob(item, index === 0));
  const groups = GROUPS.map(({ title, types }) => renderGroup(label(title), ofTypes(items, types)));

  document
    .querySelector("#experience .experience-list")
    .replaceChildren(h("div", { class: "jobs" }, jobs), ...groups.filter(Boolean));
}

function leadFirst(jobs) {
  const lead = jobs.find((job) => job.featured);
  if (!lead) return jobs;
  return [lead, ...jobs.filter((job) => job !== lead)];
}

function ofTypes(items, types) {
  return types.flatMap((type) => items.filter((item) => item.type === type));
}

function renderJob(item, isLead) {
  return h(
    "article",
    { class: isLead ? "grid job job--lead" : "grid job" },
    h(
      "div",
      { class: "job-meta" },
      h("p", { class: "job-dates" }, formatNumericPeriod(item.start, item.end)),
      item.organization && h("p", { class: "job-org" }, t(item.organization)),
      item.note && h("p", { class: "job-note" }, t(item.note))
    ),
    h(
      "div",
      { class: "job-body" },
      h("h3", { class: "job-role" }, t(item.title)),
      renderLog(item),
      item.stack && h("p", { class: "job-stack" }, item.stack.map((name) => h("span", {}, name)))
    )
  );
}

/**
 * Tópicos como um `git log`: a lista mostra "type(scope)" e o assunto de cada um; o painel ao lado mostra o
 * texto completo do selecionado (o primeiro, de início). Mouse, clique e setas ↑ ↓ trocam a seleção. No celular,
 * o texto do selecionado abre abaixo dele; leitores de tela leem os textos na própria lista.
 */
function renderLog(item) {
  const entries = item.highlights ?? [];
  if (entries.length === 0) return null;

  const show = h("div", { class: "log-show", "aria-hidden": "true" });
  const rows = entries.map((entry, index) => logRow(entry, index));
  const buttons = rows.map((row) => row.querySelector(".log-entry"));

  const select = (index) => {
    buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(i === index)));
    renderShow(show, entries[index], index, entries.length);
    replayAnimation(show);
  };

  buttons.forEach((button, index) => {
    button.addEventListener("click", () => select(index));
    button.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "mouse") select(index);
    });
    button.addEventListener("keydown", (event) => {
      const step = LOG_KEYS[event.key];
      if (step === undefined) return;
      event.preventDefault();
      const next = (index + step + buttons.length) % buttons.length;
      select(next);
      buttons[next].focus();
    });
  });
  buttons[0].setAttribute("aria-pressed", "true");
  renderShow(show, entries[0], 0, entries.length);

  return h(
    "div",
    { class: "log" },
    h(
      "div",
      { class: "log-index" },
      h(
        "p",
        { class: "label log-caption" },
        h("span", {}, label("experience.log.caption")),
        h("span", {}, logCount(entries.length))
      ),
      h("ul", { class: "log-list", "aria-label": label("experience.log.list", { org: t(item.organization) }) }, rows)
    ),
    show
  );
}

function logRow(entry, index) {
  return h(
    "li",
    {},
    h(
      "button",
      { type: "button", class: "log-entry", "aria-pressed": "false" },
      h("span", { class: "log-n", "aria-hidden": "true" }, pad(index + 1)),
      h("span", { class: "log-type" }, entry.type, h("span", {}, `(${t(entry.scope)})`)),
      h("span", { class: "log-subject" }, t(entry.subject))
    ),
    h("p", { class: "log-inline" }, t(entry.text))
  );
}

function renderShow(show, entry, index, total) {
  show.replaceChildren(
    h("p", { class: "log-show-cmd" }, "$ git show ", h("b", {}, `${entry.type}(${t(entry.scope)})`)),
    h("p", { class: "log-show-subject" }, t(entry.subject)),
    h("p", { class: "log-show-body" }, t(entry.text)),
    h(
      "p",
      { class: "log-show-foot" },
      h("span", {}, `${pad(index + 1)} / ${pad(total)}`),
      total > 1 && h("span", { class: "log-show-hint" }, label("experience.log.hint"))
    )
  );
}

function replayAnimation(element) {
  element.classList.remove("is-swapping");
  void element.offsetWidth;
  element.classList.add("is-swapping");
}

function logCount(count) {
  return label(count === 1 ? "experience.log.count.one" : "experience.log.count.other", { count });
}

function pad(number) {
  return String(number).padStart(2, "0");
}

function renderGroup(title, items) {
  if (items.length === 0) return null;

  return h(
    "div",
    { class: "experience-group" },
    h("h3", { class: "label experience-group-title" }, title),
    items.map(renderRow)
  );
}

function renderRow(item) {
  const highlights = item.highlights ?? [];

  return h(
    "div",
    { class: "grid experience-row" },
    h("p", { class: "experience-row-dates" }, formatNumericPeriod(item.start, item.end)),
    h(
      "div",
      { class: "experience-row-body" },
      h("h4", { class: "experience-row-title" }, t(item.title), item.organization && h("span", {}, ` · ${t(item.organization)}`)),
      highlights.length > 0 &&
        h(
          "ul",
          { class: highlights.length > 3 ? "experience-row-text is-list" : "experience-row-text" },
          highlights.map((highlight) => h("li", {}, t(highlight)))
        )
    )
  );
}
