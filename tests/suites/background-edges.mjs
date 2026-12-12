import { chromium, BASE, check, summary } from "../lib.mjs";
const browser = await chromium.launch();

async function open(viewport) {
  const context = await browser.newContext({ viewport, hasTouch: viewport.width < 600 });
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.__drops = 0;
    const push = Array.prototype.push;
    Array.prototype.push = function (...items) {
      for (const item of items) if (item && typeof item === "object" && "pulse" in item && "born" in item && item.x === window.__at?.x && item.y === window.__at?.y) window.__drops += 1;
      return push.apply(this, items);
    };
    window.addEventListener("pointerdown", (event) => { window.__at = { x: event.clientX, y: event.clientY + window.scrollY }; }, true);
  });
  await page.goto(BASE);
  await page.waitForTimeout(1500);
  return page;
}

async function sweep(page, name, selector, touch) {
  const box = await page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; }, selector);
  const hits = [];
  for (let i = 1; i < 12; i += 1) {
    for (let j = 1; j < 4; j += 1) {
      const x = box.left + (box.width * i) / 12;
      const y = box.top + (box.height * j) / 4;
      if (y < 0 || y > page.viewportSize().height) continue;
      const before = await page.evaluate(() => window.__drops);
      const tag = await page.evaluate(({ x, y }) => { const el = document.elementFromPoint(x, y); return el ? el.tagName.toLowerCase() + "." + String(el.className).split(" ")[0] : "nada"; }, { x, y });
      if (/^(a|button|input)\b/.test(tag)) continue;
      if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
      await page.waitForTimeout(40);
      if ((await page.evaluate(() => window.__drops)) > before) hits.push(`${Math.round(x)},${Math.round(y)} ${tag}`);
      if (await page.evaluate(() => document.querySelector("dialog[open], .mobile-nav.is-open, [popover]:popover-open"))) await page.keyboard.press("Escape");
    }
  }
  check(name, hits.length === 0, hits.slice(0, 6).join(" | "));
}

for (const [label, viewport, touch] of [["desktop", { width: 1366, height: 768 }, false], ["celular", { width: 390, height: 844 }, true]]) {
  const page = await open(viewport);
  await sweep(page, `${label}: header no topo não acende`, ".site-header", touch);
  await page.evaluate(() => window.scrollTo(0, document.querySelector("#projects").offsetTop));
  await page.waitForTimeout(800);
  await sweep(page, `${label}: header rolado não acende`, ".site-header", touch);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(1200);
  await sweep(page, `${label}: footer não acende`, ".site-footer", touch);
  const before = await page.evaluate(() => window.__drops);
  const wrap = await page.evaluate(() => { const s = document.querySelector("#contact").getBoundingClientRect(); return { x: 3, y: Math.max(s.top + 40, 120) }; });
  if (touch) await page.touchscreen.tap(wrap.x, wrap.y); else await page.mouse.click(wrap.x, wrap.y);
  await page.waitForTimeout(40);
  check(`${label}: margem vazia de uma seção ainda acende`, (await page.evaluate(() => window.__drops)) > before);
  await page.context().close();
}
summary();
await browser.close();
