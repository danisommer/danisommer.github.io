/**
 * Cria um elemento: h("a", { href: "#", class: "btn" }, "texto", filho).
 * Textos viram nós de texto (nunca HTML); filhos null, false ou "" são ignorados; arrays são achatados.
 */
export function h(tag, attributes = {}, ...children) {
  const element = document.createElement(tag);

  for (const [name, value] of Object.entries(attributes)) {
    setAttribute(element, name, value);
  }

  element.append(...children.flat(Infinity).filter(isRenderable));
  return element;
}

const SVG = "http://www.w3.org/2000/svg";
const ICONS = "images/icons.svg";

/** Ícone do sprite images/icons.svg pelo id do símbolo, oculto para leitores de tela. */
export function icon(name) {
  const svg = document.createElementNS(SVG, "svg");
  const use = document.createElementNS(SVG, "use");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  use.setAttribute("href", `${ICONS}#${name}`);
  svg.append(use);
  return svg;
}

function setAttribute(element, name, value) {
  if (value === null || value === undefined || value === false) return;
  if (name === "class") {
    element.className = value;
    return;
  }
  element.setAttribute(name, value === true ? "" : String(value));
}

function isRenderable(child) {
  return child !== null && child !== undefined && child !== false && child !== "";
}
