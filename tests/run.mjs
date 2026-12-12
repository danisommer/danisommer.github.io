import { spawn } from "node:child_process";
import { readdir, readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SUITES = fileURLToPath(new URL("./suites/", import.meta.url));
const TIMEOUT_MS = 300000;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".pdf": "application/pdf",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

/** Serve a raiz do site, como o GitHub Pages, em uma porta livre do 127.0.0.1. */
function serve() {
  const server = createServer(async (request, response) => {
    const path = normalize(decodeURIComponent(new URL(request.url, "http://localhost").pathname));
    const file = join(ROOT, path.endsWith(sep) || path === "/" ? join(path, "index.html") : path);
    if (relative(ROOT, file).startsWith("..")) return reply(response, 403);
    try {
      if (!(await stat(file)).isFile()) return reply(response, 404);
      response.writeHead(200, { "content-type": TYPES[extname(file).toLowerCase()] ?? "application/octet-stream", "cache-control": "no-store" });
      response.end(await readFile(file));
    } catch (error) {
      reply(response, error.code === "ENOENT" ? 404 : 500);
    }
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

function reply(response, status) {
  response.writeHead(status);
  response.end();
}

/** Roda uma suíte num processo próprio e devolve a saída e se ela passou. */
function runSuite(file, base) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [file, base], { stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    const timer = setTimeout(() => {
      output += `\nTEMPO ESGOTADO (${TIMEOUT_MS / 1000} s)`;
      child.kill();
    }, TIMEOUT_MS);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ output, passed: code === 0 });
    });
  });
}

async function pickSuites(names) {
  const available = (await readdir(SUITES)).filter((name) => name.endsWith(".mjs")).map((name) => name.slice(0, -4)).sort();
  if (names.length === 0) return available;
  const unknown = names.filter((name) => !available.includes(name));
  if (unknown.length > 0) throw new Error(`Suíte desconhecida: ${unknown.join(", ")}. Existem: ${available.join(", ")}.`);
  return names;
}

const names = await pickSuites(process.argv.slice(2));
const server = await serve();
const base = `http://127.0.0.1:${server.address().port}/`;
const failed = [];
const started = Date.now();

for (const name of names) {
  const { output, passed } = await runSuite(join(SUITES, `${name}.mjs`), base);
  const lines = output.trim().split("\n");
  console.log(`${passed ? "ok  " : "FAIL"}  ${name}${passed ? "" : "  — " + lines.at(-1)}`);
  if (!passed) {
    failed.push(name);
    lines.filter((line) => line.startsWith("FAIL") || /Error|TEMPO ESGOTADO/.test(line)).slice(0, 8).forEach((line) => console.log(`        ${line}`));
  }
}

server.close();
const seconds = Math.round((Date.now() - started) / 1000);
console.log(failed.length === 0 ? `\n${names.length} suítes ok em ${seconds} s` : `\n${failed.length} de ${names.length} suítes falharam em ${seconds} s: ${failed.join(", ")}`);
process.exitCode = failed.length === 0 ? 0 : 1;
