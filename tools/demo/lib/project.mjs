import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { WORK_ROOT, projectDir } from "./paths.mjs";

/** Clona o repositório do cenário em ~/demos (se ainda não existir) e roda os comandos de "setup". */
export async function prepareProject(scenario) {
  const dir = projectDir(scenario);
  if (scenario.repo && !existsSync(dir)) {
    await mkdir(WORK_ROOT, { recursive: true });
    await shell(`git clone ${scenario.repo} '${dir}'`, WORK_ROOT);
  }
  await runCommands(scenario.setup, dir, scenario.env?.(dir));
  return dir;
}

/** Roda cada comando com bash, na pasta do projeto, parando no primeiro que falhar. */
export async function runCommands(commands = [], cwd, env = {}) {
  for (const command of commands) await shell(command, cwd, env);
}

function shell(command, cwd, env = {}) {
  console.log(`$ ${command}`);
  return new Promise((resolvePromise, reject) => {
    const child = spawn("bash", ["-c", command], { cwd, env: { ...process.env, ...env }, stdio: "inherit" });
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0 ? resolvePromise() : reject(new Error(`Comando falhou (código ${code}) em ${cwd}: ${command}`))
    );
  });
}
