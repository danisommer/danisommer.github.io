import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { run } from "./media.mjs";

const SCRIPT = fileURLToPath(new URL("./pointer.ps1", import.meta.url));
const GLIDE_MS = 450;
const PRESS_MS = 70;
const WINDOW_TIMEOUT_MS = 30_000;

/**
 * Mouse de uma janela do Windows (pelo título exato), para cenários desktop gravados com gdigrab.
 * Coordenadas são relativas ao canto da janela. Cada ação espera o PowerShell confirmar; `close()` encerra.
 */
export async function windowsPointer(title) {
  await waitForWindow(title);
  const script = process.platform === "linux" ? (await run("wslpath", ["-w", SCRIPT])).trim() : SCRIPT;
  const child = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script], { stdio: ["pipe", "pipe", "inherit"] });
  const replies = createInterface({ input: child.stdout })[Symbol.asyncIterator]();

  async function send(line) {
    child.stdin.write(`${line}\n`);
    const { value, done } = await replies.next();
    if (done) throw new Error(`O PowerShell do mouse fechou durante "${line}"`);
    if (value.trim() !== "ok") throw new Error(`Mouse, "${line}": ${value.trim()}`);
  }

  async function press(ms = PRESS_MS) {
    await send("down");
    await sleep(ms);
    await send("up");
  }

  await send(`window ${title}`);
  return {
    size: (width, height, x = 40, y = 40) => send(`size ${width} ${height} ${x} ${y}`),
    glide: (x, y, ms = GLIDE_MS) => send(`glide ${x} ${y} ${ms}`),
    async click(x, y, ms = GLIDE_MS) {
      await send(`glide ${x} ${y} ${ms}`);
      await press();
    },
    async drag(from, to, ms = 900) {
      await send(`glide ${from.x} ${from.y} ${GLIDE_MS}`);
      await send("down");
      await send(`glide ${to.x} ${to.y} ${ms}`);
      await send("up");
    },
    close() {
      child.stdin.end();
    },
  };
}

/** Espera uma janela do Windows com esse título exato aparecer. */
export async function waitForWindow(title) {
  const deadline = Date.now() + WINDOW_TIMEOUT_MS;
  const count = `@(Get-Process | Where-Object MainWindowTitle -eq '${title.replaceAll("'", "''")}').Count`;
  while (Date.now() < deadline) {
    if (Number((await run("powershell.exe", ["-NoProfile", "-Command", count])).trim()) > 0) return;
    await sleep(250);
  }
  throw new Error(`A janela "${title}" não apareceu em ${WINDOW_TIMEOUT_MS / 1000} s. Veja os títulos com: Get-Process | Select-Object MainWindowTitle`);
}
