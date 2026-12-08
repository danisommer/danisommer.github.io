const INTRO_MS = 2600;
const SCROLL_MS = 1400;
const TYPE_DELAY_MS = 55;

export default {
  id: "portfolio",
  mode: "browser",
  serve: { root: "." },
  context: { colorScheme: "dark" },
  output: { video: "videos/portfolio-demo.mp4", poster: "videos/portfolio-poster.jpg" },
  poster: { caption: 3 },

  async run({ page, url, begin, caption, click, sleep }) {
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
    await sleep(2200);

    caption("Each section types its query and resolves its title as it scrolls in");
    await scrollTo(page, "#projects");
    await sleep(2600);

    caption("A command line on / : ls skills --tag=Go pins the skill");
    await command(page, "ls skills --tag=Go");
    await sleep(3200);

    caption("...and highlights the projects built with it");
    await scrollTo(page, ".project-index-head");
    await sleep(2600);

    caption("open project shows the project, with its recorded demo, in a modal");
    await command(page, "open project tsp-metaheuristics");
    await sleep(3500);
    await page.keyboard.press("Escape");
    await sleep(900);

    caption("theme light, and the visit log records every action as it happens");
    await command(page, "theme light");
    await sleep(1500);
    await command(page, "log");
    await sleep(3500);
  },
};

async function command(page, text) {
  await page.keyboard.press("/");
  await page.locator(".palette-input").waitFor();
  await page.waitForTimeout(250);
  await page.keyboard.type(text, { delay: TYPE_DELAY_MS });
  await page.waitForTimeout(300);
  await page.keyboard.press("Enter");
}

async function scrollTo(page, selector) {
  await page.locator(selector).evaluate((element) => element.scrollIntoView({ behavior: "smooth", block: "start" }));
  await page.waitForTimeout(SCROLL_MS);
}
