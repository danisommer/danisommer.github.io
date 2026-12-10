import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { WORK_ROOT } from "../lib/paths.mjs";

const SITE = "https://danisommer.github.io/compass-plus/";
const GENERATOR = fileURLToPath(new URL("./compass-plus/demo-pdfs.mjs", import.meta.url));
const PDF_DIR = "demo-pdfs";
const PDFS = ["matriz", "historico", "turmas"].map((name) => join(WORK_ROOT, "compass-plus", PDF_DIR, `${name}.pdf`));
const EXTENSION_HOURS = "120";
const PLAN_TIMEOUT = 120_000;
const SCROLL_MS = 1200;

export default {
  id: "compass-plus",
  mode: "browser",
  repo: "https://github.com/danisommer/compass-plus",
  setup: ["test -d node_modules || npm ci", `npx tsx '${GENERATOR}' . ${PDF_DIR}`],
  context: { locale: "pt-BR" },
  output: { video: "videos/compass-plus-demo.mp4", poster: "videos/compass-plus-poster.webp" },
  poster: { caption: 6 },

  async run({ page, begin, caption, click, move, sleep }) {
    await page.goto(SITE, { waitUntil: "networkidle" });
    await page.mouse.move(900, 300);
    begin();

    caption("A graduation planner for UTFPR students, built from the three PDFs of the student portal");
    await sleep(2800);

    caption("Demo PDFs of a fictitious student go in; each one is recognized by its content");
    await move(page.getByRole("button", { name: "Selecionar PDFs" }));
    await page.locator("input[data-input=pdfs]").setInputFiles(PDFS);
    await scrollTo(page, "#processar", "center");
    await sleep(2200);
    await click("#processar");
    await page.getByRole("heading", { name: "Conferência" }).waitFor();
    await sleep(600);

    caption("Parsed in the browser with pdf.js, then checked against the transcript's own summaries");
    await scrollTo(page, "table", "start");
    await sleep(3800);

    caption("Extension hours done outside class are entered by hand");
    const extension = page.locator("input[data-porfora=extensao]");
    await scrollTo(page, extension, "center");
    await click(extension);
    await page.keyboard.type(EXTENSION_HOURS, { delay: 120 });
    await page.keyboard.press("Tab");
    await sleep(1500);
    await click("#conf-continuar");
    await scrollToTop(page);

    caption("Offered codes missing from the curriculum but with a similar name are asked about, not assumed");
    await sleep(3200);
    await scrollTo(page, "#div-confirmar", "center");
    await click("#div-confirmar");
    await scrollToTop(page);

    caption("Preferences: shifts, courses per semester, track order and working hours");
    await sleep(2600);
    await scrollTo(page, page.getByText("Você trabalha neste semestre?"), "center");
    await click(page.getByRole("button", { name: "Não", exact: true }));
    await sleep(500);
    await click(page.getByRole("button", { name: "Aplicar", exact: true }));
    await sleep(1000);
    await scrollTo(page, "#ir-app", "center");
    await click("#ir-app");

    caption("An integer program (HiGHS in WebAssembly) finds the fewest semesters until graduation");
    await page.getByRole("heading", { name: /concluídas em/ }).waitFor({ timeout: PLAN_TIMEOUT });
    await scrollToTop(page);
    await sleep(3000);

    caption("Each semester gets a recommended timetable, alternatives and the reason for each course");
    await scrollTo(page, page.getByText("Cronograma semanal"), "start");
    await sleep(3000);
    await scrollTo(page, page.getByText("Plano recomendado").first(), "start");
    await sleep(3500);
  },
};

async function scrollToTop(page) {
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
  await page.waitForTimeout(SCROLL_MS);
}

async function scrollTo(page, target, block) {
  const locator = typeof target === "string" ? page.locator(target).first() : target;
  await locator.evaluate((element, position) => element.scrollIntoView({ behavior: "smooth", block: position }), block);
  await page.waitForTimeout(SCROLL_MS);
}
