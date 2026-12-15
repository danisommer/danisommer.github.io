import { chromium, openPage, reload, terminal, installFun, check, noProblems, summary, menuOptions, pick } from "../lib.mjs";
const browser = await chromium.launch();
const real = "Matrix Rain";
const diffs = (text) => [...text].filter((char, index) => char !== real[index]).length;
const sampleRain = async (page, count = 12) => {
  if (await page.evaluate(() => document.getElementById("settings-effect-list").hidden)) await page.locator("#settings-effect").click();
  const out = [];
  for (let i = 0; i < count; i += 1) { out.push(await page.evaluate(() => document.querySelector("#settings-effect-rain .is-corrupted")?.textContent ?? null)); await page.waitForTimeout(200); }
  return out;
};
const openMenu = async (page) => { await page.locator(".settings-toggle").filter({ visible: true }).first().click(); };
const closeMenu = (page) => page.evaluate(() => document.getElementById("site-settings").hidePopover());

{
  const { page, problems } = await openPage(browser);
  await openMenu(page);
  check("ordem no menu: Matrix por último", (await menuOptions(page, "effect")) === "lava:Lava Lamps,focus:Focos,galton:Galton Board,sort:Sorting Algorithms,rain:Matrix Rain (bloqueado):off", await menuOptions(page, "effect"));
  const heavy = await sampleRain(page);
  check("sem fun: shuffle forte", Math.max(...heavy.map(diffs)) >= 4, heavy.join(" | "));
  await closeMenu(page);
  check("guia do bg effect na ordem nova", (await terminal(page, "bg effect")).at(-1).startsWith("bg effect <lava | focus | galton | sort | rain | reset>"));
  await installFun(page);
  await page.keyboard.press("Escape");
  await openMenu(page);
  const light = await sampleRain(page);
  check("com fun: só uma letra embaralha", light.every((text) => diffs(text) <= 1) && light.some((text) => diffs(text) === 1), light.join(" | "));
  check("continua verde", (await page.evaluate(() => getComputedStyle(document.querySelector("#settings-effect-rain .is-corrupted")).color)) === "rgb(95, 211, 138)");
  await closeMenu(page);
  await terminal(page, "help");
  const rows = await page.evaluate(() => [...document.querySelectorAll(".palette-output p")].map((p) => p.textContent));
  const funRows = rows.slice(rows.findIndex((row) => row.startsWith("# fun")));
  check("help: remove logo após o cabeçalho e matrix por último", funRows[1].startsWith("apt remove fun") && funRows.at(-1).startsWith("matrix"), funRows.map((r) => r.slice(0, 16)).join(" / "));
  const helpSamples = [];
  for (let i = 0; i < 8; i += 1) { helpSamples.push(await page.evaluate(() => [...document.querySelectorAll(".palette-output .is-corrupted")].at(-1).textContent)); await page.waitForTimeout(200); }
  check("help: matrix com uma letra embaralhada", helpSamples.every((t) => [...t].filter((c, i) => c !== "matrix"[i]).length <= 1), helpSamples.join(" | "));

  await terminal(page, "color rose");
  await terminal(page, "bg speed 2");
  await terminal(page, "matrix");
  await page.waitForTimeout(900);
  await terminal(page, "vim");
  await page.waitForSelector(".vim-panel:not([hidden])");
  await page.keyboard.press("i"); await page.keyboard.type("nota"); await page.keyboard.press("Escape");
  await page.keyboard.press(":"); await page.keyboard.type("wq"); await page.keyboard.press("Enter");
  const stored = () => page.evaluate(() => ["portfolio-fun-installed", "portfolio-matrix", "portfolio-vim"].map((key) => localStorage.getItem(key)));
  check("antes de remover há dados do fun", (await stored()).every((value) => value !== null), JSON.stringify(await stored()));
  const out = await terminal(page, "apt remove fun");
  await page.waitForTimeout(900);
  check("apt remove responde", out.at(-1).startsWith("fun removido"), out.at(-1));
  check("armazenamento do fun apagado", (await stored()).every((value) => value === null), JSON.stringify(await stored()));
  const look = await page.evaluate(() => ({ m: document.documentElement.hasAttribute("data-matrix"), c: document.documentElement.dataset.color, bg: JSON.parse(localStorage.getItem("portfolio-background")) }));
  check("sai do modo e volta à aparência de antes", !look.m && look.c === "rose" && look.bg.effect === "lava" && look.bg.speed === 2, JSON.stringify(look));
  check("comandos do fun somem", (await terminal(page, "fortune")).join(" ").includes("can be installed"));
  check("remover de novo", (await terminal(page, "apt purge fun")).at(-2) === "Package 'fun' is not installed, so not removed");
  check("matrix volta a ser negado", (await terminal(page, "matrix")).at(-1) === "Acesso negado. Comece com apt install fun.");
  await page.keyboard.press("Escape");
  await openMenu(page);
  check("menu: rain bloqueado de novo", (await menuOptions(page, "effect")).endsWith("rain:Matrix Rain (bloqueado):off"));
  const heavyAgain = await sampleRain(page);
  check("menu: shuffle forte de novo", Math.max(...heavyAgain.map(diffs)) >= 4, heavyAgain.join(" | "));

  check("reset da cor visível fora do padrão", await page.evaluate(() => !document.querySelector('[data-reset="color"]').hidden));
  check("rótulo do reset", (await page.locator('[data-reset="speed"]').getAttribute("aria-label")) === "Velocidade: restaurar o padrão");
  await page.locator('[data-reset="color"]').click();
  const afterColor = await page.evaluate(() => ({ c: document.documentElement.dataset.color, hidden: document.querySelector('[data-reset="color"]').hidden, focus: document.activeElement.id }));
  check("reset da cor", afterColor.c === "auto" && afterColor.hidden && afterColor.focus === "settings-color", JSON.stringify(afterColor));
  await page.locator('[data-reset="speed"]').click();
  const afterSpeed = await page.evaluate(() => ({ speed: JSON.parse(localStorage.getItem("portfolio-background")).speed, hidden: [...document.querySelectorAll("[data-reset]")].every((b) => b.hidden), focus: document.activeElement.name }));
  check("reset da velocidade e todos escondidos no padrão", afterSpeed.speed === 1 && afterSpeed.hidden && afterSpeed.focus === "speed", JSON.stringify(afterSpeed));
  await pick(page, "effect", "focus");
  check("reset do efeito aparece", await page.evaluate(() => !document.querySelector('[data-reset="effect"]').hidden));
  await page.locator("[data-reset-preferences]").click();
  const notice = await page.evaluate(() => ({ text: document.querySelector("[data-notice]").textContent, status: document.querySelector("[data-notice-status]").textContent, layer: Boolean(document.querySelector("[data-notice] .decode-layer")) }));
  check("aviso decodifica ao aparecer e vai para o status", notice.layer && notice.status === "Cor e fundo restaurados ao padrão.", JSON.stringify(notice));
  await closeMenu(page);
  await terminal(page, "lang en");
  await page.waitForTimeout(100);
  const english = await page.evaluate(() => ({ text: document.querySelector("[data-notice]").textContent, layer: Boolean(document.querySelector("[data-notice] .decode-layer")) }));
  check("aviso traduz com shuffle", english.layer && english.text.startsWith("Color and background reset"), JSON.stringify(english));
  await terminal(page, "lang pt");
  await reload(page);
  check("depois de recarregar continua sem fun", (await page.evaluate(() => localStorage.getItem("portfolio-fun-installed"))) === null);
  noProblems("final", problems);
}
{
  const { page, problems } = await openPage(browser, { reducedMotion: "reduce", storage: { "portfolio-fun-installed": "true", "portfolio-matrix": JSON.stringify({ unlocked: true, active: false, saved: null }) } });
  await terminal(page, "bg effect rain");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  const glyphs = await page.evaluate(() => {
    const canvas = document.querySelector("section#home > .dot-field canvas");
    const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    let count = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 30) count += 1; return count;
  });
  check("movimento reduzido: chuva aparece na hora", glyphs > 20000, String(glyphs));
  noProblems("reduzido", problems);
}
summary();
await browser.close();
