import { h, icon } from "../core/dom.js";
import { label, t } from "../core/i18n.js";
import { arrow, externalLink } from "../core/links.js";
import { play, videoPlayer } from "../core/video-player.js";
import { record } from "../core/visit.js";

const DEFAULT_ICON = "code";
const LINK_TYPES = {
  github: "projects.links.github",
  demo: "projects.links.demo",
  video: "projects.links.video",
  download: "projects.links.download",
};
const PREVIEW_VISIBLE_RATIO = 0.5;
const MORPH_NAME = "project-media";
const COLLAPSE = { duration: 420, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" };
const COLLAPSED = Object.freeze({
  height: "0px",
  paddingTop: "0px",
  paddingBottom: "0px",
  marginBottom: "0px",
  borderTopWidth: "0px",
  borderBottomWidth: "0px",
  opacity: 0,
});
const ENTRANCE = { duration: 480, delay: 180, gap: 70 };
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");

const state = {
  openProject: null,
  returnFocus: null,
  media: null,
  closing: false,
  preview: null,
  dialog: null,
  find: () => undefined,
  highlight: null,
  filter: null,
  onClearFilter: null,
  followedHeight: null,
};

const moving = new Map();

const previewObserver = new IntersectionObserver(onPreviewIntersection, { threshold: [0, PREVIEW_VISIBLE_RATIO] });

export function setup({ content }) {
  const section = document.getElementById("projects");
  const dialog = document.getElementById("project-modal");
  state.dialog = dialog;
  state.find = (id) => content.projects.items.find((project) => project.id === id);

  section.addEventListener("click", (event) => {
    if (event.target.closest(".project-feature-play")) {
      startPreviewOnRequest();
      return;
    }
    if (event.target.closest(".project-filter-clear")) {
      state.onClearFilter?.();
      return;
    }
    const button = event.target.closest("[data-project]");
    if (button) openModal(dialog, state.find(button.dataset.project), button);
  });
  setupThumbPreviews(section);

  dialog.querySelector(".close-modal").addEventListener("click", () => closeModal(dialog));
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) closeModal(dialog);
    else if (event.target.closest("[data-play-video]")) playModalVideo(dialog);
  });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeModal(dialog);
  });
  dialog.addEventListener("close", () => {
    dialog.querySelector(".project-details-video video")?.pause();
    state.openProject = null;
    document.body.classList.remove("is-locked");
    state.returnFocus?.focus();
    syncPreview();
  });

  document.addEventListener("visibilitychange", syncPreview);
  reducedMotion.addEventListener("change", syncPreview);
}

export function render({ projects }) {
  const section = document.getElementById("projects");
  const [featured, ...others] = projects.items;

  section.querySelector(".projects-feature").replaceChildren(renderFilterBar(), ...(featured ? [renderFeature(featured)] : []));
  watchPreview(section.querySelector(".project-feature-preview"));
  section
    .querySelector(".projects-index")
    .replaceChildren(...(others.length > 0 ? [renderIndexHead(), ...others.map((project, index) => renderRow(project, index + 2))] : []));

  applyHighlight(section);
  applyFilter(section, false);

  if (state.openProject) {
    renderModal(document.getElementById("project-modal"), state.openProject);
  }
}

/**
 * `highlight` (ids) destaca esses projetos e esmaece os demais. `filter` ({ ids, name }) deixa na lista só os de
 * `filter.ids`, com a barra "{name}" e um botão que chama `onClear`. `null` em cada um volta ao normal.
 */
export function highlightProjects({ highlight, filter }, onClear) {
  const section = document.getElementById("projects");
  const changed = String(state.filter?.ids) !== String(filter?.ids);

  state.highlight = highlight;
  state.filter = filter;
  state.onClearFilter = onClear;
  applyHighlight(section);
  if (changed) keepViewInPlace(section, () => applyFilter(section, !reducedMotion.matches));
  else updateFilterText(section);
}

/** Faz os projetos da lista entrarem em cascata, para quem chega a ela já filtrada. */
export function playFilteredEntrance() {
  if (reducedMotion.matches) return;
  const items = document.querySelectorAll("#projects [data-id]:not([hidden])");
  items.forEach((item, index) => {
    item.animate(
      [{ opacity: 0, translate: "0 24px" }, {}],
      { duration: ENTRANCE.duration, delay: ENTRANCE.delay + index * ENTRANCE.gap, easing: COLLAPSE.easing, fill: "backwards" }
    );
  });
}

/** Abre os detalhes do projeto pelo id, devolvendo o foco a `returnFocus` ao fechar (padrão: o botão do projeto); false se o id não existe. */
export function openProjectById(id, returnFocus) {
  const project = state.find(id);
  if (!project) return false;
  openModal(state.dialog, project, document.querySelector(`#projects button[data-project="${CSS.escape(id)}"]:not([data-play-video])`), returnFocus);
  return true;
}

function applyHighlight(section) {
  const { highlight } = state;

  section.classList.toggle("is-filtered", Boolean(highlight));
  for (const item of section.querySelectorAll("[data-id]")) {
    item.classList.toggle("is-match", Boolean(highlight?.includes(item.dataset.id)));
  }
}

function applyFilter(section, animate) {
  const { filter } = state;
  const isShown = (item) => !filter || filter.ids.includes(item.dataset.id);
  const bar = section.querySelector(".project-filter-bar");
  const feature = section.querySelector(".project-feature");

  updateFilterText(section);
  if (bar) setShown(bar, Boolean(filter), animate);
  for (const item of section.querySelectorAll("[data-id]")) setShown(item, isShown(item), animate);
  section.classList.toggle("is-feature-hidden", Boolean(feature) && !isShown(feature));
}

function updateFilterText(section) {
  const text = section.querySelector(".project-filter > span");
  if (text && state.filter) text.textContent = label("projects.filter", { skill: state.filter.name });
}

/** Mostra ou recolhe `element`; uma animação em curso é retomada de onde está. */
function setShown(element, shown, animate) {
  if ((element.dataset.shown !== "false") === shown) {
    if (!moving.has(element)) element.hidden = !shown;
    return;
  }
  element.dataset.shown = String(shown);

  const from = animate && (element.hidden ? COLLAPSED : boxOf(element));
  moving.get(element)?.cancel();
  moving.delete(element);
  element.hidden = !shown && !animate;
  if (!animate) return;

  const to = shown ? boxOf(element) : COLLAPSED;
  const animation = element.animate(
    [{ ...from, overflow: "clip" }, { ...to, overflow: "clip" }],
    { ...COLLAPSE, fill: "forwards" }
  );
  moving.set(element, animation);
  animation.onfinish = () => {
    element.hidden = !shown;
    animation.cancel();
    moving.delete(element);
  };
}

/** Caixa atual de `element`, sem o efeito das transformações de quando a seção recua. */
function boxOf(element) {
  const style = getComputedStyle(element);
  const keys = Object.keys(COLLAPSED).filter((key) => key !== "height");
  return { height: `${element.offsetHeight}px`, ...Object.fromEntries(keys.map((key) => [key, style[key]])) };
}

/**
 * Faz `change` sem tirar do lugar quem está abaixo da lista (ex.: nas competências): a cada quadro, a rolagem
 * acompanha o quanto a seção de projetos encolheu ou cresceu.
 */
function keepViewInPlace(section, change) {
  const following = state.followedHeight !== null;
  const isBelow = section.nextElementSibling.getBoundingClientRect().top < window.innerHeight / 2;
  if (!following && !isBelow) {
    change();
    return;
  }

  if (!following) {
    state.followedHeight = section.offsetHeight;
    document.documentElement.style.overflowAnchor = "none";
  }
  change();
  followHeight(section);
  if (!following) requestAnimationFrame(() => followFrame(section));
}

function followFrame(section) {
  followHeight(section);
  if (moving.size > 0) {
    requestAnimationFrame(() => followFrame(section));
    return;
  }
  state.followedHeight = null;
  document.documentElement.style.overflowAnchor = "";
}

function followHeight(section) {
  const height = section.offsetHeight;
  window.scrollBy({ top: height - state.followedHeight, behavior: "instant" });
  state.followedHeight = height;
}

function renderFilterBar() {
  return h(
    "div",
    { class: "grid project-filter-bar", hidden: true, "data-shown": "false" },
    h(
      "p",
      { class: "label project-filter" },
      h("span", { role: "status" }),
      h("button", { type: "button", class: "project-filter-clear" }, label("projects.clearFilter"))
    )
  );
}

function renderFeature(project) {
  const title = t(project.title);

  return h(
    "article",
    { class: "grid project-feature", "data-id": project.id },
    renderFeatureMedia(project, title),
    h(
      "div",
      { class: "project-feature-body" },
      h("p", { class: "project-feature-index" }, `01 — ${label("projects.featured")}`),
      h("h3", { class: "project-feature-title" }, title),
      h("p", { class: "project-feature-summary" }, t(project.summary)),
      h(
        "dl",
        { class: "spec" },
        project.status && specRow(label("projects.statusLabel"), statusText(project.status)),
        specRow(label("projects.stack"), project.tags.join(" · "))
      ),
      h("div", { class: "project-feature-links" }, detailsButton(project, "link"), renderLinks(project, "link"))
    )
  );
}

function renderFeatureMedia(project, title) {
  if (project.media?.preview) return renderFeaturePreview(project);

  const still = stillImage(project);
  if (!still) return null;
  return h(
    "figure",
    { class: "project-feature-figure" },
    h("img", { src: still, alt: title, loading: "lazy", decoding: "async" })
  );
}

function stillImage({ image, media }) {
  return image ?? media?.poster;
}

function renderFeaturePreview({ id, media }) {
  const video = h("video", {
    class: "project-feature-video",
    src: media.preview,
    poster: media.poster,
    muted: true,
    loop: true,
    playsinline: true,
    preload: "none",
    tabindex: "-1",
    "aria-hidden": "true",
    "data-project": id,
    "data-play-video": true,
  });
  video.muted = true;

  return h(
    "figure",
    { class: "project-feature-figure project-feature-preview" },
    video,
    h(
      "button",
      { type: "button", class: "project-feature-play", "aria-label": label("projects.media.play"), hidden: true },
      icon("play")
    )
  );
}

function watchPreview(figure) {
  previewObserver.disconnect();
  state.preview = figure ? createPreview(figure) : null;
  if (figure) previewObserver.observe(figure);
}

function createPreview(figure) {
  const preview = {
    figure,
    video: figure.querySelector("video"),
    button: figure.querySelector(".project-feature-play"),
    visible: false,
    requested: false,
    blocked: false,
    failed: false,
  };
  const update = () => updatePreviewButton(preview);
  preview.video.addEventListener("play", update);
  preview.video.addEventListener("pause", update);
  update();
  return preview;
}

function onPreviewIntersection(entries) {
  const entry = entries.findLast(({ target }) => target === state.preview?.figure);
  if (!entry) return;
  state.preview.visible = entry.intersectionRatio >= PREVIEW_VISIBLE_RATIO;
  syncPreview();
}

function syncPreview() {
  const { preview } = state;
  if (!preview || preview.failed) return;

  if (!canShowPreview(preview)) preview.requested = false;
  if (shouldPlayPreview(preview)) playPreview(preview);
  else preview.video.pause();
  updatePreviewButton(preview);
}

function startPreviewOnRequest() {
  state.preview.requested = true;
  playPreview(state.preview);
}

function shouldPlayPreview(preview) {
  return canShowPreview(preview) && (preview.requested || !needsManualStart(preview));
}

function canShowPreview(preview) {
  return preview.visible && document.visibilityState === "visible" && state.openProject === null;
}

function needsManualStart(preview) {
  return reducedMotion.matches || preview.blocked;
}

function playPreview(preview) {
  preview.video.play().catch((error) => onPreviewPlayError(preview, error));
}

function onPreviewPlayError(preview, error) {
  switch (error.name) {
    case "AbortError":
      return;
    case "NotAllowedError":
      preview.blocked = true;
      updatePreviewButton(preview);
      return;
    default:
      preview.failed = true;
      updatePreviewButton(preview);
      console.error(`Não foi possível tocar a prévia "${preview.video.getAttribute("src")}":`, error);
  }
}

function updatePreviewButton(preview) {
  preview.button.hidden = preview.failed || !needsManualStart(preview) || !preview.video.paused;
}

function specRow(term, description) {
  return h("div", {}, h("dt", { class: "label" }, term), h("dd", {}, description));
}

function renderIndexHead() {
  return h(
    "div",
    { class: "grid project-index-head" },
    h("p", { class: "label", "aria-hidden": "true" }, label("projects.project"))
  );
}

function renderRow(project, number) {
  return h(
    "article",
    { class: "grid project-row", "data-id": project.id },
    renderThumb(project),
    h(
      "div",
      { class: "project-row-main" },
      h(
        "p",
        { class: "project-row-n" },
        h("span", { "aria-hidden": "true" }, String(number).padStart(2, "0")),
        project.status && statusText(project.status)
      ),
      h("h3", {}, detailsButton(project, "project-row-title", t(project.title))),
      h("p", { class: "project-row-summary" }, t(project.summary)),
      h("p", { class: "project-row-stack" }, project.tags.join(" · "))
    ),
    h("div", { class: "project-row-links" }, renderLinks(project, "project-row-link"))
  );
}

function renderThumb(project) {
  const still = stillImage(project);

  return h(
    "div",
    { class: still ? "project-row-thumb" : "project-row-thumb is-icon", "data-preview": project.media?.preview },
    still
      ? h("img", { src: still, alt: "", loading: "lazy", decoding: "async" })
      : icon(project.icon ?? DEFAULT_ICON),
    project.media &&
      h(
        "span",
        { class: "project-row-thumb-play", role: "img", "aria-label": label("projects.media.hasVideo") },
        icon("play")
      )
  );
}

function detailsButton(project, className, text) {
  return h(
    "button",
    { type: "button", class: className, "data-project": project.id, "aria-haspopup": "dialog" },
    text ?? [label("projects.details"), arrow("→")]
  );
}

function statusText(status) {
  return h("span", { class: "status" }, label(`projects.status.${status}`));
}

function renderLinks(project, className, videoButton = openVideoButton) {
  const { links, media } = project;

  Object.keys(links)
    .filter((type) => !Object.hasOwn(LINK_TYPES, type))
    .forEach((type) => console.warn(`Tipo de link "${type}" não suportado (data/projects.json).`));

  return Object.entries(LINK_TYPES).map(([type, labelKey]) => {
    if (type === "video" && media) return videoButton(project, label(labelKey), className);
    if (Object.hasOwn(links, type)) return externalLink(links[type], label(labelKey), className);
    return null;
  });
}

function openVideoButton(project, text, className) {
  return h(
    "button",
    { type: "button", class: className, "data-project": project.id, "data-play-video": true, "aria-haspopup": "dialog" },
    text,
    arrow("→")
  );
}

function playVideoButton(project, text, className) {
  return h("button", { type: "button", class: className, "data-play-video": true }, text, arrow("→"));
}

function openModal(dialog, project, trigger, returnFocus = trigger) {
  state.openProject = project;
  state.returnFocus = returnFocus;
  state.media = visibleMedia(trigger);
  record("project.open", { id: project.id });

  morph(state.media, dialog.querySelector(".modal-content"), () => {
    renderModal(dialog, project);
    document.body.classList.add("is-locked");
    dialog.showModal();
    dialog.querySelector(".modal-scroll").scrollTop = 0;
    syncPreview();
    if (trigger.hasAttribute("data-play-video")) playModalVideo(dialog);
  });
}

function mediaOf(trigger) {
  return (
    trigger.closest(".project-row")?.querySelector(".project-row-thumb") ??
    trigger.closest(".project-feature")?.querySelector(".project-feature-figure") ??
    null
  );
}

/** A imagem do projeto de onde o modal cresce, se ela está na tela e não há nada por cima (ex.: o terminal em tela cheia). */
function visibleMedia(trigger) {
  const media = mediaOf(trigger);
  if (!canMorph(media)) return null;
  const box = media.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = (Math.max(box.top, 0) + Math.min(box.bottom, window.innerHeight)) / 2;
  return media.contains(document.elementFromPoint(x, y)) ? media : null;
}

function canMorph(element) {
  if (!element || !document.startViewTransition || reducedMotion.matches) return false;
  const box = element.getBoundingClientRect();
  return box.bottom > 0 && box.top < window.innerHeight;
}

function morph(from, to, update) {
  if (!canMorph(from)) {
    update();
    return Promise.resolve();
  }

  from.style.viewTransitionName = MORPH_NAME;
  const transition = document.startViewTransition(() => {
    from.style.viewTransitionName = "";
    update();
    to.style.viewTransitionName = MORPH_NAME;
  });
  transition.finished.finally(() => {
    to.style.viewTransitionName = "";
  });
  return transition.updateCallbackDone;
}

function setupThumbPreviews(section) {
  let current = null;

  const stop = () => {
    if (current) stopThumbPreview(current);
    current = null;
  };

  section.addEventListener("pointerleave", stop);
  section.addEventListener("pointerover", (event) => {
    if (event.pointerType !== "mouse" || !finePointer.matches || reducedMotion.matches) return;
    const thumb = event.target.closest(".project-row")?.querySelector(".project-row-thumb[data-preview]") ?? null;
    if (thumb === current) return;
    stop();
    if (!thumb) return;
    current = thumb;
    playThumbPreview(thumb);
  });
}

function playThumbPreview(thumb) {
  const video = thumb.querySelector("video") ?? thumb.appendChild(thumbVideo(thumb.dataset.preview));
  video.play().catch((error) => onThumbPlayError(thumb, video, error));
}

function stopThumbPreview(thumb) {
  const video = thumb.querySelector("video");
  thumb.classList.remove("is-playing");
  if (!video) return;
  video.pause();
  video.currentTime = 0;
}

function thumbVideo(src) {
  const video = h("video", { src, muted: true, loop: true, playsinline: true, preload: "auto", tabindex: "-1", "aria-hidden": "true" });
  video.muted = true;
  video.addEventListener("playing", () => {
    if (!video.paused) video.parentElement.classList.add("is-playing");
  });
  return video;
}

function onThumbPlayError(thumb, video, error) {
  switch (error.name) {
    case "AbortError":
      return;
    default:
      delete thumb.dataset.preview;
      video.remove();
      console.error(`Não foi possível tocar a prévia "${video.getAttribute("src")}":`, error);
  }
}

function playModalVideo(dialog) {
  const player = dialog.querySelector(".project-details-video .player");
  player.scrollIntoView({ block: "nearest" });
  player.querySelector(".player-toggle").focus({ preventScroll: true });
  play(player.querySelector("video"));
}

async function closeModal(dialog) {
  if (!dialog.open || state.closing) return;
  state.closing = true;

  const target = state.media;
  if (canMorph(target)) {
    await morph(dialog.querySelector(".modal-content"), target, () => dialog.close());
  } else {
    if (!reducedMotion.matches) {
      await dialog.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: "ease-in" }).finished;
    }
    dialog.close();
  }
  state.closing = false;
}

function renderModal(dialog, project) {
  const title = t(project.title);

  dialog.querySelector(".project-details").replaceChildren(
    h("h2", { id: "project-modal-title" }, title),
    h(
      "p",
      { class: "project-details-meta" },
      project.status && statusText(project.status),
      h("span", {}, project.tags.join(" · "))
    ),
    ...(project.media ? [renderModalVideo(project, title)] : []),
    ...(project.image
      ? [h("div", { class: "project-details-img" }, h("img", { src: project.image, alt: title, decoding: "async" }))]
      : []),
    h("div", { class: "project-details-desc" }, renderDescription(project)),
    h("div", { class: "project-details-links" }, renderLinks(project, "link", playVideoButton))
  );
}

function renderModalVideo({ media }, title) {
  return h(
    "div",
    { class: "project-details-video" },
    videoPlayer({ src: media.video, poster: media.poster, title: label("projects.media.video", { title }) })
  );
}

function renderDescription({ details, summary }) {
  if (!details) return h("p", {}, t(summary));

  const { intro, features = [], outro } = details;
  return [
    intro && h("p", {}, t(intro)),
    features.length > 0 && h("p", {}, label("projects.featuresIntro")),
    features.length > 0 && h("ul", {}, features.map((feature) => h("li", {}, t(feature)))),
    outro && h("p", {}, t(outro)),
  ];
}
