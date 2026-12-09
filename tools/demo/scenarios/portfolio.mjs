import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { basename, join } from "node:path";
import { ffmpeg } from "../lib/media.mjs";
import { CAPTURE_DIR, repoPath } from "../lib/paths.mjs";

const INTRO_MS = 2200;
const TYPE_DELAY_MS = 55;
const GLIDE_MS = 1300;
const WEBM_DIR = join(CAPTURE_DIR, "webm");
const VP9_ARGS = ["-an", "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "32", "-deadline", "realtime", "-cpu-used", "8", "-row-mt", "1"];
const PRELOAD = [
  "videos/ecommerce-preview.mp4",
  "videos/cg-image-reconstruction-preview.mp4",
  "videos/compass-plus-preview.mp4",
  "videos/tsp-metaheuristics-demo.mp4",
];

const transcodes = new Map();

export default {
  id: "portfolio",
  mode: "browser",
  serve: { root: "." },
  context: { colorScheme: "dark" },
  output: { video: "videos/portfolio-demo.mp4", poster: "videos/portfolio-poster.webp" },
  poster: { caption: 3 },

  async run({ page, url, begin, caption, click, move, sleep }) {
    await playableVideos(page);
    await page.addInitScript(() => {
      localStorage.setItem("language", "pt");
      localStorage.setItem("theme", "dark");
    });
    await page.goto(url, { waitUntil: "networkidle" });
    await page.mouse.move(900, 420);
    begin();

    caption("This site: plain JavaScript, no framework, content in validated JSON");
    await sleep(INTRO_MS);

    caption("Switching the language decodes the visible text in place");
    await click("[data-lang=en]:visible");
    await sleep(1600);

    caption("Each job reads as a commit log: pointing at an entry runs git show");
    await glide(page, await topOf(page, ".job--lead .job-role"));
    await move(".job--lead .log-entry >> nth=1");
    await sleep(1000);
    await move(".job--lead .log-entry >> nth=3");
    await sleep(1300);

    caption("Sections stack like terminal windows: the one below is suspended");
    await glide(page, (await topOf(page, "#projects")) - 380, 1800);
    await sleep(1500);
    await glide(page, await topOf(page, "#projects"));
    await sleep(400);

    caption("Pointing at a project plays a short preview of its demo");
    await glide(page, await topOf(page, ".project-index-head"));
    await move(".project-row:has(.project-row-thumb[data-preview]) >> nth=0");
    await sleep(2000);
    await move(".project-row:has(.project-row-thumb[data-preview]) >> nth=2");
    await sleep(2000);

    caption("A command line on / : open project shows a project and its demo");
    await command(page, "open project tsp-metaheuristics");
    await sleep(3000);
    await page.keyboard.press("Escape");
    await sleep(700);

    caption("About is split into files, like tabs in an editor");
    await glide(page, await topOf(page, "#about"));
    await click(".about-tab >> nth=1");
    await sleep(1100);
    await click(".about-tab >> nth=2");
    await sleep(1100);

    caption("The résumé opens in place, in either language, ready to download");
    await click(".about-actions a");
    await sleep(1900);
    await click('[data-cv-lang="pt"]');
    await sleep(1900);
    await page.keyboard.press("Escape");
    await sleep(600);

    caption("theme light, and the visit log records every action as it happens");
    await command(page, "theme light");
    await sleep(1200);
    await command(page, "log");
    await sleep(2800);
  },
};

async function playableVideos(page) {
  await mkdir(WEBM_DIR, { recursive: true });
  for (const path of PRELOAD) await webm(basename(path));
  await page.route("**/videos/*.mp4", async (route) => {
    const name = basename(new URL(route.request().url()).pathname);
    await route.fulfill({ path: await webm(name), contentType: "video/webm" });
  });
}

function webm(name) {
  if (!transcodes.has(name)) transcodes.set(name, transcode(name));
  return transcodes.get(name);
}

async function transcode(name) {
  const output = join(WEBM_DIR, name.replace(/\.mp4$/, ".webm"));
  if (!existsSync(output)) await ffmpeg(["-i", repoPath(`videos/${name}`), ...VP9_ARGS, output]);
  return output;
}

async function topOf(page, selector) {
  return page.locator(selector).first().evaluate((element) => {
    const header = document.querySelector(".site-header").offsetHeight;
    return element.getBoundingClientRect().top + window.scrollY - header;
  });
}

async function glide(page, to, ms = GLIDE_MS) {
  await page.evaluate(
    ([target, duration]) =>
      new Promise((resolve) => {
        const from = window.scrollY;
        const start = performance.now();
        const step = (now) => {
          const progress = Math.min(1, (now - start) / duration);
          const eased = progress < 0.5 ? 2 * progress ** 2 : 1 - (-2 * progress + 2) ** 2 / 2;
          window.scrollTo({ top: from + (target - from) * eased, behavior: "instant" });
          if (progress < 1) requestAnimationFrame(step);
          else resolve();
        };
        requestAnimationFrame(step);
      }),
    [to, ms]
  );
}

async function command(page, text) {
  await page.keyboard.press("/");
  await page.locator(".palette-input").waitFor();
  await page.waitForTimeout(250);
  await page.keyboard.type(text, { delay: TYPE_DELAY_MS });
  await page.waitForTimeout(300);
  await page.keyboard.press("Enter");
}
