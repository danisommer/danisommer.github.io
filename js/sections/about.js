import { decodeNodes } from "../core/decode.js";
import { h } from "../core/dom.js";
import { label, t } from "../core/i18n.js";
import { cvLink } from "../core/links.js";

const TAB_KEYS = { ArrowRight: 1, ArrowLeft: -1 };
const DECODE_MS = 450;

const state = { selected: 0 };

/**
 * Seção "Sobre" em abas, como arquivos (`profile.about.files`). Todas as abas ocupam o mesmo espaço, com a altura
 * da maior, para a página não pular ao trocar; cada aba traz o link do currículo logo abaixo do próprio texto.
 * A aba aberta se mantém ao trocar o idioma. Clique ou setas ← → trocam a aba, e o texto novo aparece decodificando.
 */
export function render({ profile }) {
  const about = document.getElementById("about");
  const { files } = profile.about;
  state.selected = Math.min(state.selected, files.length - 1);

  const tabs = files.map((file, index) =>
    h(
      "button",
      { type: "button", role: "tab", class: "about-tab", id: `about-tab-${index}`, "aria-controls": `about-file-${index}` },
      t(file.name)
    )
  );
  const panels = files.map((file, index) =>
    h(
      "div",
      { class: "about-file", role: "tabpanel", id: `about-file-${index}`, "aria-labelledby": `about-tab-${index}` },
      file.paragraphs.map((paragraph) => h("p", {}, t(paragraph))),
      h("div", { class: "about-actions" }, cvLink(profile, "link"))
    )
  );

  const select = (index) => {
    state.selected = index;
    tabs.forEach((tab, i) => {
      tab.setAttribute("aria-selected", String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
    });
    panels.forEach((panel, i) => {
      panel.inert = i !== index;
    });
  };

  const open = (index) => {
    if (index === state.selected) return;
    select(index);
    decodeNodes(textNodes(panels[index]), { duration: DECODE_MS });
  };

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => open(index));
    tab.addEventListener("keydown", (event) => {
      const step = TAB_KEYS[event.key];
      if (step === undefined) return;
      event.preventDefault();
      const next = (index + step + tabs.length) % tabs.length;
      open(next);
      tabs[next].focus();
    });
  });

  select(state.selected);
  about
    .querySelector(".about-text")
    .replaceChildren(
      h("div", { class: "about-tabs", role: "tablist", "aria-label": label("about.files") }, tabs),
      h("div", { class: "about-files" }, panels)
    );
}

function textNodes(element) {
  return [...element.querySelectorAll("p")].flatMap((paragraph) =>
    [...paragraph.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE)
  );
}
