import { chromium, openPage, check, noProblems, summary } from "../lib.mjs";

const WIDTHS = [320, 390, 430, 478, 479, 480, 481, 482, 540, 768, 1024, 1366, 1920];

const lines = (page) =>
  page.evaluate(() => {
    document.getElementById("home").dataset.intro = "running";
    const kicker = document.querySelector(".hero-kicker");
    const text = kicker.querySelector(".typed-real").firstChild;
    const range = document.createRange();
    const split = (boxes) => {
      const rows = [];
      let top = null;
      for (const { box, char } of boxes) {
        if (!box) continue;
        if (top === null || Math.abs(box.top - top) > 4) {
          rows.push("");
          top = box.top;
        }
        rows[rows.length - 1] += char;
      }
      return rows.map((row) => row.trim());
    };
    const real = [...text.data].map((char, index) => {
      range.setStart(text, index);
      range.setEnd(text, index + 1);
      return { char, box: char === " " ? null : range.getBoundingClientRect() };
    });
    const typed = [...kicker.querySelectorAll(".typed-char")].map((element) => ({
      char: element.textContent,
      box: element.textContent === " " ? null : element.getBoundingClientRect(),
    }));
    return { real: split(real), typed: split(typed) };
  });

const browser = await chromium.launch();
for (const language of ["pt", "en"]) {
  for (const width of WIDTHS) {
    const { page, problems, context } = await openPage(browser, { language, viewport: { width, height: 800 } });
    const { real, typed } = await lines(page);
    check(`${language} ${width}px: a digitação quebra como o texto final`, JSON.stringify(real) === JSON.stringify(typed), JSON.stringify({ real, typed }));
    check(`${language} ${width}px: nenhuma palavra sozinha na última linha`, real.length === 1 || real.at(-1).length >= real[0].length / 2, JSON.stringify(real));
    noProblems(`${language} ${width}px`, problems);
    await context.close();
  }
}
await browser.close();
summary();
