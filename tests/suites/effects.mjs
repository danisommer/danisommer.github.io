import { chromium, openPage, reload, terminal, installFun, check, noProblems, summary , menuOptions, menuCurrent, pick, missingDots, hoverMargin } from "../lib.mjs";


const litCount = (selector) => {
  const canvas = document.querySelector(selector);
  const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
  let lit = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] >= 170) lit += 1;
  return lit;
};
const heroLit = (page) => page.evaluate(litCount, "section#home > .dot-field canvas");
const maxLit = async (page, ms) => {
  let best = 0;
  for (let waited = 0; waited < ms; waited += 250) {
    await page.waitForTimeout(250);
    best = Math.max(best, await heroLit(page));
  }
  return best;
};

const browser = await chromium.launch();
{
  const { page, problems, context } = await openPage(browser, { storage: { "portfolio-background": JSON.stringify({ effect: "lava", speed: 2, size: 1, opacity: 1 }) } });
  let lines = await terminal(page, "bg");
  check("bg mostra effect no lugar de mode", lines.at(-1) === "effect lava · speed 2 · size 1 · opacity 1", lines.at(-1));
  lines = await terminal(page, "bg effect focus");
  check("bg effect focus troca o efeito e mantém os parâmetros", lines.at(-1) === "effect focus · speed 2 · size 1 · opacity 1", lines.at(-1));
  await page.keyboard.press("Escape");
  const focusLit = await maxLit(page, 4000);
  check("focos acendem pontos sozinhos, sem cursor", focusLit > 20, `pixels acesos: ${focusLit}`);
  lines = await terminal(page, "bg effect focus");
  check("selecionar o efeito atual avisa", lines.at(-1) === 'O efeito "Focos" já está selecionado.', lines.at(-1));
  lines = await terminal(page, "bg effect");
  check("bg effect sem valor mostra as opções", lines.at(-1).startsWith("bg effect <lava | focus | galton | sort | rain | reset>"), lines.at(-1));
  lines = await terminal(page, "bg mode lava");
  check("bg mode deixou de existir", lines.at(-1).startsWith("bg mostra os valores atuais"), lines.at(-1));
  lines = await terminal(page, "bg effect rain");
  check("Matrix Rain continua bloqueado sem o pacote", lines.at(-1) === "Acesso negado. Comece com apt install fun.", lines.at(-1));
  await terminal(page, "bg opacity 0");
  lines = await terminal(page, "bg effect lava");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(1500);
  const darkAtZero = await heroLit(page);
  await hoverMargin(page, "home");
  await page.waitForTimeout(800);
  const cursorAtZero = await heroLit(page);
  check("opacidade 0 apaga o efeito, mas o halo do cursor continua", darkAtZero === 0 && cursorAtZero > 0, `sem cursor ${darkAtZero}, com cursor ${cursorAtZero}`);
  for (let round = 0; round < 8; round += 1) {
    await page.mouse.click(300 + round * 80, 560);
    await page.waitForTimeout(120);
  }
  await page.mouse.move(1365, 767);
  await page.waitForTimeout(400);
  check("grid íntegro com opacidade 0 e cliques", (await missingDots(page)) === 0);
  await terminal(page, "bg opacity 1");

  await page.keyboard.press("Escape");
  await page.locator(".settings-toggle").filter({ visible: true }).first().click();
  const before = (await menuOptions(page, "effect"));
  check("menu: todos os efeitos, só o Matrix Rain bloqueado", before === "lava:Lava Lamps,focus:Focos,galton:Galton Board,sort:Sorting Algorithms,rain:Matrix Rain (bloqueado):off", before);
  await pick(page, "effect", "focus");
  check("menu troca para Focos", (await terminal(page, "bg")).at(-1).startsWith("effect focus"));
  await page.keyboard.press("Escape");
  await page.evaluate(() => document.getElementById("site-settings").hidePopover());

  await installFun(page);
  await terminal(page, "matrix");
  await terminal(page, "matrix off");
  await page.keyboard.press("Escape");
  const after = (await menuOptions(page, "effect"));
  check("menu: Matrix Rain liberado depois do pacote", after === "lava:Lava Lamps,focus:Focos,galton:Galton Board,sort:Sorting Algorithms,rain:Matrix Rain", after);
  await terminal(page, "bg effect rain");
  await terminal(page, "bg speed 1");
  await page.keyboard.press("Escape");
  await page.mouse.move(640, 330);
  await page.waitForTimeout(1500);
  await terminal(page, "bg opacity 0.3");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(1200);
  await terminal(page, "bg opacity 1");
  await terminal(page, "lang en");
  await page.waitForTimeout(1200);
  const english = (await menuOptions(page, "effect")).split(",").map((entry) => entry.split(":")[1]).join();
  check("menu em inglês", english === "Lava Lamps,Focus,Galton Board,Sorting Algorithms,Matrix Rain", english);
  lines = await terminal(page, "bg effect rain");
  check("aviso de efeito já selecionado em inglês", lines.at(-1) === 'The "Matrix Rain" effect is already selected.', lines.at(-1));
  await terminal(page, "lang pt");
  await terminal(page, "bg effect focus");
  await reload(page);
  lines = await terminal(page, "bg");
  check("após recarregar: Focos com os parâmetros", lines.at(-1) === "effect focus · speed 1 · size 1 · opacity 1", lines.at(-1));
  await page.waitForTimeout(800);
  const overlayLit = await page.evaluate(() => {
    const canvas = document.querySelector("dialog.palette .dot-field canvas");
    const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    let lit = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] >= 60) lit += 1;
    return lit;
  });
  check("o fundo do terminal continua com seus focos", overlayLit > 0, `pixels: ${overlayLit}`);
  await page.keyboard.press("Escape");
  for (const effect of ["lava", "rain", "focus", "galton", "sort", "lava"]) {
    await terminal(page, `bg effect ${effect}`);
    await page.keyboard.press("Escape");
    await page.mouse.click(400 + Math.random() * 500, 560);
    await page.waitForTimeout(250);
  }
  await page.mouse.move(1365, 767);
  await page.waitForTimeout(400);
  check("grid íntegro depois de alternar os efeitos", (await missingDots(page)) === 0);
  noProblems("etapa 5", problems);
  await context.close();
}
{
  const { page, problems, context } = await openPage(browser, { storage: { "portfolio-background": JSON.stringify({ effect: "rain", speed: 1, size: 1, opacity: 1 }) } });
  check("chuva salva sem o pacote vira Lava Lamps", (await terminal(page, "bg")).at(-1).startsWith("effect lava"));
  noProblems("chuva salva", problems);
  await context.close();
}
await browser.close();
summary();
