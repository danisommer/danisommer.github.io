const URL = "https://danisommer.github.io/smart-metronome/";
const TAPS = 8;
const TAP_INTERVAL_MS = 430;
const PROGRESSION_MS = 13_000;
const BEATS = { x: 1000, y: 200 };
const SETTINGS_SCROLL = 200;
const SCROLL_MS = 900;

export default {
  id: "smart-metronome",
  mode: "browser",
  output: { video: "videos/smart-metronome-demo.mp4", poster: "videos/smart-metronome-poster.webp" },
  poster: { caption: 1 },

  async run({ page, begin, caption, click, move, type, sleep }) {
    await page.goto(URL, { waitUntil: "networkidle" });
    await page.mouse.move(640, 300);
    begin();

    caption("Tap tempo: the starting BPM comes from the interval between taps");
    await sleep(1200);
    await move("#tapBtn");
    for (let tap = 0; tap < TAPS; tap++) {
      await page.locator("#tapBtn").click();
      await sleep(TAP_INTERVAL_MS);
    }
    await sleep(1500);

    caption("Progressive mode: +10 BPM every 4 seconds, from the tapped tempo up to the target");
    await click("#progressiveModeToggle");
    await sleep(600);
    await scrollTo(page, SETTINGS_SCROLL);
    await page.locator("#duration").fill("");
    await type("#duration", "4");
    await page.locator("#increment").fill("");
    await type("#increment", "10");
    await sleep(800);
    await scrollTo(page, 0);
    await click("#startBtn");
    await page.mouse.move(BEATS.x, BEATS.y, { steps: 25 });
    await sleep(PROGRESSION_MS);

    caption("Beats per measure and sound change while it plays");
    await page.locator("#timeSignature").fill("");
    await type("#timeSignature", "3");
    await page.keyboard.press("Tab");
    await sleep(800);
    await move("#soundType");
    await page.selectOption("#soundType", { index: 1 });
    await page.mouse.move(BEATS.x, BEATS.y, { steps: 25 });
    await sleep(5000);
  },
};

async function scrollTo(page, top) {
  await page.evaluate((y) => window.scrollTo({ top: y, behavior: "smooth" }), top);
  await page.waitForTimeout(SCROLL_MS);
}
