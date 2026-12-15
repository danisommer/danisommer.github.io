import { chromium, openPage, terminal, check, noProblems, summary, menuOptions, menuCurrent, pick, marginPoint, missingDots } from "../lib.mjs";

const EFFECTS = { galton: "Galton Board", sort: "Sorting Algorithms" };
const saved = (effect, opacity = 1) => ({ "portfolio-background": JSON.stringify({ effect, speed: 1, size: 1, opacity }) });

const litCount = (page, id) =>
  page.evaluate((id) => {
    const canvas = document.querySelector(`section#${id} > .dot-field canvas`);
    const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
    let lit = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] >= 130) lit += 1;
    return lit;
  }, id);
const picture = (page, id) => page.evaluate((id) => document.querySelector(`section#${id} > .dot-field canvas`).toDataURL(), id);
const changes = async (page, id, ms) => {
  const before = await picture(page, id);
  await page.waitForTimeout(ms);
  return before !== (await picture(page, id));
};

const browser = await chromium.launch();

{
  const { page, problems, context } = await openPage(browser);
  check("o padrão continua Lava Lamps", (await terminal(page, "bg")).at(-1).startsWith("effect lava"));
  await page.keyboard.press("Escape");
  await page.locator(".settings-toggle").filter({ visible: true }).first().click();
  for (const [effect, name] of Object.entries(EFFECTS)) {
    check(`${name} no menu, desbloqueado`, (await menuOptions(page, "effect")).split(",").includes(`${effect}:${name}`), await menuOptions(page, "effect"));
    await pick(page, "effect", effect);
    check(`menu troca para ${name}`, (await menuCurrent(page, "effect")) === effect);
  }
  await page.evaluate(() => document.getElementById("site-settings").hidePopover());
  for (const [effect, name] of Object.entries(EFFECTS)) {
    await terminal(page, "bg effect lava");
    const lines = await terminal(page, `bg effect ${effect}`);
    check(`terminal troca para ${name}`, lines.at(-1).startsWith(`effect ${effect}`), lines.at(-1));
  }
  await page.keyboard.press("Escape");
  noProblems("escolha", problems);
  await context.close();
}

for (const [effect, name] of Object.entries(EFFECTS)) {
  const { page, problems, context } = await openPage(browser, { storage: saved(effect) });
  await page.mouse.move(1365, 767);
  await page.waitForTimeout(3000);
  check(`${name}: continua depois de recarregar`, (await terminal(page, "bg")).at(-1).startsWith(`effect ${effect}`));
  await page.keyboard.press("Escape");
  check(`${name}: acende pontos no topo`, (await litCount(page, "home")) > 20, `pixels: ${await litCount(page, "home")}`);
  check(`${name}: anima`, await changes(page, "home", 600));

  for (const id of ["experience", "projects", "contact"]) {
    await page.evaluate((id) => {
      const box = document.getElementById(id).getBoundingClientRect();
      window.scrollTo({ top: window.scrollY + box.top + box.height / 2 - innerHeight / 2, behavior: "instant" });
    }, id);
    await page.waitForTimeout(1200);
    const lit = await litCount(page, id);
    check(`${name}: acende no meio de ${id}`, lit > 20, `pixels: ${lit}`);
    check(`${name}: grid íntegro em ${id}`, (await missingDots(page)) === 0);
  }

  const { x, y } = await marginPoint(page, "contact");
  for (let click = 0; click < 12; click += 1) {
    await page.mouse.click(x, y);
    await page.waitForTimeout(90);
  }
  await page.mouse.move(1365, 2);
  check(`${name}: continua animando depois de cliques seguidos`, await changes(page, "contact", 600));

  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.waitForTimeout(1500);
  check(`${name}: acende depois de estreitar a janela`, (await litCount(page, "home")) > 10, `pixels: ${await litCount(page, "home")}`);
  check(`${name}: grid íntegro no celular`, (await missingDots(page)) === 0);

  await terminal(page, "bg opacity 0");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(1500);
  check(`${name}: opacidade 0 apaga`, (await litCount(page, "home")) === 0, `pixels: ${await litCount(page, "home")}`);
  noProblems(name, problems);
  await context.close();
}

{
  const { page, problems, context } = await openPage(browser, { storage: saved("galton") });
  await page.mouse.move(1365, 2);
  await page.evaluate(() => {
    const home = document.getElementById("home");
    const hold = parseFloat(home.style.getPropertyValue("--window-hold"));
    window.scrollBy({ top: home.getBoundingClientRect().bottom - hold - innerHeight, behavior: "instant" });
  });
  let best = 0;
  for (let waited = 0; waited < 12000 && best < 10; waited += 500) {
    await page.waitForTimeout(500);
    best = Math.max(best, await page.evaluate(() => {
      const canvas = document.querySelector("section#home > .dot-field canvas");
      const box = canvas.getBoundingClientRect();
      const bottom = Math.round(innerHeight - box.top);
      const { data } = canvas.getContext("2d").getImageData(0, bottom - 44, canvas.width, 44);
      let lit = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] >= 130) lit += 1;
      return lit;
    }));
  }
  check("Galton Board: o histograma aparece no pé da tela quando a seção para", best >= 10, `pixels: ${best}`);
  noProblems("fim da seção", problems);
  await context.close();
}

for (const [effect, name] of Object.entries(EFFECTS)) {
  const { page, problems, context } = await openPage(browser, { storage: saved(effect), reducedMotion: "reduce" });
  await page.waitForTimeout(600);
  check(`${name}: movimento reduzido mostra a cena`, (await litCount(page, "home")) > 20);
  check(`${name}: movimento reduzido deixa a cena parada`, !(await changes(page, "home", 800)));
  noProblems(`${name} com movimento reduzido`, problems);
  await context.close();
}

{
  const { page, context } = await openPage(browser);
  const results = await page.evaluate(async () => {
    const { ALGORITHMS } = await import("./js/core/sorting-algorithms.js");
    const inputs = [[], [1], [2, 1], [3, 3, 1, 2, 2], Array.from({ length: 90 }, () => Math.random())];
    return Object.entries(ALGORITHMS).map(([name, sort]) => {
      const right = inputs.every((input) => {
        const values = [...input];
        const played = [...input];
        for (const { places, left } of sort(values)) places.forEach((place, index) => (played[place] = left[index]));
        const expected = JSON.stringify([...input].sort((a, b) => a - b));
        return JSON.stringify(values) === expected && JSON.stringify(played) === expected;
      });
      return { name, right };
    });
  });
  for (const { name, right } of results) check(`${name} ordena, e a animação termina na mesma ordem`, right);

  const kept = await page.evaluate(async () => {
    const { createSortingAlgorithms } = await import("./js/core/sorting-algorithms.js");
    const stage = createSortingAlgorithms(40, 32);
    const advance = (seconds) => { for (let left = seconds; left > 0; left -= 1 / 30) stage.step(1 / 30); };
    const lengths = () => {
      const counts = Array(32).fill(0);
      stage.paint({ put: (column, row) => { counts[row] += 1; } });
      return counts;
    };
    for (let click = 0; click < 12; click += 1) { advance(3.7); stage.tap(0, 0); }
    advance(0.9 + 10 + 1.5);
    const bars = lengths();
    return { sorted: bars.every((length, index) => index === 0 || length >= bars[index - 1]), distinct: new Set(bars).size };
  });
  check("cliques no meio da ordenação não perdem barras", kept.sorted && kept.distinct >= 20, JSON.stringify(kept));

  const board = await page.evaluate(async () => {
    const { createGaltonBoard } = await import("./js/core/galton-board.js");
    return [[17, 47], [17, 298], [46, 27], [62, 27], [62, 186], [87, 197]].map(([columns, rows]) => {
      const stage = createGaltonBoard(columns, rows);
      let lowest = 0;
      let outside = 0;
      for (let frame = 0; frame < 30 * 40; frame += 1) {
        if (frame % 45 === 0) stage.tap(Math.floor(Math.random() * columns), Math.floor(Math.random() * rows));
        stage.step(1 / 30);
        stage.paint({
          put: (column, row) => { if (column < 0 || column >= columns || row < 0 || row >= rows || !Number.isInteger(column) || !Number.isInteger(row)) outside += 1; else lowest = Math.max(lowest, row); },
          glow: (x, y) => { if (!(x >= 0 && x < columns && y >= -1 && y <= rows)) outside += 1; },
        });
      }
      return { size: `${columns}x${rows}`, outside, lowest: lowest === rows - 1 };
    });
  });
  check("a tábua cabe na camada em qualquer tamanho", board.every(({ outside, lowest }) => outside === 0 && lowest), JSON.stringify(board));
  await context.close();
}

await browser.close();
summary();
