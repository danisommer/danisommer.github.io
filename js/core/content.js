/** Arquivos de data/ por chave do conteúdo; o deploy embute os mesmos arquivos no HTML. */
export const CONTENT_SOURCES = {
  profile: "data/profile.json",
  experience: "data/experience.json",
  skills: "data/skills.json",
  projects: "data/projects.json",
  ui: "data/ui.json",
};

/** Id do <script type="application/json"> com o conteúdo embutido pelo deploy. */
export const EMBEDDED_CONTENT_ID = "site-content";

export class ContentLoadError extends Error {
  constructor(path, cause) {
    super(`Falha ao carregar ${path}: ${cause.message}`, { cause });
    this.name = "ContentLoadError";
    this.path = path;
  }
}

/**
 * Devolve o conteúdo de data/: o embutido na página pelo deploy ou, sem ele (desenvolvimento), os arquivos
 * buscados um a um. Rejeita com ContentLoadError indicando a origem que falhou.
 */
export async function loadContent() {
  const embedded = document.getElementById(EMBEDDED_CONTENT_ID);
  return embedded ? readEmbedded(embedded) : fetchContent();
}

function readEmbedded(element) {
  try {
    return JSON.parse(element.textContent);
  } catch (cause) {
    throw new ContentLoadError(`#${EMBEDDED_CONTENT_ID}`, cause);
  }
}

async function fetchContent() {
  const entries = await Promise.all(
    Object.entries(CONTENT_SOURCES).map(async ([key, path]) => [key, await loadJson(path)])
  );
  return Object.fromEntries(entries);
}

async function loadJson(path) {
  try {
    const response = await fetch(path, { cache: "no-cache" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch (cause) {
    throw new ContentLoadError(path, cause);
  }
}
