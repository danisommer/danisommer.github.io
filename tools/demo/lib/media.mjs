import { spawn } from "node:child_process";
import { once } from "node:events";
import { stat } from "node:fs/promises";
import { extname, relative } from "node:path";
import { REPO_ROOT } from "./paths.mjs";

export const FPS = 30;
export const WIDTH = 1280;
export const HEIGHT = 720;
export const H264_ARGS = ["-an", "-c:v", "libx264", "-preset", "slow", "-crf", "24", "-pix_fmt", "yuv420p", "-movflags", "+faststart"];

const TARGET = { minSeconds: 20, maxSeconds: 70, maxBytes: 3 * 1024 * 1024 };
const POSTER_ENCODING = {
  ".webp": ["-c:v", "libwebp", "-quality", "82"],
  ".jpg": ["-q:v", "3"],
  ".jpeg": ["-q:v", "3"],
};

/** Roda um programa e devolve o stdout; rejeita com o fim do stderr se o código de saída não for 0. */
export function run(command, args, options = {}) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"], ...options });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) return resolvePromise(stdout);
      reject(new Error(`${command} terminou com código ${code}:\n${stderr.trim().split("\n").slice(-15).join("\n")}`));
    });
  });
}

export function ffmpeg(args) {
  return run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args]);
}

/** Recebe quadros PNG, um por vez, e grava o MP4 final em 30 fps. */
export function startFrameEncoder(output) {
  const child = spawn(
    "ffmpeg",
    ["-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", String(FPS), "-i", "-", ...H264_ARGS, output],
    { stdio: ["pipe", "inherit", "pipe"] }
  );
  let stderr = "";
  child.stderr.on("data", (chunk) => (stderr += chunk));
  child.stdin.on("error", () => {});
  const closed = new Promise((resolvePromise, reject) => {
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0 ? resolvePromise() : reject(new Error(`ffmpeg terminou com código ${code}: ${stderr.trim()}`))
    );
  });

  return {
    async write(frame) {
      if (!child.stdin.write(frame)) await Promise.race([once(child.stdin, "drain"), closed]);
    },
    async finish() {
      child.stdin.end();
      await closed;
    },
  };
}

export async function probe(video) {
  const json = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=width,height", "-of", "json", video]);
  const { format, streams } = JSON.parse(json);
  const { width, height } = streams[0];
  return { duration: Number(format.duration), width, height, bytes: (await stat(video)).size };
}

/** Poster 1280x720 do quadro em `seconds`, no formato da extensão de `poster` (`POSTER_ENCODING`). */
export function writePoster(video, seconds, poster) {
  const encoding = POSTER_ENCODING[extname(poster).toLowerCase()];
  if (!encoding) throw new Error(`Formato de poster não suportado: ${poster} (use .webp ou .jpg)`);
  return ffmpeg(["-ss", seconds.toFixed(2), "-i", video, "-frames:v", "1", "-vf", `scale=${WIDTH}:${HEIGHT}`, ...encoding, poster]);
}

/** Confere o vídeo final e avisa se saiu do alvo (20 a 70 s, até 3 MB). */
export async function report(video, poster) {
  const info = await probe(video);
  if (info.width !== WIDTH || info.height !== HEIGHT) {
    throw new Error(`${video} saiu com ${info.width}x${info.height}; o esperado é ${WIDTH}x${HEIGHT}`);
  }
  const megabytes = (info.bytes / 1024 / 1024).toFixed(2);
  console.log(`Vídeo:  ${relative(REPO_ROOT, video)} · ${info.duration.toFixed(1)} s · ${megabytes} MB · ${info.width}x${info.height}`);
  console.log(`Poster: ${relative(REPO_ROOT, poster)}`);
  if (info.duration < TARGET.minSeconds || info.duration > TARGET.maxSeconds) {
    console.warn(`Aviso: a duração ideal é de ${TARGET.minSeconds} a ${TARGET.maxSeconds} s.`);
  }
  if (info.bytes > TARGET.maxBytes) console.warn("Aviso: o ideal é ficar abaixo de 3 MB.");
}
