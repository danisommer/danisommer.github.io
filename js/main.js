import { loadContent } from "./core/content.js";
import { decodeChanged, visibleTexts } from "./core/decode.js";
import { attachDotField, initDotField } from "./core/dot-field.js";
import { h } from "./core/dom.js";
import { getLanguage, setDictionary, setLanguage, translateDocument } from "./core/i18n.js";
import { initNotices, renderNotice } from "./core/notice.js";
import { initTheme } from "./core/theme.js";
import { record } from "./core/visit.js";
import * as about from "./sections/about.js";
import * as activity from "./sections/activity.js";
import * as contact from "./sections/contact.js";
import * as experience from "./sections/experience.js";
import * as footer from "./sections/footer.js";
import * as hero from "./sections/hero.js";
import * as navigation from "./sections/navigation.js";
import * as palette from "./sections/palette.js";
import * as projects from "./sections/projects.js";
import * as reveal from "./sections/reveal.js";
import * as settings from "./sections/settings.js";
import * as skills from "./sections/skills.js";
import * as visitLog from "./sections/visit-log.js";
import * as windows from "./sections/windows.js";

const sections = [navigation, settings, hero, experience, projects, skills, about, activity, contact, footer, visitLog, palette, reveal, windows];

initTheme();
initNotices();
const dotField = initDotField();
start();

async function start() {
  let content;
  try {
    content = await loadContent();
  } catch (error) {
    showLoadError(error);
    return;
  }

  setDictionary(content.ui);
  record("page.load", { lang: getLanguage(), theme: document.documentElement.dataset.theme });

  const changeLanguage = (language) => {
    if (language === getLanguage()) return;
    const previous = visibleTexts();
    setLanguage(language);
    record("lang.change", { value: language });
    renderPage(content);
    decodeChanged(previous);
  };

  sections.forEach((section) => section.setup?.({ content, changeLanguage, dotField }));
  document.querySelectorAll("[data-dots]").forEach(attachDotField);
  renderPage(content);
}

function renderPage(content) {
  translateDocument();
  renderNotice();
  sections.forEach((section) => section.render?.(content));
}

function showLoadError(error) {
  console.error(error);
  document.querySelector(".hero-actions").hidden = true;
  document.querySelector(".hero-grid").prepend(
    h(
      "div",
      { class: "load-error", role: "alert" },
      h("p", {}, "Não foi possível carregar o conteúdo do portfólio. / The portfolio content could not be loaded."),
      h("p", { class: "load-error-detail" }, error.message)
    )
  );
}
