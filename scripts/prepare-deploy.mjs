import { readFile, writeFile } from "node:fs/promises";
import { posix } from "node:path";
import { pathToFileURL } from "node:url";

const PAGES = [
  { html: "index.html", entry: "main.js" },
  { html: "cv.html", entry: "cv.js" },
];
const STATIC_IMPORT = /(?:^|[\n;])\s*(?:import|export)\s(?:[^;"']*?\sfrom\s*)?["']([^"']+)["']/g;

class DeployPreparationError extends Error {}

const [jsDir] = process.argv.slice(2);

try {
  await prepareDeploy(jsDir);
} catch (error) {
  if (!(error instanceof DeployPreparationError)) throw error;
  console.error(`✗ ${error.message}`);
  process.exit(1);
}

/**
 * Prepara o HTML publicado, depois do versionamento do workflow: antes do <script type="module"> de cada página,
 * insere um <link rel="modulepreload"> por módulo do grafo de imports estáticos e o conteúdo de data/ embutido.
 */
async function prepareDeploy(jsDir) {
  if (!jsDir) throw new DeployPreparationError("uso: node scripts/prepare-deploy.mjs <pasta dos módulos, ex.: js-abc1234>");

  const { CONTENT_SOURCES, EMBEDDED_CONTENT_ID } = await import(pathToFileURL(posix.join(jsDir, "core/content.js")).href);
  const embedded = embeddedContentTag(EMBEDDED_CONTENT_ID, await readContent(CONTENT_SOURCES));

  for (const { html, entry } of PAGES) {
    const entryPath = posix.join(jsDir, entry);
    const preloads = (await staticImports(entryPath)).map((path) => `<link rel="modulepreload" href="${path}">`);
    await insertBeforeEntry(html, `<script type="module" src="${entryPath}"></script>`, [...preloads, embedded]);
    console.log(`${html}: ${preloads.length} módulos pré-carregados e conteúdo embutido`);
  }
}

async function readContent(sources) {
  const entries = await Promise.all(
    Object.entries(sources).map(async ([key, path]) => [key, JSON.parse(await readFile(path, "utf8"))])
  );
  return Object.fromEntries(entries);
}

function embeddedContentTag(id, content) {
  return `<script type="application/json" id="${id}">${JSON.stringify(content).replaceAll("<", "\\u003c")}</script>`;
}

async function staticImports(entryPath) {
  const seen = new Set([entryPath]);
  const queue = [entryPath];

  for (const path of queue) {
    for (const [, specifier] of (await readFile(path, "utf8")).matchAll(STATIC_IMPORT)) {
      if (!specifier.startsWith(".")) throw new DeployPreparationError(`${path}: import "${specifier}" não é um caminho relativo`);
      const target = posix.join(posix.dirname(path), specifier);
      if (seen.has(target)) continue;
      seen.add(target);
      queue.push(target);
    }
  }

  return queue.slice(1);
}

async function insertBeforeEntry(html, entryTag, tags) {
  const page = await readFile(html, "utf8");
  const lines = page.split("\n");
  const index = lines.findIndex((line) => line.trim() === entryTag);

  if (index === -1 || lines.findLastIndex((line) => line.trim() === entryTag) !== index) {
    throw new DeployPreparationError(`${html}: era esperada exatamente uma linha "${entryTag}"`);
  }

  const indent = lines[index].slice(0, lines[index].indexOf("<"));
  lines.splice(index, 0, ...tags.map((tag) => indent + tag));
  await writeFile(html, lines.join("\n"));
}
