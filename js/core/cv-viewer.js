import { getLanguage, isSupportedLanguage, label } from "./i18n.js";
import { record } from "./visit.js";

const LANGUAGE_MESSAGE = "cv-language";

let viewer = null;

/**
 * Abre o currículo numa janela dentro do site (o #cv-viewer do index.html), mostrando a página cv.html de onde o
 * PDF é impresso, com o fundo em volta da folha transparente para deixar ver o fundo de pontos da janela. A janela
 * troca o idioma do currículo sem mudar o do site: com a página já pronta, pede a troca a ela (que decodifica os
 * textos, como no site); antes disso, carrega a página no idioma pedido. Tem o botão de baixar o PDF.
 */
export function openCvViewer(profile, language = getLanguage()) {
  viewer ??= setupViewer(document.getElementById("cv-viewer"));
  viewer.profile = profile;
  show(viewer, language);
  syncTheme(viewer.frame);
  record("cv.open", { lang: language });
  document.body.classList.add("is-locked");
  viewer.dialog.showModal();
}

function setupViewer(dialog) {
  const state = {
    dialog,
    frame: dialog.querySelector(".cv-viewer-frame"),
    download: dialog.querySelector(".cv-viewer-download"),
    toggles: [...dialog.querySelectorAll("[data-cv-lang]")],
    profile: null,
    language: null,
  };

  for (const toggle of state.toggles) {
    toggle.addEventListener("click", () => show(state, toggle.dataset.cvLang));
  }
  state.download.addEventListener("click", () => record("cv.download", { lang: state.language }));
  dialog.querySelector(".cv-viewer-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener("close", () => document.body.classList.remove("is-locked"));
  state.frame.addEventListener("load", () => syncTheme(state.frame));
  return state;
}

function syncTheme(frame) {
  const root = frame.contentDocument?.documentElement;
  if (root) root.dataset.theme = document.documentElement.dataset.theme;
}

function show(state, language) {
  if (!isSupportedLanguage(language)) throw new Error(`Idioma de currículo não suportado: ${language}`);

  state.language = language;
  for (const toggle of state.toggles) {
    toggle.setAttribute("aria-pressed", String(toggle.dataset.cvLang === language));
  }
  state.download.href = `cv/${language}.pdf`;
  state.download.download = label("cv.fileName", { name: state.profile.name });
  state.frame.title = label("cv.viewer.frame", { name: state.profile.name });

  if (isReady(state.frame)) {
    state.frame.contentWindow.postMessage({ type: LANGUAGE_MESSAGE, language }, window.location.origin);
    return;
  }
  const src = `cv.html?lang=${language}`;
  if (state.frame.getAttribute("src") !== src) state.frame.src = src;
}

function isReady(frame) {
  return frame.contentDocument?.documentElement.dataset.cvReady === "true";
}
