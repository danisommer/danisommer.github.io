export { chromium } from "playwright";
export const BASE = process.argv[2] ?? "http://127.0.0.1:8765/";

const NOISE = [/github-activity/, /404/, /NotSupportedError/, /willReadFrequently/, /no supported source/i];

export async function openPage(browser, { storage = {}, viewport = { width: 1366, height: 768 }, reducedMotion = "no-preference", language = "pt", colorScheme = "dark" } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, reducedMotion, colorScheme });
  await context.addInitScript((entries) => {
    if (sessionStorage.getItem("seeded")) return;
    localStorage.clear();
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
    sessionStorage.setItem("seeded", "1");
  }, { language, ...storage });
  const page = await context.newPage();
  const problems = [];
  page.on("pageerror", (error) => problems.push("pageerror: " + error.message));
  page.on("console", (message) => {
    if (!["error", "warning"].includes(message.type())) return;
    if (NOISE.some((pattern) => pattern.test(message.text()))) return;
    problems.push(message.type() + ": " + message.text());
  });
  await page.goto(BASE);
  await page.waitForFunction(() => document.querySelector(".hero-name")?.textContent.length > 0);
  await page.waitForTimeout(400);
  return { context, page, problems };
}

export async function reload(page) {
  await page.reload();
  await page.waitForFunction(() => document.querySelector(".hero-name")?.textContent.length > 0);
  await page.waitForTimeout(400);
}

export async function openTerminal(page) {
  const open = await page.evaluate(() => document.querySelector("dialog.palette")?.open ?? false);
  if (open) return;
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press("Control+k");
  await page.waitForSelector("dialog.palette[open]");
}

export async function terminal(page, line) {
  await openTerminal(page);
  const before = await page.locator(".palette-output > *").count();
  const input = page.locator(".palette-line .palette-input");
  await input.fill(line);
  await input.press("Enter");
  await page.waitForTimeout(60);
  return page.evaluate((from) => [...document.querySelectorAll(".palette-output > *")].slice(from).map((line) => line.textContent), before);
}

export async function installFun(page) {
  await terminal(page, "apt install fun");
  await page.waitForFunction(() => localStorage.getItem("portfolio-fun-installed") === "true", null, { timeout: 15000 });
  await page.waitForTimeout(300);
}

let failures = 0;
export function check(name, condition, detail = "") {
  console.log(`${condition ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!condition) {
    failures += 1;
    process.exitCode = 1;
  }
}

export function noProblems(name, problems) {
  check(`${name}: sem erros nem avisos no console`, problems.length === 0, problems.join(" | "));
}

export function summary() {
  console.log(failures === 0 ? "\nTUDO OK" : `\n${failures} FALHA(S)`);
}

export function menuOptions(page, name) {
  return page.evaluate((name) => [...document.querySelectorAll(`#settings-${name}-list [role=option]`)]
    .map((option) => `${option.dataset.value}:${option.getAttribute("aria-label") ?? option.textContent}${option.getAttribute("aria-disabled") === "true" ? ":off" : ""}`)
    .join(), name);
}

export function menuCurrent(page, name) {
  return page.evaluate((name) => document.querySelector(`#settings-${name}-list [data-current]`)?.dataset.value ?? null, name);
}

export async function pick(page, name, value) {
  await page.locator(`#settings-${name}`).click();
  await page.locator(`#settings-${name}-${value}`).click();
}

/** Ponto na margem vazia da seção `id` (fora do conteúdo), na metade da parte dela que está visível. */
export function marginPoint(page, id) {
  return page.evaluate((id) => {
    const section = document.getElementById(id);
    const box = section.getBoundingClientRect();
    const wrap = section.querySelector(".wrap").getBoundingClientRect();
    const top = Math.max(box.top, document.querySelector(".site-header").getBoundingClientRect().bottom);
    const bottom = Math.min(box.bottom, innerHeight);
    return { x: Math.max(4, wrap.left / 2), y: (top + bottom) / 2 };
  }, id);
}

/** Leva o cursor até a margem vazia da seção `id`, em passos, para o fundo acender ali. */
export async function hoverMargin(page, id) {
  const { x, y } = await marginPoint(page, id);
  await page.mouse.move(x, y - 30);
  await page.mouse.move(x, y, { steps: 4 });
}

/** Pontos da grade que deveriam estar desenhados e não estão, somando todas as camadas visíveis. */
export async function missingDots(page) {
  const layers = await page.evaluate(() => {
  const SPACING = 22;
  const main = document.querySelector("main");
  const width = main.clientWidth;
  const offsetX = (width - (Math.floor(width / SPACING) - 1) * SPACING) / 2;
  const sections = [...document.querySelectorAll("main > section[id]")];
  const headerBottom = document.querySelector(".site-header").getBoundingClientRect().bottom;
  const results = [];
  sections.forEach((section, index) => {
    const canvas = section.querySelector(":scope > .dot-field canvas");
    if (!canvas || canvas.width === 0) return;
    const holder = section.querySelector(":scope > .dot-field > .dot-field-grid");
    const grid = holder.getBoundingClientRect();
    const scale = grid.width / holder.offsetWidth;
    const rect = canvas.getBoundingClientRect();
    const sx = canvas.width / rect.width;
    const sy = canvas.height / rect.height;
    const box = section.getBoundingClientRect();
    const next = sections[index + 1]?.getBoundingClientRect().top ?? Infinity;
    const top = Math.max(box.top, headerBottom);
    const bottom = Math.min(box.bottom, next, innerHeight);
    if (bottom - top < SPACING) return;
    const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    const localTop = (top - grid.top) / scale;
    const localBottom = (bottom - grid.top) / scale;
    const localLeft = (Math.max(box.left, 0) - grid.left) / scale;
    const localRight = (Math.min(box.right, innerWidth) - grid.left) / scale;
    const firstRow = Math.ceil((localTop - 11) / SPACING);
    const lastRow = Math.floor((localBottom - 11) / SPACING);
    const firstCol = Math.ceil((localLeft - offsetX) / SPACING);
    const lastCol = Math.floor((localRight - offsetX) / SPACING);
    const reach = Math.max(1, Math.floor(SPACING * sx * 0.3));
    let total = 0;
    let missing = 0;
    const samples = [];
    for (let row = firstRow; row <= lastRow; row += 1) {
      for (let col = firstCol; col <= lastCol; col += 1) {
        const screenX = grid.left + (offsetX + col * SPACING) * scale;
        const screenY = grid.top + (row * SPACING + 11) * scale;
        const px = Math.round((screenX - rect.left) * sx);
        const py = Math.round((screenY - rect.top) * sy);
        if (px < reach || py < reach || px >= canvas.width - reach || py >= canvas.height - reach) continue;
        total += 1;
        let alpha = 0;
        for (let dy = -reach; dy <= reach && alpha === 0; dy += 1) {
          for (let dx = -reach; dx <= reach; dx += 1) {
            alpha = Math.max(alpha, data[((py + dy) * canvas.width + (px + dx)) * 4 + 3]);
          }
        }
        if (alpha === 0) {
          missing += 1;
          if (samples.length < 6) samples.push(`r${row}c${col}@(${Math.round(screenX)},${Math.round(screenY)})`);
        }
      }
    }
    results.push({ id: section.id, scale: Number(scale.toFixed(3)), total, missing, samples });
  });
  return results;
});
  return layers.reduce((sum, layer) => sum + layer.missing, 0);
}
