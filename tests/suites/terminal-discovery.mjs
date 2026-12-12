import { chromium, openPage, reload, terminal, installFun, check, noProblems, summary } from "../lib.mjs";
const browser = await chromium.launch();
const { page, problems } = await openPage(browser);
const input = page.locator(".palette-line .palette-input");
const asides = () => page.locator(".palette-output .palette-aside").allTextContents();
const suggestions = async (text) => {
  await input.fill(text);
  return page.locator("#palette-options li").count();
};
const runUntil = async (count) => {
  const ran = await page.evaluate(() => document.querySelectorAll(".palette-output .palette-echo").length);
  for (let index = ran; index < count; index += 1) await terminal(page, "whoami");
};

const listed = await terminal(page, "ls");
check("ls lista os arquivos", listed.includes("cv  skills/"), listed.join(" | "));
check("ls -a mostra o .fun", (await terminal(page, "ls -a")).includes(".  ..  .fun  cv  skills/"));
let control = await terminal(page, "cat .fun");
check("cat .fun mostra a ficha do pacote", control.includes("Package: fun") && control.includes("Status: deinstall ok not-installed"), control.join(" | "));
check("a descrição do pacote é traduzida", control.includes("Description: o que este terminal faz quando ninguém está olhando."));
check("ls com outra opção continua dando erro", (await terminal(page, "ls -x")).some((line) => line.includes("cannot access '-x'")));
check("ls -a não aparece no autocompletar", (await suggestions("ls -")) === 0);
check("cat .fun não aparece no autocompletar", (await suggestions("cat .")) === 0);
await input.fill("");

await terminal(page, "foo");
check("antes do 10º comando, comando desconhecido não tem dica", (await asides()).length === 0);
await runUntil(9);
const tenth = await terminal(page, "bar");
check("no 10º comando, o desconhecido ganha a dica do ls", (await asides()).join() === "psst: nem todo arquivo aparece num ls simples.", tenth.join(" | "));
check("a dica é discreta, não é erro", await page.locator(".palette-output .palette-aside").evaluate((line) => !line.classList.contains("is-error")));
await terminal(page, "baz");
check("só uma dica por visita", (await asides()).length === 1);

await reload(page);
await terminal(page, "qux");
check("a contagem recomeça na visita seguinte", (await asides()).length === 0);
await installFun(page);
control = await terminal(page, "cat .fun");
check("com o fun, o .fun aparece instalado", control.includes("Status: install ok installed"), control.join(" | "));
check("o .fun continua no ls -a", (await terminal(page, "ls -a")).includes(".  ..  .fun  cv  skills/"));
await runUntil(9);
await terminal(page, "quux");
check("com o fun e o Matrix bloqueado, a dica aponta para o Matrix", (await asides()).join() === "psst: siga o coelho branco.");

await terminal(page, "matrix");
await terminal(page, "matrix off");
await reload(page);
await runUntil(9);
await terminal(page, "corge");
check("com tudo liberado, não há dica", (await asides()).length === 0);
noProblems("dicas", problems);

const fresh = await openPage(browser);
const glitch = fresh.page;
const seen = () => glitch.evaluate(() => localStorage.getItem("portfolio-help-seen"));
const scrambled = () => glitch.evaluate(async () => {
  let most = 0;
  for (let round = 0; round < 40; round += 1) {
    const text = [...document.querySelectorAll(".palette-output .is-corrupted")].at(-1).textContent;
    most = Math.max(most, [..."matrix"].filter((char, index) => text[index] !== char).length);
    await new Promise((resolve) => setTimeout(resolve, 70));
  }
  return most;
});

await terminal(glitch, "help");
check("o help aberto é contado", (await seen()) === "1");
const early = await scrambled();
check("na primeira vez, o matrix do help embaralha várias letras", early >= 2, String(early));
for (let index = 0; index < 4; index += 1) await terminal(glitch, "help");
check("cinco helps contados", (await seen()) === "5");
const late = await scrambled();
check("no quinto help, só uma letra embaralha por vez", late <= 1, String(late));
await terminal(glitch, "help");
check("a contagem para em 5", (await seen()) === "5");
await reload(glitch);
await terminal(glitch, "help");
const kept = await scrambled();
check("a clareza fica salva entre visitas", (await seen()) === "5" && kept <= 1, `${await seen()} ${kept}`);
noProblems("help", fresh.problems);

summary();
await browser.close();
