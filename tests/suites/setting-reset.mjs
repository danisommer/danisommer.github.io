import { chromium, openPage, terminal, installFun, check, noProblems, summary } from "../lib.mjs";
const browser = await chromium.launch();
const { page, problems } = await openPage(browser);
const params = () => page.evaluate(() => JSON.parse(localStorage.getItem("portfolio-background") ?? "null"));
const status = () => page.evaluate(() => document.querySelector("[data-notice-status]").textContent);
const resetVisible = (name) => page.evaluate((n) => !document.querySelector(`[data-reset="${n}"]`).hidden, name);

check("guia do speed mostra reset", (await terminal(page, "bg speed")).at(-1).startsWith("bg speed <0.25–4 | reset>"), (await terminal(page, "bg speed")).at(-1));
await terminal(page, "bg speed 2");
check("↺ do menu aparece após bg speed 2", await resetVisible("speed"));
const out = await terminal(page, "bg speed reset");
check("bg speed reset mostra o status", out.some((l) => /speed/i.test(l) && /\b1\b/.test(l)), out.slice(-4).join(" / "));
check("↺ do menu some após o reset", !(await resetVisible("speed")));
check("de novo: já está no padrão", (await terminal(page, "bg speed reset")).at(-1) === "Velocidade já está no padrão.");
check("bg opacity reset já no padrão", (await terminal(page, "bg opacity reset")).at(-1) === "Opacidade já está no padrão.");
check("bg effect reset já no padrão", (await terminal(page, "bg effect reset")).at(-1) === "Efeito já está no padrão.");
check("bg reset geral continua igual", (await terminal(page, "bg reset")).at(-1) === "Cor e fundo já estão no padrão.");
check("bg foo reset falha", (await terminal(page, "bg foo reset")).at(-1).startsWith("bg mostra os valores atuais"));
check("bg speed reset extra falha sem mexer", !(await terminal(page, "bg speed reset x")).at(-1).includes("padrão.") );

const root = () => page.evaluate(() => document.documentElement.dataset.color);
await terminal(page, "color rose");
check("↺ da cor aparece após color rose", await resetVisible("color"));
const colorOut = await terminal(page, "color reset");
check("color reset volta para a automática, sem saída extra", (await root()) === "auto" && colorOut.length === 1, JSON.stringify(colorOut));
check("↺ da cor some após color reset", !(await resetVisible("color")));
check("color reset de novo: já está no padrão", (await terminal(page, "color reset")).at(-1) === "Cor já está no padrão.");
check("color reset com argumento sobrando é erro", (await terminal(page, "color reset x")).at(-1).endsWith("| reset>"));

await page.locator(".palette-line .palette-input").fill("bg speed re");
await page.waitForTimeout(100);
const options = await page.evaluate(() => [...document.querySelectorAll("#palette-options li")].map((li) => li.textContent));
check("autocomplete sugere bg speed reset", options.some((o) => o.includes("bg speed reset")), options.join(" | "));
await page.locator(".palette-line .palette-input").fill("");

await installFun(page);
await terminal(page, "bg effect focus");
await terminal(page, "matrix");
await page.waitForTimeout(600);
await terminal(page, "bg effect reset");
await page.waitForTimeout(300);
check("bg effect reset sai do modo Matrix com aviso", (await status()) === "Efeito alterado para Lava Lamps. Modo Matrix desativado.", await status());

await page.keyboard.press("Escape");
await page.locator(".settings-toggle").filter({ visible: true }).first().click();
await page.locator("#settings-size-value").fill("1.2");
await page.locator("#settings-size-value").press("Enter");
await page.locator("#settings-size-value").dispatchEvent("change");
check("rótulo do ↺ do efeito", (await page.evaluate(() => document.querySelector('[data-reset="effect"]').getAttribute("aria-label"))) === "Efeito: restaurar o padrão");
await page.locator('[data-reset="size"]').click();
check("↺ do menu ainda restaura o tamanho", (await page.evaluate(() => document.getElementById("settings-size-value").value)) === "1");
noProblems("sem erros no console", problems);
summary();
await browser.close();
