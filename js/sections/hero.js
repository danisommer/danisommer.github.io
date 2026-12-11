import { appearance, shownColor } from "../core/appearance.js";
import { h } from "../core/dom.js";
import { formatNumericPeriod, label, t } from "../core/i18n.js";
import { contactLink, cvLink, featuredContacts } from "../core/links.js";

const ONGOING_TYPES = ["work", "junior-enterprise"];

let wantedPortrait;
let wipe = null;

/**
 * Mantém o retrato na variante da aparência, observando os atributos da raiz em vez de `onAppearanceChange`: assim a
 * troca acontece quando o tema é aplicado de fato, dentro da transição em círculo, e a foto nova se espalha com ele.
 * Uma troca só de cor desce como uma cortina (`wipeTo`).
 */
export function setup({ content: { profile } }) {
  if (!profile.portrait) return;
  const root = document.documentElement;
  new MutationObserver((records) => {
    const image = document.querySelector("#home .hero-portrait img");
    if (!image) return;
    const src = portraitFor(profile.portrait, appearance());
    const themeChanged = records.some((record) => record.attributeName === "data-theme" && record.oldValue !== root.dataset.theme);
    if (themeChanged) showPortrait(image, src);
    else swapPortrait(image, src);
  }).observe(root, { attributes: true, attributeOldValue: true, attributeFilter: ["data-theme", "data-color", "data-matrix"] });
}

export function render({ profile, experience }) {
  const hero = document.getElementById("home");

  hero.querySelector(".hero-kicker").textContent = t(profile.headline);
  hero.querySelector(".hero-name").textContent = profile.name;
  hero.querySelector(".hero-lede").textContent = t(profile.intro);
  renderPortrait(hero.querySelector(".hero-portrait"), profile.portrait);
  renderFocus(hero.querySelector(".hero-focus"), profile.focus);
  hero.querySelector(".hero-actions").replaceChildren(
    cvLink(profile, "btn"),
    ...featuredContacts(profile).map((contact) => contactLink(contact, "link"))
  );
  hero.querySelector(".hero-facts").replaceChildren(...facts(profile, experience.items));
}

function renderPortrait(container, portrait) {
  container.hidden = !portrait;
  if (!portrait) return;

  const image = container.querySelector("img") ?? createPortrait(container, portrait);
  wantedPortrait = portraitFor(portrait, appearance());
  if (image.getAttribute("src") !== wantedPortrait) image.src = wantedPortrait;
  image.alt = t(portrait.alt);
}

function createPortrait(container, portrait) {
  const image = container.appendChild(h("img", { decoding: "async", fetchpriority: "high" }));
  image.addEventListener("load", () => preloadThemeDefaults(portrait), { once: true });
  return image;
}

function preloadThemeDefaults({ src, lightSrc }) {
  for (const url of [src, lightSrc].filter(Boolean)) new Image().src = url;
}

function portraitFor(portrait, state) {
  return portrait.variants?.[shownColor(state)] ?? themeDefault(portrait, state.theme);
}

function themeDefault({ src, lightSrc }, theme) {
  return theme === "light" && lightSrc ? lightSrc : src;
}

function showPortrait(image, src) {
  wantedPortrait = src;
  settleWipe(image);
  if (image.getAttribute("src") !== src) image.src = src;
}

function swapPortrait(image, src) {
  wantedPortrait = src;
  const next = new Image();
  next.src = src;
  const start = () => {
    if (wantedPortrait === src) wipeTo(image, src);
  };
  next.decode().then(start, start);
}

function wipeTo(image, src) {
  settleWipe(image);
  if (image.getAttribute("src") === src) return;

  const overlay = h("div", { class: "hero-portrait-wipe", "aria-hidden": "true" }, h("img", { src, alt: "" }));
  image.after(overlay);
  wipe = { overlay, src };

  const [transition] = overlay.getAnimations();
  if (!transition) {
    settleWipe(image);
    return;
  }
  const done = () => {
    if (wipe?.overlay === overlay) settleWipe(image);
  };
  transition.finished.then(done, done);
}

function settleWipe(image) {
  if (!wipe) return;
  const { overlay, src } = wipe;
  wipe = null;
  image.src = src;
  const drop = () => overlay.remove();
  image.decode().then(drop, drop);
}

function renderFocus(container, focus = []) {
  container.hidden = focus.length === 0;
  container.querySelector("ul").replaceChildren(...focus.map((item) => h("li", {}, t(item))));
}

function facts(profile, items) {
  const current = items.find((item) => ONGOING_TYPES.includes(item.type) && !item.end);
  const previous = items.find((item) => item.type === "work" && item.end);
  const education = items.find((item) => item.type === "education");

  return [
    current && fact(label("hero.now"), t(current.organization), t(current.title)),
    previous &&
      fact(
        label("hero.before"),
        t(previous.organization),
        t(previous.title),
        formatNumericPeriod(previous.start, previous.end)
      ),
    education && fact(label("hero.education"), t(education.title), formatNumericPeriod(education.start, education.end)),
    profile.location && fact(label("hero.base"), t(profile.location)),
  ].filter(Boolean);
}

function fact(term, value, ...details) {
  return h(
    "div",
    { class: "fact" },
    h("dt", { class: "label" }, term),
    h("dd", { class: "fact-value" }, value),
    details.map((detail) => h("dd", { class: "fact-detail" }, detail))
  );
}
