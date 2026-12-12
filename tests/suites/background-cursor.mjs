import { chromium, openPage, terminal, check, noProblems, summary } from "../lib.mjs";
const browser = await chromium.launch();
const { page, problems } = await openPage(browser, { viewport: { width: 1600, height: 900 } });

const glowAt = (point) => page.evaluate(({ x, y }) => {
  const section = [...document.querySelectorAll("main > section[id]")].reverse().find((item) => {
    const box = item.getBoundingClientRect();
    return y >= box.top && y < box.bottom;
  });
  const canvas = section.querySelector(":scope > .dot-field canvas");
  const rect = canvas.getBoundingClientRect();
  const sx = canvas.width / rect.width;
  const sy = canvas.height / rect.height;
  const size = 60;
  const data = canvas.getContext("2d").getImageData(Math.round((x - size / 2 - rect.left) * sx), Math.round((y - size / 2 - rect.top) * sy), Math.round(size * sx), Math.round(size * sy)).data;
  let total = 0;
  for (let index = 3; index < data.length; index += 4) total += data[index];
  return total;
}, point);
const rest = { x: 1590, y: 20 };
const hover = async (point) => {
  await page.mouse.move(point.x, point.y, { steps: 4 });
  await page.waitForTimeout(1200);
  return glowAt(point);
};
const away = async (point) => {
  await page.mouse.move(rest.x, rest.y);
  await page.waitForTimeout(1500);
  return glowAt(point);
};

await terminal(page, "bg opacity 0");
await page.keyboard.press("Escape");
await page.evaluate(() => document.querySelector("#about").scrollIntoView({ block: "start" }));
await page.waitForTimeout(1500);

const spots = await page.evaluate(() => {
  const title = document.querySelector("#about .section-title");
  const range = document.createRange();
  range.selectNodeContents(title);
  const text = range.getBoundingClientRect();
  const wrap = document.querySelector("#about .wrap").getBoundingClientRect();
  const paragraph = [...document.querySelectorAll("#about .about-text p")].find((item) => item.getClientRects().length && item.textContent.length > 120);
  const inner = document.createRange();
  inner.selectNodeContents(paragraph);
  const lines = [...inner.getClientRects()].filter((rect) => rect.width > 40);
  const gap = lines.length > 1 ? { x: lines[0].left + 60, y: (lines[0].bottom + lines[1].top) / 2 } : null;
  return { margin: { x: Math.max(6, wrap.left / 2), y: text.top + text.height / 2 }, title: { x: text.left + text.width / 3, y: text.top + text.height / 2 }, gap };
});

const marginIdle = await away(spots.margin);
const marginLit = await hover(spots.margin);
check("na margem vazia o cursor acende o fundo", marginLit > marginIdle * 1.5, `parado ${marginIdle} · com cursor ${marginLit}`);

const titleIdle = await away(spots.title);
const titleHover = await hover(spots.title);
check("sobre o texto do título o cursor não acende", titleHover < titleIdle * 1.1, `parado ${titleIdle} · com cursor ${titleHover}`);

if (spots.gap) {
  const gapIdle = await away(spots.gap);
  const gapHover = await hover(spots.gap);
  check("no vão entre duas linhas de um parágrafo o cursor não acende", gapHover < gapIdle * 1.1, `parado ${gapIdle} · com cursor ${gapHover}`);
}

const headerHover = await hover({ x: 800, y: 30 });
const back = await hover(spots.margin);
check("ao voltar do header para a margem, acende de novo", back > marginIdle * 1.5, `header ${headerHover} · margem ${back}`);

noProblems("sem erros no console", problems);
summary();
await browser.close();
