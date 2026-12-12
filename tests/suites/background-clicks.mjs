import { chromium, openPage, check, noProblems, summary } from "../lib.mjs";
const browser = await chromium.launch();
const { page, problems } = await openPage(browser);
await page.addInitScript(() => {
  window.__drops = 0;
  const push = Array.prototype.push;
  Array.prototype.push = function (...items) {
    for (const item of items) if (item && typeof item === "object" && "pulse" in item && "born" in item && item.x === window.__at?.x && item.y === window.__at?.y) window.__drops += 1;
    return push.apply(this, items);
  };
  window.addEventListener("pointerdown", (event) => { window.__at = { x: event.clientX, y: event.clientY + window.scrollY }; }, true);
});
await page.reload();
await page.waitForTimeout(1500);

const drops = () => page.evaluate(() => window.__drops);
const clickAt = async (name, point, expected) => {
  const before = await drops();
  const hit = await page.evaluate(({ x, y }) => { const el = document.elementFromPoint(x, y); return el ? el.tagName.toLowerCase() + (el.className && typeof el.className === "string" ? "." + el.className.split(" ").join(".") : "") : "nada"; }, point);
  await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(80);
  const made = (await drops()) - before;
  check(name, expected ? made > 0 : made === 0, `alvo ${hit} · focos ${made}`);
};
const scrollTo = (selector) => page.evaluate((s) => document.querySelector(s).scrollIntoView({ block: "center" }), selector);
const center = (selector) => page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, selector);

await scrollTo("#experience .section-title");
await page.waitForTimeout(1200);
const title = await page.evaluate(() => {
  const h2 = document.querySelector("#experience .section-title");
  const box = h2.getBoundingClientRect();
  const range = document.createRange();
  range.selectNodeContents(h2);
  const text = range.getBoundingClientRect();
  return { box, text, wrap: document.querySelector("#experience .wrap").getBoundingClientRect() };
});
await clickAt("margem vazia da seção acende", { x: Math.max(4, title.wrap.left / 2), y: title.text.top + title.text.height / 2 }, true);
await clickAt("texto do título não acende", { x: title.text.left + 10, y: title.text.top + title.text.height / 2 }, false);
if (title.box.right - title.text.right > 60) await clickAt("sobra vazia à direita do título acende", { x: title.text.right + 40, y: title.text.top + title.text.height / 2 }, true);

await clickAt("header não acende", await center(".site-header .brand").then((p) => ({ x: p.x + 300, y: p.y })), false);
await clickAt("botão do tema não acende", await center(".theme-toggle"), false);

await scrollTo(".experience-list");
await page.waitForTimeout(1200);
const card = await page.evaluate(() => {
  const el = [...document.querySelectorAll("#experience *")].find((node) => { const s = getComputedStyle(node); return s.backgroundColor !== "rgba(0, 0, 0, 0)" && node.getBoundingClientRect().height > 40 && node.getBoundingClientRect().top > 60 && node.getBoundingClientRect().top < innerHeight - 60 && !node.closest(".window-bar, .dot-field"); });
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.right - 6, y: Math.max(r.top, Math.min(r.bottom, innerHeight)) - 6, name: el.className };
});
if (card) await clickAt("canto de caixa pintada não acende (" + card.name + ")", card, false);

await scrollTo("#contact-form");
await page.waitForTimeout(1200);
await clickAt("campo do formulário não acende", await center("#name"), false);

await page.keyboard.press("Control+k");
await page.waitForSelector("dialog.palette[open]");
await clickAt("dentro do terminal não acende", await center("dialog.palette .palette-input"), false);
noProblems("sem erros no console", problems);
summary();
await browser.close();
