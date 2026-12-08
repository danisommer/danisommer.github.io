const KEEP = 5;

const listeners = new Set();
const recent = [];

/**
 * Registra um evento desta visita (ex.: record("theme.change", { value: "light" })) e avisa quem escuta.
 * Fica só na memória da página: nada é enviado nem salvo. `kind` é "event" ou "query"; `result` aparece após "→".
 */
export function record(name, fields = {}, { kind = "event", result } = {}) {
  const entry = { time: new Date(), kind, name, fields, result };
  recent.push(entry);
  if (recent.length > KEEP) recent.shift();
  listeners.forEach((listener) => listener(entry));
}

/** Passa os últimos eventos já registrados e, depois, cada evento novo. */
export function onRecord(listener) {
  recent.forEach(listener);
  listeners.add(listener);
}

/** Linha do registro: "21:58:03  event  theme.change  value=light". */
export function formatEntry({ time, kind, name, fields, result }) {
  const clock = time.toTimeString().slice(0, 8);
  const pairs = Object.entries(fields).map(([key, value]) => `${key}=${value}`);
  return [clock, kind, name, ...pairs].join("  ") + (result ? ` → ${result}` : "");
}
