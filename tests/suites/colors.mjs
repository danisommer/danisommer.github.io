import { chromium, BASE, openPage, reload, terminal, installFun, check, noProblems, summary , menuOptions, menuCurrent, pick, missingDots } from "../lib.mjs";

const COLORS = ["auto", "amber", "green", "blue", "violet", "rose"];
const THEMES = ["dark", "light"];

const audit = () => {
  const parse = (value) => {
    const match = /rgba?\(([^)]+)\)/.exec(value);
    if (!match) return null;
    const [r, g, b, a = 1] = match[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    return [r, g, b, a];
  };
  const lum = ([r, g, b]) => {
    const f = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const ratio = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  const backdrop = (element) => {
    const layers = [];
    for (let node = element; node; node = node.parentElement) {
      const color = parse(getComputedStyle(node).backgroundColor);
      if (color && color[3] > 0) {
        layers.push(color);
        if (color[3] >= 1) break;
      }
    }
    let base = null;
    for (const layer of layers.reverse()) base = base ? layer.slice(0, 3).map((c, i) => c * layer[3] + base[i] * (1 - layer[3])) : layer.slice(0, 3);
    return base;
  };
  const opaque = (element) => {
    for (let node = element; node; node = node.parentElement) if (Number(getComputedStyle(node).opacity) < 1) return false;
    return true;
  };
  const name = (element) => element.tagName.toLowerCase() + (element.id ? "#" + element.id : "") + [...element.classList].slice(0, 2).map((c) => "." + c).join("");
  const probe = document.createElement("span");
  document.body.append(probe);
  const token = (variable) => {
    probe.style.color = `var(${variable})`;
    return getComputedStyle(probe).color;
  };
  const accent = { text: token("--color-accent-text"), mark: token("--color-accent-mark"), fill: token("--color-accent") };
  probe.remove();
  const accentValues = new Set(Object.values(accent));
  const results = [];
  for (const element of document.querySelectorAll("body *")) {
    if (!element.getClientRects().length || element.closest(".decode-layer, .dot-field")) continue;
    const style = getComputedStyle(element);
    if (style.visibility !== "visible" || !opaque(element)) continue;
    const ownText = [...element.childNodes].some((node) => node.nodeType === 3 && node.data.trim());
    if (ownText && accentValues.has(style.color)) {
      const bg = backdrop(element);
      if (bg) results.push({ kind: style.color === accent.text ? "text" : "text-in-mark-color", where: name(element), ratio: ratio(parse(style.color), bg), min: 4.5 });
    }
    if (style.backgroundColor === accent.fill && ownText) {
      results.push({ kind: "text-on-fill", where: name(element), ratio: ratio(parse(style.color), parse(style.backgroundColor)), min: 4.5 });
    } else if (accentValues.has(style.backgroundColor) && !ownText) {
      const bg = backdrop(element.parentElement);
      if (bg) results.push({ kind: "mark", where: name(element), ratio: ratio(parse(style.backgroundColor), bg), min: 3 });
    }
    for (const pseudo of ["::before", "::after"]) {
      const pseudoStyle = getComputedStyle(element, pseudo);
      if (pseudoStyle.content === "none" || !accentValues.has(pseudoStyle.backgroundColor)) continue;
      const bg = backdrop(element);
      if (bg) results.push({ kind: "mark", where: name(element) + pseudo, ratio: ratio(parse(pseudoStyle.backgroundColor), bg), min: 3 });
    }
  }
  return { accent, results };
};

const litPixels = ({ selector, minAlpha }) => {
  const hex = (value) => [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16));
  const canvas = document.querySelector(selector);
  const host = canvas.closest(".dot-field").parentElement;
  const style = getComputedStyle(host);
  const text = hex(style.getPropertyValue("--color-text").trim());
  const effect = hex(style.getPropertyValue("--color-effect").trim());
  const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
  const span = effect.map((c, i) => c - text[i]);
  const length = Math.hypot(...span);
  let lit = 0, maxT = 0, maxOff = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < minAlpha) continue;
    lit += 1;
    const pixel = [data[i], data[i + 1], data[i + 2]];
    if (length < 1) {
      maxOff = Math.max(maxOff, Math.hypot(...pixel.map((c, k) => c - text[k])));
      continue;
    }
    const t = Math.max(0, Math.min(1, pixel.reduce((sum, c, k) => sum + (c - text[k]) * span[k], 0) / (length * length)));
    maxT = Math.max(maxT, t);
    maxOff = Math.max(maxOff, Math.hypot(...pixel.map((c, k) => c - (text[k] + span[k] * t))));
  }
  return { lit, maxT, maxOff, text: style.getPropertyValue("--color-text").trim(), effect: style.getPropertyValue("--color-effect").trim() };
};

const browser = await chromium.launch();

{
  const { page, problems, context } = await openPage(browser, { reducedMotion: "reduce" });
  const store = (call) => page.evaluate(async (code) => {
    const module = await import("/js/core/appearance.js");
    return new Function("m", `return m.${code}`)(module);
  }, call);
  await page.evaluate(() => window.scrollTo(0, 0));
  let worst = { text: Infinity, mark: Infinity, fill: Infinity };
  let failures = [];
  let misuse = [];
  for (const theme of THEMES) {
    await store(`setTheme("${theme}")`);
    for (const color of COLORS) {
      await store(`setColor("${color}")`);
      await page.waitForTimeout(60);
      const root = await page.evaluate(() => ({ theme: document.documentElement.dataset.theme, color: document.documentElement.dataset.color }));
      if (root.theme !== theme || root.color !== color) failures.push(`raiz ${JSON.stringify(root)} ≠ ${theme}/${color}`);
      const { accent, results } = await page.evaluate(audit);
      for (const item of results) {
        if (item.kind === "text-in-mark-color") misuse.push(`${theme}/${color} ${item.where} ${item.ratio.toFixed(2)}`);
        const key = item.kind === "text-on-fill" ? "fill" : item.kind === "mark" ? "mark" : "text";
        worst[key] = Math.min(worst[key], item.ratio);
        if (item.ratio < item.min) failures.push(`${theme}/${color} ${item.kind} ${item.where} ${item.ratio.toFixed(2)} < ${item.min}`);
      }
      const counts = results.reduce((acc, item) => ({ ...acc, [item.kind]: (acc[item.kind] ?? 0) + 1 }), {});
      console.log(`      ${theme.padEnd(5)} ${color.padEnd(6)} text ${accent.text} · mark ${accent.mark} · fill ${accent.fill} · elementos ${JSON.stringify(counts)}`);
    }
  }
  check("contraste AA em todos os elementos com a cor de destaque (12 combinações)", failures.length === 0, failures.slice(0, 12).join(" | "));
  console.log(`      piores razões medidas: texto ${worst.text.toFixed(2)} · marcas ${worst.mark.toFixed(2)} · texto sobre preenchimento ${worst.fill.toFixed(2)}`);
  check("nenhum texto pintado com o token de marca ou de preenchimento", misuse.length === 0, misuse.slice(0, 8).join(" | "));

  await store(`setTheme("dark")`);
  await store(`setColor("blue")`);
  const hero = await page.evaluate(() => getComputedStyle(document.querySelector(".hero")).getPropertyValue("--color-accent-text").trim());
  check("o topo escuro segue a cor escolhida (sem âmbar fixo)", hero === "#7eaef7", hero);
  await page.waitForTimeout(100);
  await store(`setTheme("light")`);
  await store(`setColor("rose")`);
  await page.waitForTimeout(100);
  await page.evaluate(() => document.querySelector("#projects").scrollIntoView());
  await page.waitForTimeout(300);
  await store(`setColor("green")`);
  await page.waitForTimeout(100);
  noProblems("auditoria de contraste", problems);
  await context.close();
}

{
  const { page, problems, context } = await openPage(browser);
  const stored = () => page.evaluate(() => ({ theme: localStorage.getItem("theme"), color: localStorage.getItem("portfolio-color"), background: localStorage.getItem("portfolio-background") }));
  const root = () => page.evaluate(() => document.documentElement.dataset.color);
  const setAppearance = (name, value) => page.evaluate(async ([setter, argument]) => (await import("/js/core/appearance.js"))[setter](argument), [name, value]);

  for (const theme of THEMES) {
    await setAppearance("setTheme", theme);
    await page.waitForTimeout(900);
    for (const color of COLORS) {
      await setAppearance("setColor", color);
      await page.mouse.move(640, 380);
      await page.mouse.move(700, 400, { steps: 4 });
      await page.waitForTimeout(700);
      const lit = await page.evaluate(litPixels, { selector: "section#home > .dot-field canvas", minAlpha: 170 });
      const ok = color === "auto" ? lit.maxOff <= 12 : lit.maxT >= 0.6 && lit.maxOff <= 14;
      check(`${theme}/${color}: pontos acesos do topo na cor do efeito (${lit.effect}, t máx ${lit.maxT.toFixed(2)}, desvio ${lit.maxOff.toFixed(1)})`, lit.lit > 0 && ok, JSON.stringify(lit));
    }
  }
  await page.evaluate(async () => {
    const module = await import("/js/core/appearance.js");
    module.setTheme("light");
    module.setColor("violet");
  });
  await page.waitForTimeout(1000);
  const raced = await page.evaluate(() => ({ ...document.documentElement.dataset }));
  check("tema e cor trocados em sequência: a transição do tema não volta a cor antiga", raced.theme === "light" && raced.color === "violet", JSON.stringify(raced));
  await setAppearance("setTheme", "dark");
  await setAppearance("setColor", "auto");
  await page.mouse.move(1365, 767);
  await page.waitForTimeout(900);

  let lines = await terminal(page, "color");
  check("color sem argumento mostra a atual e as opções", lines[1] === "color auto" && lines[2] === "color <auto | amber | green | blue | violet | rose | reset>", JSON.stringify(lines));
  lines = await terminal(page, "color blue");
  check("color blue troca a cor sem saída extra", lines.length === 1 && (await root()) === "blue" && (await stored()).color === "blue", JSON.stringify(lines));
  lines = await terminal(page, "color blue");
  check("color blue de novo avisa que já está selecionada", lines.at(-1) === 'A cor "Azul" já está selecionada.', lines.at(-1));
  lines = await terminal(page, "color azul");
  check("nome em português não é token do terminal", lines.at(-1) === "color <auto | amber | green | blue | violet | rose | reset>" && (await root()) === "blue", lines.at(-1));
  lines = await terminal(page, "color blue green");
  check("argumento sobrando é erro", lines.at(-1).startsWith("color <"), lines.at(-1));
  lines = await terminal(page, "theme dark");
  check("theme dark no escuro avisa que já está selecionado", lines.at(-1) === 'O tema "Escuro" já está selecionado.', lines.at(-1));
  lines = await terminal(page, "bg");
  check("bg não mostra mais a cor", lines.at(-1) === "effect lava · speed 1 · size 1 · opacity 1", lines.at(-1));
  lines = await terminal(page, "bg color blue");
  check("bg color deixou de existir", lines.at(-1) === "bg mostra os valores atuais. bg reset restaura a cor e o fundo ao padrão; bg <ajuste> reset volta só aquele ajuste. Use ponto nos valores decimais.", lines.at(-1));
  lines = await terminal(page, "help");
  check("help lista o comando color", lines.some((line) => line.startsWith("color [name]") && line.includes("troca a cor do site")), lines.find((line) => line.startsWith("color")));
  const input = page.locator(".palette-line .palette-input");
  await input.fill("color ");
  await page.waitForTimeout(60);
  const options = await page.evaluate(() => [...document.querySelectorAll("#palette-options li")].map((item) => item.textContent));
  check("autocompletar sugere as 6 cores e o reset", JSON.stringify(options) === JSON.stringify([...COLORS, "reset"].map((name) => "color " + name)), JSON.stringify(options));
  await input.fill("bg ");
  await page.waitForTimeout(60);
  const bgOptions = await page.evaluate(() => [...document.querySelectorAll("#palette-options li")].map((item) => item.textContent));
  check("autocompletar do bg sem color", !bgOptions.some((item) => item.includes("color")), JSON.stringify(bgOptions));
  await input.fill("");
  let overlay = { lit: 0, maxT: 0 };
  for (let attempt = 0; attempt < 20 && overlay.maxT < 0.4; attempt += 1) {
    await page.waitForTimeout(150);
    const sample = await page.evaluate(litPixels, { selector: "dialog.palette .dot-field canvas", minAlpha: 60 });
    if (sample.maxT >= overlay.maxT) overlay = sample;
  }
  check("o fundo de pontos do terminal também usa a cor do site", overlay.lit > 0 && overlay.maxT >= 0.4 && overlay.maxOff <= 16, JSON.stringify(overlay));
  await page.keyboard.press("Escape");

  await page.locator(".settings-toggle").filter({ visible: true }).first().click();
  const menu = { outside: await page.evaluate(() => !document.getElementById("settings-color").closest("fieldset")), value: await menuCurrent(page, "color"), labels: (await menuOptions(page, "color")).split(",") };
  check("menu: cor fora do grupo do fundo, com a atual selecionada", menu.outside && menu.value === "blue", JSON.stringify(menu));
  check("menu: rótulos das cores em português", menu.labels.join() === "auto:Automática,amber:Âmbar,green:Verde,blue:Azul,violet:Violeta,rose:Rosa", menu.labels.join());
  await pick(page, "color", "violet");
  check("menu troca a cor do site", (await root()) === "violet" && (await stored()).color === "violet");
  await page.locator("#settings-speed-value").fill("2");
  await page.locator("#settings-speed-value").press("Enter");
  await page.locator("[data-reset-preferences]").click();
  const afterReset = await stored();
  check("restaurar tudo volta a cor", (await root()) === "auto" && afterReset.color === "auto" && afterReset.background === JSON.stringify({ effect: "lava", speed: 1, size: 1, opacity: 1 }), JSON.stringify(afterReset));
  await page.evaluate(() => document.getElementById("site-settings").hidePopover());

  await terminal(page, "lang en");
  await page.waitForTimeout(1200);
  const english = (await menuOptions(page, "color")).split(",").map((entry) => entry.split(":")[1]).join();
  check("menu: rótulos das cores em inglês", english === "Automatic,Amber,Green,Blue,Violet,Rose", english);
  lines = await terminal(page, "color auto");
  check("aviso de já selecionada em inglês", lines.at(-1) === 'The "Automatic" color is already selected.', lines.at(-1));
  await terminal(page, "lang pt");
  await page.keyboard.press("Escape");

  for (const color of ["green", "auto", "rose", "amber", "blue"]) {
    await page.evaluate(async (value) => (await import("/js/core/appearance.js")).setColor(value), color);
    await page.waitForTimeout(150);
    await page.mouse.click(260 + Math.random() * 600, 520);
    await page.mouse.move(1365, 767);
    await page.waitForTimeout(150);
  }
  await page.locator("[data-theme-toggle]").filter({ visible: true }).first().click();
  await page.waitForTimeout(1000);
  await page.locator("[data-theme-toggle]").filter({ visible: true }).first().click();
  await page.waitForTimeout(1000);
  await page.waitForTimeout(300);
  check("grid íntegro depois de trocar cores, tema e clicar", (await missingDots(page)) === 0);

  await reload(page);
  check("após recarregar: cor azul na raiz e no armazenamento", (await root()) === "blue" && (await stored()).color === "blue");
  await installFun(page);
  await terminal(page, "bg mode rain");
  await page.keyboard.press("Escape");
  await page.mouse.move(700, 420);
  await page.waitForTimeout(1800);
  await terminal(page, "color auto");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(1500);
  await terminal(page, "bg reset");
  noProblems("terminal, menu e persistência", problems);
  await context.close();
}

for (const [saved, expected] of [["blue", "blue"], ["pink", "auto"], ["#2e72b2", "auto"]]) {
  const { page, problems, context } = await openPage(browser, { storage: { "portfolio-color": saved } });
  const state = await page.evaluate(() => ({ color: document.documentElement.dataset.color, accent: getComputedStyle(document.documentElement).getPropertyValue("--color-accent-text").trim() }));
  check(`cor salva "${saved}" vira "${expected}"`, state.color === expected && state.accent === (expected === "blue" ? "#7eaef7" : "#f2b14c"), JSON.stringify(state));
  noProblems(`cor salva ${saved}`, problems);
  await context.close();
}

{
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, colorScheme: "dark" });
  await context.addInitScript(() => localStorage.setItem("portfolio-color", "rose"));
  const page = await context.newPage();
  await page.route("**/js/main.js", (route) => route.abort());
  await page.goto(BASE);
  const state = await page.evaluate(() => ({ color: document.documentElement.dataset.color, accent: getComputedStyle(document.documentElement).getPropertyValue("--color-accent-text").trim() }));
  check("script do <head> aplica a cor salva antes do JavaScript do site", state.color === "rose" && state.accent === "#f290b4", JSON.stringify(state));
  await context.close();
}

await browser.close();
summary();
