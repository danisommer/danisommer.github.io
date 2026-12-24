import { h } from "../core/dom.js";
import { label, t } from "../core/i18n.js";
import { arrow } from "../core/links.js";
import { record } from "../core/visit.js";
import { highlightProjects, playFilteredEntrance } from "./projects.js";

const QUERY_NAMES = 3;
const INTERACTIVE = "a, button, input, textarea, select, label, summary, video, [tabindex], dialog";

const state = { links: new Map(), hovered: null, pinned: null, logged: null };

/**
 * Liga cada competência aos projetos cujas tags batem com o nome dela (nomes com "/" valem por partes, ex.:
 * "gRPC / Protocol Buffers"; nomes traduzidos usam o "en"). Passar o mouse, focar pelo teclado ou tocar numa
 * competência ligada destaca esses projetos; o clique/toque fixa o destaque até um novo clique nela ou um clique
 * em qualquer área sem controle (fora de links, botões, campos e diálogos).
 */
export function setup({ content }) {
  const list = document.querySelector("#skills .skills-list");
  state.links = skillLinks(content.skills.categories, content.projects.items);

  list.addEventListener("pointerover", (event) => {
    if (event.pointerType === "mouse") setHovered(skillOf(event.target));
  });
  list.addEventListener("pointerout", (event) => {
    if (event.pointerType === "mouse") setHovered(skillOf(event.relatedTarget));
  });
  list.addEventListener("focusin", (event) => {
    if (event.target.matches(":focus-visible")) setHovered(skillOf(event.target));
  });
  list.addEventListener("focusout", (event) => setHovered(skillOf(event.relatedTarget)));
  list.addEventListener("click", (event) => {
    const key = skillOf(event.target);
    if (key) setPinned(state.pinned === key ? null : key);
  });
  document.addEventListener("click", (event) => {
    if (state.pinned && !isInteractive(event.target) && !event.target.closest("#projects") && !window.getSelection()?.toString()) {
      clearSkillFilter();
    }
  });
}

export function render({ skills }) {
  const { categories, levels } = skills;

  document
    .querySelector("#skills .skills-list")
    .replaceChildren(...categories.map((category) => renderCategory(category, levels)));
  update();
}

/** Tags de projeto que têm uma competência correspondente (ex.: "Go"), para o autocompletar da linha de comando. */
export function skillTags() {
  const tags = [...state.links.values()].flatMap(({ projects, terms }) =>
    projects.flatMap((project) => project.tags.filter((tag) => terms.includes(tag.toLowerCase())))
  );
  return [...new Set(tags)].sort((a, b) => a.localeCompare(b));
}

/** Fixa o destaque da competência que contém a tag; false se nenhuma contém. */
export function selectSkillByTag(tag) {
  const key = [...state.links.keys()].find((candidate) => state.links.get(candidate).terms.includes(tag.toLowerCase()));
  if (!key) return false;
  setPinned(key);
  return true;
}

export function clearSkillFilter() {
  setPinned(null);
}

function skillLinks(categories, projects) {
  const links = new Map();

  for (const skill of categories.flatMap((category) => category.items)) {
    const logName = typeof skill.name === "string" ? skill.name : skill.name.en ?? skill.name.pt;
    const terms = logName.split("/").map((term) => term.trim().toLowerCase());
    const matched = projects.filter((project) => project.tags.some((tag) => terms.includes(tag.toLowerCase())));
    if (matched.length > 0) links.set(logName.toLowerCase(), { skill, logName, terms, projects: matched });
  }
  return links;
}

function isInteractive(node) {
  return node instanceof Element && Boolean(node.closest(INTERACTIVE));
}

function skillOf(node) {
  return node instanceof Element ? node.closest(".skill-link")?.dataset.skill ?? null : null;
}

function setHovered(key) {
  if (state.hovered === key) return;
  state.hovered = key;
  update();
}

function setPinned(key) {
  state.pinned = key;
  update();
}

function update() {
  const key = state.hovered ?? state.pinned;
  const link = key ? state.links.get(key) : null;

  for (const button of document.querySelectorAll(".skill-link")) {
    button.setAttribute("aria-pressed", String(button.dataset.skill === state.pinned));
  }
  const pinned = state.links.get(state.pinned);
  highlightProjects(
    { highlight: link ? idsOf(link) : null, filter: pinned ? { ids: idsOf(pinned), name: t(pinned.skill.name) } : null },
    clearSkillFilter
  );
  renderQuery(link);

  if (key !== state.logged && link) {
    const count = link.projects.length;
    record("skills.filter", { skill: link.logName }, { kind: "query", result: `${count} project${count === 1 ? "" : "s"}` });
  }
  state.logged = key;
}

function idsOf(link) {
  return link.projects.map((project) => project.id);
}

function renderQuery(link) {
  const query = document.querySelector("#skills .skills-query");
  if (!link) {
    query.replaceChildren(label("skills.hint"));
    return;
  }

  const count = link.projects.length;
  const names = link.projects.slice(0, QUERY_NAMES).map((project) => t(project.title));
  const more = count > QUERY_NAMES ? ` +${count - QUERY_NAMES}` : "";
  query.replaceChildren(
    h("span", { class: "skills-query-result" }, label(`skills.match.${count === 1 ? "one" : "other"}`, { count, skill: t(link.skill.name) })),
    " ",
    names.join(" · ") + more,
    " ",
    seeProjectsLink()
  );
}

function seeProjectsLink() {
  const link = h("a", { class: "link", href: "#projects" }, label("skills.seeProjects"), arrow("↑"));
  link.addEventListener("click", playFilteredEntrance);
  return link;
}

function renderCategory(category, levels) {
  return h(
    "div",
    { class: "grid skills-row" },
    h("dt", { class: "label skills-category" }, t(category.title)),
    h("dd", { class: "skills-items" }, h("ul", {}, category.items.map((skill) => renderSkill(skill, levels))))
  );
}

function renderSkill(skill, levels) {
  const key = [...state.links.keys()].find((candidate) => state.links.get(candidate).skill === skill);
  const name = t(skill.name);

  return h(
    "li",
    {},
    key ? h("button", { type: "button", class: "skill-link", "data-skill": key, "aria-pressed": "false" }, name) : name,
    skill.level && h("span", { class: "skill-level" }, levelLabel(skill.level, levels))
  );
}

function levelLabel(level, levels) {
  if (Object.hasOwn(levels, level)) return t(levels[level]);
  console.warn(`Nível "${level}" não existe em "levels" (data/skills.json).`);
  return level;
}
