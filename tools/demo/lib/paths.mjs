import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const KIT_DIR = fileURLToPath(new URL("..", import.meta.url));
export const REPO_ROOT = resolve(KIT_DIR, "../..");
export const WORK_ROOT = process.env.DEMO_WORK ?? join(homedir(), "demos");
export const CAPTURE_DIR = join(WORK_ROOT, ".captures");

/** Caminho relativo à raiz do portfólio (ex.: "videos/x-demo.mp4"). */
export function repoPath(path) {
  return resolve(REPO_ROOT, path);
}

/** Arquivo de captura bruta de um cenário, em ~/demos/.captures/. */
export function capturePath(scenario, extension) {
  return join(CAPTURE_DIR, `${scenario.id}.${extension}`);
}

/** Pasta do projeto: o clone em ~/demos/<repo> ou, sem "repo", a raiz do portfólio. */
export function projectDir(scenario) {
  if (!scenario.repo) return REPO_ROOT;
  return join(WORK_ROOT, basename(scenario.repo).replace(/\.git$/, ""));
}

/** Troca o início $HOME por "~", como no título das janelas. */
export function tildePath(path) {
  const home = homedir();
  return path === home || path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;
}
