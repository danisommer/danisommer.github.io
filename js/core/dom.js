const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const ICONS = "images/icons.svg";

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

/** Como h(), para elementos SVG: svg("circle", { cx: 6, cy: 6, r: 2 }). */
export function svg(tag, attributes = {}, ...children) {
  const element = document.createElementNS(SVG_NAMESPACE, tag);

  for (const [name, value] of Object.entries(attributes)) {
    setAttribute(element, name, value);
  }

  element.append(...children.flat(Infinity).filter(isRenderable));
  return element;
}

/** Ícone do sprite images/icons.svg pelo id do símbolo, oculto para leitores de tela. */
export function icon(name) {
  return svg("svg", { class: "icon", "aria-hidden": "true" }, svg("use", { href: `${ICONS}#${name}` }));
}

function setAttribute(element, name, value) {
  if (value === null || value === undefined || value === false) return;
  element.setAttribute(name, value === true ? "" : String(value));
}

function isRenderable(child) {
  return child !== null && child !== undefined && child !== false && child !== "";
}
