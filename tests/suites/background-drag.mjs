import { chromium, openPage, check, noProblems, summary } from "../lib.mjs";
const browser = await chromium.launch();
const { page, problems } = await openPage(browser, { viewport: { width: 1600, height: 900 } });
await page.addInitScript(() => {
  window.__trail = [];
  const push = Array.prototype.push;
  Array.prototype.push = function (...items) {
    for (const item of items) {
      if (item && typeof item === "object" && "born" in item && item.pulse?.rate === 0) window.__trail.push({ x: item.x, y: item.y - window.scrollY });
    }
    return push.apply(this, items);
  };
});
await page.reload();
await page.waitForFunction(() => document.querySelector(".hero-name")?.textContent.length > 0);
await page.evaluate(() => document.querySelector("#about").scrollIntoView({ block: "start" }));
await page.waitForTimeout(1500);

const trail = () => page.evaluate(() => window.__trail.splice(0));
const spots = await page.evaluate(() => {
  const wrap = document.querySelector("#about .wrap").getBoundingClientRect();
  const title = document.querySelector("#about .section-title");
  const range = document.createRange();
  range.selectNodeContents(title);
  const text = range.getBoundingClientRect();
  const paragraph = [...document.querySelectorAll("#about .about-text p")].find((item) => item.getClientRects().length && item.textContent.length > 120);
  const inner = document.createRange();
  inner.selectNodeContents(paragraph);
  const line = [...inner.getClientRects()].find((rect) => rect.width > 200);
  return { left: wrap.left, margin: Math.max(6, wrap.left / 2), title: { x: text.left + 10, y: text.top + text.height / 2 }, line: { left: line.left, right: line.right, y: line.top + line.height / 2 } };
});

await page.mouse.move(spots.margin, 300);
await page.mouse.down();
await page.mouse.move(spots.margin, 560, { steps: 30 });
await page.mouse.up();
const marginTrail = await trail();
check("arrastar pela margem deixa um rastro de focos", marginTrail.length >= 5, `${marginTrail.length} focos`);
const gaps = marginTrail.slice(1).map((point, index) => Math.hypot(point.x - marginTrail[index].x, point.y - marginTrail[index].y));
check("os focos do rastro ficam espaçados", gaps.every((gap) => gap >= 25), gaps.map((gap) => gap.toFixed(0)).join(" "));

await page.mouse.move(spots.margin, 600);
await page.mouse.move(spots.margin, 800, { steps: 20 });
check("sem botão pressionado não há rastro", (await trail()).length === 0);
check("arrastar no fundo não seleciona texto", (await page.evaluate(() => document.getSelection().toString().length)) === 0);

await page.mouse.move(spots.title.x, spots.title.y);
await page.mouse.down();
await page.mouse.move(spots.title.x, spots.title.y + 200, { steps: 20 });
await page.mouse.up();
check("arrastar a partir do texto não deixa rastro", (await trail()).length === 0);
const fromText = await page.evaluate(() => document.getSelection().toString().length);
check("arrastar a partir do texto seleciona como sempre", fromText > 0, `${fromText} caracteres`);
await page.mouse.click(spots.margin, 700);
check("um clique no fundo limpa a seleção", (await page.evaluate(() => document.getSelection().toString().length)) === 0);
await trail();

await page.mouse.move(spots.margin, spots.line.y);
await page.mouse.down();
await page.mouse.move(spots.line.right - 10, spots.line.y, { steps: 40 });
await page.mouse.up();
const across = await trail();
check("arrastar da margem por cima de um parágrafo não seleciona o texto", (await page.evaluate(() => document.getSelection().toString().length)) === 0);
check("nenhum foco do rastro nasce sobre o texto", across.every((point) => point.x < spots.line.left), across.map((point) => point.x.toFixed(0)).join(" "));

noProblems("sem erros no console", problems);
summary();
await browser.close();
