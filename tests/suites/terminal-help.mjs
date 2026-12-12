import { chromium, openPage, terminal, installFun, check, noProblems, summary } from "../lib.mjs";
const browser = await chromium.launch();
const { page, problems } = await openPage(browser);
const input = page.locator(".palette-line .palette-input");
const runIn = (text) => page.locator(".palette-output .palette-run").filter({ hasText: text }).last();
const outputCount = () => page.locator(".palette-output > *").count();
const suggestions = () => page.evaluate(() => [...document.querySelectorAll("#palette-options li")].map((item) => item.textContent));

await terminal(page, "help");
check("cada comando do help é um botão", (await page.locator(".palette-output .palette-run").count()) >= 15);

await runIn("open <section>").click();
check("open <section> preenche só o que roda", (await input.inputValue()) === "open ", await input.inputValue());
check("o foco vai para a linha de comando", await input.evaluate((element) => document.activeElement === element));
check("as sugestões aparecem na hora", (await suggestions()).includes("open experience"), (await suggestions()).join(" | "));

const before = await outputCount();
await runIn("cat cv").click();
check("cat cv preenche o comando inteiro", (await input.inputValue()) === "cat cv", await input.inputValue());
check("clicar não executa o comando", (await outputCount()) === before);

await runIn("ls skills").click();
check("ls skills [--tag=<tech>] preenche ls skills", (await input.inputValue()) === "ls skills ", await input.inputValue());
await runIn("sudo").click();
check("sudo … preenche sudo", (await input.inputValue()) === "sudo ", await input.inputValue());

const columns = await page.evaluate(() => {
  const rows = [...document.querySelectorAll(".palette-output .palette-table")];
  return [...new Set(rows.map((row) => {
    const node = [...row.childNodes].filter((child) => child.nodeType === Node.TEXT_NODE).at(-1);
    const start = node.data.search(/\S/);
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, start + 1);
    return Math.round(range.getBoundingClientRect().left);
  }))];
});
check("as descrições continuam alinhadas numa coluna", columns.length === 1, JSON.stringify(columns));

await input.fill("");
await installFun(page);
await terminal(page, "help");
check("o cabeçalho do fun não é clicável", (await page.locator(".palette-output .palette-run").filter({ hasText: "# fun" }).count()) === 0);
await runIn("hire").click();
check("hire <nome> preenche o comando inteiro", /^hire \S+$/.test(await input.inputValue()), await input.inputValue());
await runIn("matrix").click();
check("matrix, ainda bloqueado, também vai para a linha", (await input.inputValue()) === "matrix", await input.inputValue());

noProblems("sem erros no console", problems);
summary();
await browser.close();
