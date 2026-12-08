import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { HEIGHT, WIDTH } from "./media.mjs";
import { KIT_DIR } from "./paths.mjs";

const STAGE_URL = pathToFileURL(join(KIT_DIR, "lib", "stage.html")).href;

/** Abre o palco (stage.html) em 1280x720 e devolve a página e as colunas/linhas de cada terminal. */
export async function openStage(config) {
  const browser = await chromium.launch({ args: ["--allow-file-access-from-files"] });
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error));

  try {
    await page.goto(STAGE_URL, { waitUntil: "load" });
    const dims = await page.evaluate((stageConfig) => window.stage.setup(stageConfig), config);
    if (errors.length > 0) throw errors[0];
    return { page, dims, close: () => browser.close() };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

/** Uma imagem PNG transparente 1280x720 por legenda, no estilo de `variant` ("band" ou "overlay"). */
export async function renderCaptionImages(texts, variant, dir) {
  const stage = await openStage({ captionVariant: variant, transparent: true });
  try {
    const files = [];
    for (const [index, text] of texts.entries()) {
      const file = join(dir, `caption-${index}.png`);
      await stage.page.evaluate((state) => window.stage.apply({ caption: state }), { text, opacity: 1 });
      await stage.page.screenshot({ path: file, omitBackground: true });
      files.push(file);
    }
    return files;
  } finally {
    await stage.close();
  }
}

/** Fundo 1280x720 dos vídeos com uma janela vazia desenhada em `frame` (onde entra a captura). */
export async function renderBackground(frame, file) {
  const stage = await openStage({ frame });
  try {
    await stage.page.screenshot({ path: file });
  } finally {
    await stage.close();
  }
}
