import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const RECORDERS = {
  terminal: async () => (await import("./lib/terminal.mjs")).recordTerminal,
  browser: async () => (await import("./lib/browser.mjs")).recordBrowser,
  desktop: async () => (await import("./lib/desktop.mjs")).recordDesktop,
};
const USAGE = "Uso: node tools/demo/demo.mjs <cenário.mjs> [--render-only]";

const args = process.argv.slice(2);
const scenarioPath = args.find((arg) => !arg.startsWith("--"));
const unknownFlags = args.filter((arg) => arg.startsWith("--") && arg !== "--render-only");

if (!scenarioPath || unknownFlags.length > 0) {
  console.error(unknownFlags.length > 0 ? `Opção desconhecida: ${unknownFlags.join(", ")}\n${USAGE}` : USAGE);
  process.exit(2);
}

const { default: scenario } = await import(pathToFileURL(resolve(scenarioPath)).href);
if (!Object.hasOwn(RECORDERS, scenario?.mode)) {
  console.error(`${scenarioPath}: "mode" precisa ser ${Object.keys(RECORDERS).join(", ")} (veio "${scenario?.mode}").`);
  process.exit(2);
}

try {
  const record = await RECORDERS[scenario.mode]();
  await record(scenario, { renderOnly: args.includes("--render-only") });
} catch (error) {
  console.error(`\n✗ ${error.message}`);
  process.exit(1);
}
