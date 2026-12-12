import { chromium, openPage, openTerminal, terminal, installFun, check, noProblems, summary, pick, marginPoint } from "../lib.mjs";
const browser = await chromium.launch();
const { page, problems } = await openPage(browser, { viewport: { width: 1600, height: 900 } });

const effectColor = () => page.evaluate(() => {
  const probe = document.createElement("canvas").getContext("2d");
  probe.fillStyle = getComputedStyle(document.querySelector("main > section[id]")).getPropertyValue("--color-effect").trim();
  return probe.fillStyle;
});
const centerOf = (selector) => page.evaluate((selector) => {
  const box = [...document.querySelectorAll(selector)].find((element) => element.getClientRects().length > 0).getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}, selector);

/**
 * A cada quadro por `ms` (contados da próxima troca de cor da raiz, com `waitColor`), os pixels bem acesos dos canvas das seções à vista, separados pela cor mais próxima (a de
 * antes ou a de depois), com a distância até `origin`: contagem e mediana da distância de cada grupo.
 */
const sample = (args) => page.evaluate(async ({ origin, from, to, ms, waitColor = true }) => {
  if (waitColor) {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("a cor da raiz não mudou")), 8000);
      new MutationObserver((_, observer) => {
        observer.disconnect();
        clearTimeout(timer);
        resolve();
      }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-color", "data-matrix"] });
    });
  }
  const rgb = (hex) => [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16));
  const [old, fresh] = [rgb(from), rgb(to)];
  const gap = (data, index, color) => (data[index] - color[0]) ** 2 + (data[index + 1] - color[1]) ** 2 + (data[index + 2] - color[2]) ** 2;
  const median = (values) => (values.length ? values.sort((a, b) => a - b)[Math.floor(values.length / 2)] : null);
  const frames = [];
  const start = performance.now();
  while (performance.now() - start < ms) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const at = Math.round(performance.now() - start);
    const before = [];
    const after = [];
    for (const section of document.querySelectorAll("main > section[id]")) {
      const box = section.getBoundingClientRect();
      const canvas = section.querySelector(":scope > .dot-field canvas");
      if (box.bottom < 0 || box.top > innerHeight || !canvas?.width) continue;
      const rect = canvas.getBoundingClientRect();
      const top = Math.max(0, box.top, rect.top);
      const bottom = Math.min(innerHeight, box.bottom, rect.bottom);
      if (bottom - top < 2) continue;
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      const y0 = Math.round((top - rect.top) * scaleY);
      const height = Math.round((bottom - top) * scaleY);
      const data = canvas.getContext("2d").getImageData(0, y0, canvas.width, height).data;
      for (let row = 0; row < height; row += 1) {
        for (let column = 0; column < canvas.width; column += 1) {
          const index = (row * canvas.width + column) * 4;
          if (data[index + 3] < 170) continue;
          const distance = Math.hypot(rect.left + column / scaleX - origin.x, top + row / scaleY - origin.y);
          (gap(data, index, old) <= gap(data, index, fresh) ? before : after).push(distance);
        }
      }
    }
    frames.push({ at, old: before.length, fresh: after.length, oldMedian: median(before), freshMedian: median(after) });
  }
  return frames;
}, args);

const spreading = (frames) => frames.some((frame) => frame.old > 10 && frame.fresh > 10 && frame.freshMedian + 100 < frame.oldMedian);
const describe = (frames) => frames.map((frame) => `${frame.at}:${frame.fresh}/${frame.old}@${Math.round(frame.freshMedian ?? -1)}/${Math.round(frame.oldMedian ?? -1)}`).join(" ");
const lightMargin = async () => {
  const point = await marginPoint(page, "home");
  await page.mouse.click(point.x, point.y);
  await page.mouse.move(1590, 450);
  await page.waitForTimeout(500);
};

await openTerminal(page);
const terminalCenter = await centerOf("dialog.palette");
const auto = await effectColor();
await lightMargin();
let frames = sample({ origin: terminalCenter, from: auto, to: "#f290b4", ms: 1100 });
await terminal(page, "color rose");
frames = await frames;
check("color pelo terminal: a cor nova sai do terminal e a antiga fica longe dele no meio da onda", spreading(frames), describe(frames));
check("color pelo terminal: no fim da onda não sobra ponto aceso na cor antiga", frames.at(-1).old === 0, describe(frames.slice(-3)));
check("o efeito ficou rose", (await effectColor()) === "#f290b4");

await lightMargin();
frames = sample({ origin: terminalCenter, from: "#f290b4", to: auto, ms: 400 });
await page.evaluate(async () => (await import("/js/core/appearance.js")).setColor("auto"));
frames = await frames;
check("sem origem, a cor troca na hora, sem onda", frames.slice(3).every((frame) => frame.old === 0) && frames.at(-1).fresh > 0, describe(frames));

await lightMargin();
frames = sample({ origin: terminalCenter, from: auto, to: auto, ms: 1400, waitColor: false });
await terminal(page, "bg speed 2");
frames = await frames;
const lit = frames.map((frame) => frame.old + frame.fresh);
check("bg sem cor pelo terminal: só o anel de luz passa", Math.max(...lit) > lit[0] * 2.5, lit.join(" "));
await terminal(page, "bg speed reset");

await page.keyboard.press("Escape");
await lightMargin();
await page.locator(".settings-toggle").filter({ visible: true }).first().click();
await page.waitForTimeout(300);
const colorButton = await centerOf("#settings-color");
frames = sample({ origin: colorButton, from: auto, to: "#f290b4", ms: 1100 });
await pick(page, "color", "rose");
frames = await frames;
check("cor pelo menu: a onda sai do seletor de cor", spreading(frames), describe(frames));
await page.evaluate(() => document.getElementById("site-settings").hidePopover());

await terminal(page, "color reset");
await page.waitForTimeout(1000);
await installFun(page);
const green = "#5fd38a";
await lightMargin();
frames = sample({ origin: terminalCenter, from: auto, to: green, ms: 1100 });
await terminal(page, "matrix");
frames = await frames;
check("matrix: a onda verde sai do terminal", spreading(frames), describe(frames));
check("matrix: no fim da onda o fundo é todo verde", frames.at(-1).old === 0, describe(frames.slice(-3)));
check("matrix: o efeito ficou verde", (await effectColor()) === green);

frames = sample({ origin: terminalCenter, from: green, to: auto, ms: 1100 });
await terminal(page, "matrix off");
frames = await frames;
check("matrix off: a onda desfaz o verde a partir do terminal", spreading(frames), describe(frames));

noProblems("sem erros no console", problems);
summary();
await browser.close();
