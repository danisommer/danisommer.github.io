import { spawn } from "node:child_process";
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { loadCapture, saveCapture } from "./capture.mjs";
import { posterTime } from "./captions.mjs";
import { HEIGHT, WIDTH, report, writePoster } from "./media.mjs";
import { composeVideo } from "./overlay.mjs";
import { capturePath, repoPath } from "./paths.mjs";
import { prepareProject, runCommands } from "./project.mjs";

const MOVE_STEPS = 25;
const TYPE_DELAY_MS = 60;
const DEFAULT_PORT = 8130;
const CURSOR_SCRIPT = `(() => {
  const install = () => {
    const cursor = document.createElement("div");
    cursor.setAttribute("aria-hidden", "true");
    cursor.innerHTML = '<svg width="20" height="28" viewBox="0 0 20 28"><path d="M2 2v21l5.5-5.2 3.6 8.2 3.4-1.5-3.6-8.1H18z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    Object.assign(cursor.style, {
      position: "fixed", left: "0", top: "0", zIndex: "2147483647", pointerEvents: "none",
      transform: "translate(-100px, -100px)",
    });
    document.documentElement.append(cursor);
    addEventListener("mousemove", (event) => {
      cursor.style.transform = "translate(" + (event.clientX - 2) + "px, " + (event.clientY - 2) + "px)";
    }, true);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install);
  else install();
})();`;

/** Modo navegador: grava as páginas com o Playwright (recordVideo), com cursor visível, e aplica as legendas. */
export async function recordBrowser(scenario, { renderOnly }) {
  const raw = capturePath(scenario, "webm");
  const file = capturePath(scenario, "json");
  const capture = renderOnly ? await loadCapture(file) : await captureBrowser(scenario, raw, file);
  const video = repoPath(scenario.output.video);
  const poster = repoPath(scenario.output.poster);

  await composeVideo({ base: raw, ...capture, variant: "overlay", output: video });
  const duration = capture.end - capture.start;
  const captions = capture.captions.map((caption) => ({ ...caption, start: Math.max(0, caption.start - capture.start) }));
  await writePoster(video, posterTime(scenario.poster, captions, duration), poster);
  await report(video, poster);
}

async function captureBrowser(scenario, raw, file) {
  const dir = await prepareProject(scenario);
  const env = scenario.env?.(dir) ?? {};
  await runCommands(scenario.reset, dir, env);

  const server = scenario.serve ? await serve(resolve(dir, scenario.serve.root ?? "."), scenario.serve.port) : null;
  const videoDir = await mkdtemp(join(tmpdir(), "demo-browser-"));
  const browser = await chromium.launch();
  const captions = [];
  let start = 0;
  let end = 0;
  let page = null;

  try {
    const context = await browser.newContext({
      viewport: { width: WIDTH, height: HEIGHT },
      recordVideo: { dir: videoDir, size: { width: WIDTH, height: HEIGHT } },
      locale: "en-US",
      ...scenario.context,
    });
    await context.addInitScript(CURSOR_SCRIPT);
    const startedAt = performance.now();
    const now = () => (performance.now() - startedAt) / 1000;
    page = await context.newPage();

    const locate = (target) => (typeof target === "string" ? page.locator(target).first() : target);
    const move = async (target) => {
      const box = await locate(target).boundingBox();
      if (!box) throw new Error(`"${target}" não está visível na página`);
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: MOVE_STEPS });
    };
    const click = async (target) => {
      await move(target);
      await sleep(150);
      await locate(target).click();
    };

    await scenario.run({
      page,
      sleep,
      url: server?.url,
      caption: (text) => captions.push({ start: now(), text }),
      begin: () => {
        start = now();
      },
      move,
      click,
      async type(target, text) {
        await click(target);
        await page.keyboard.type(text, { delay: TYPE_DELAY_MS });
      },
    });
    end = now();
    await context.close();
  } finally {
    await browser.close();
    server?.close();
    await runCommands(scenario.cleanup, dir, env);
  }

  await mkdir(dirname(raw), { recursive: true });
  await copyFile(await page.video().path(), raw);
  await rm(videoDir, { recursive: true, force: true });

  const capture = { id: scenario.id, start, end, captions };
  await saveCapture(file, capture);
  return capture;
}

async function serve(root, port = DEFAULT_PORT) {
  const child = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "--directory", root], {
    stdio: "ignore",
  });
  const url = `http://127.0.0.1:${port}/`;
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      if ((await fetch(url)).ok) return { url, close: () => child.kill() };
    } catch {
      await sleep(200);
    }
  }
  child.kill();
  throw new Error(`O servidor local de ${root} não respondeu em ${url}`);
}
