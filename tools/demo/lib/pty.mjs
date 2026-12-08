import { spawn } from "node:child_process";
import { join } from "node:path";
import { StringDecoder } from "node:string_decoder";
import { KIT_DIR } from "./paths.mjs";

const RC_FILE = join(KIT_DIR, "lib", "demo.bashrc");
const ANSI = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[()][0-9A-Za-z]|\x1b[=>]/g;

export const PROMPT = /\$ $/;

/**
 * Um bash interativo de verdade num pseudo-terminal (via `script`), com o tamanho da janela desenhada.
 * Tudo o que ele imprime vai para `onOutput`; `text` guarda a mesma saída sem códigos ANSI, para `waitFor`.
 */
export class TerminalSession {
  text = "";
  #child = null;
  #decoder = new StringDecoder("utf8");
  #waiters = new Set();
  #exited = false;

  constructor({ id, cwd, cols, rows, env, onOutput }) {
    Object.assign(this, { id, cwd, cols, rows, env, onOutput });
  }

  start() {
    const shell = `stty cols ${this.cols} rows ${this.rows}; exec bash --noprofile --rcfile '${RC_FILE}' -i`;
    this.#child = spawn("script", ["-qfec", shell, "/dev/null"], {
      cwd: this.cwd,
      env: { ...process.env, TERM: "xterm-256color", LANG: "C.UTF-8", ...this.env },
      detached: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.#child.stdout.on("data", (chunk) => this.#receive(this.#decoder.write(chunk)));
    this.#child.stderr.on("data", (chunk) => this.#receive(chunk.toString()));
    this.#child.stdin.on("error", () => {});
    this.#child.on("close", () => {
      this.#exited = true;
      for (const waiter of this.#waiters) waiter.fail(new Error(`a janela "${this.id}" fechou`));
    });
  }

  get position() {
    return this.text.length;
  }

  write(data) {
    if (this.#exited) throw new Error(`A janela "${this.id}" já fechou; não dá para digitar nela.`);
    this.#child.stdin.write(data);
  }

  /** Espera `pattern` aparecer na saída a partir de `from` (posição em `text`); devolve o match. */
  waitFor(pattern, { from = 0, timeout, signal }) {
    return new Promise((resolvePromise, reject) => {
      const waiter = {
        check: () => {
          const match = this.text.slice(from).match(pattern);
          if (match) waiter.done(() => resolvePromise(match));
        },
        fail: (error) => waiter.done(() => reject(error)),
        done: (settle) => {
          clearTimeout(timer);
          signal?.removeEventListener("abort", onAbort);
          this.#waiters.delete(waiter);
          settle();
        },
      };
      const onAbort = () => waiter.fail(signal.reason);
      const timer = setTimeout(
        () => waiter.fail(new Error(`"${pattern}" não apareceu na janela "${this.id}" em ${timeout / 1000} s`)),
        timeout
      );
      signal?.addEventListener("abort", onAbort, { once: true });
      this.#waiters.add(waiter);
      waiter.check();
    });
  }

  /** Últimas linhas da saída, para mostrar no erro quando o roteiro falha. */
  tail(lines = 8) {
    return this.text.trimEnd().split("\n").slice(-lines).join("\n");
  }

  kill() {
    if (!this.#child || this.#exited) return;
    try {
      process.kill(-this.#child.pid, "SIGKILL");
    } catch (error) {
      if (error.code !== "ESRCH") throw error;
    }
  }

  #receive(data) {
    if (!data) return;
    this.onOutput(data);
    this.text += data.replace(ANSI, "").replace(/\r/g, "");
    for (const waiter of [...this.#waiters]) waiter.check();
  }
}
