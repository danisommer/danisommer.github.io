import { chromium, openPage, reload, terminal, installFun, check, noProblems, summary } from "../lib.mjs";
const browser = await chromium.launch();
const { page, problems } = await openPage(browser);
await installFun(page);
const vim = async (keys) => {
  await terminal(page, "vim");
  await page.waitForSelector(".vim-panel:not([hidden])");
  await page.keyboard.press("i"); await page.keyboard.type(keys); await page.keyboard.press("Escape");
};
const command = async (name) => { await page.keyboard.press(":"); await page.keyboard.type(name); await page.keyboard.press("Enter"); };
await vim("abc"); await command("wq");
await vim("XYZ"); await command("q!");
await reload(page);
await terminal(page, "vim"); await page.waitForSelector(".vim-panel:not([hidden])");
const value = await page.evaluate(() => document.querySelector(".vim-buffer").value);
check(":wq persiste e :q! descarta", value === "abc", JSON.stringify(value));
noProblems("smoke8", problems);
summary();
await browser.close();
