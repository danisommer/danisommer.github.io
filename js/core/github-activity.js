const SOURCE = "data/github-activity.json";

export class ActivityLoadError extends Error {
  constructor(cause) {
    super(`Falha ao carregar ${SOURCE}: ${cause.message}`, { cause });
    this.name = "ActivityLoadError";
  }
}

/**
 * Atividade no GitHub gravada pelo deploy (scripts/fetch-github-activity.mjs). Resolve com null quando o arquivo
 * não existe (desenvolvimento, sem rodar o script); rejeita com ActivityLoadError em qualquer outra falha.
 */
export async function loadGithubActivity() {
  try {
    const response = await fetch(SOURCE, { cache: "no-cache" });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return checked(await response.json());
  } catch (cause) {
    throw new ActivityLoadError(cause);
  }
}

function checked(activity) {
  if (!Number.isInteger(activity?.total) || !Array.isArray(activity.weeks) || activity.weeks.length === 0) {
    throw new Error("formato inesperado");
  }
  return activity;
}
