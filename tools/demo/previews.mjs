import { readFile } from "node:fs/promises";
import { relative } from "node:path";
import { ffmpeg, probe } from "./lib/media.mjs";
import { REPO_ROOT, repoPath } from "./lib/paths.mjs";

const CLIP = { seconds: 8, width: 1280, height: 720, fps: 24, crf: 28 };
const STARTS = {
  "cg-image-reconstruction": 17,
  "distributed-data-replication": 6,
  "compass-plus": 38,
  "tsp-metaheuristics": 16,
  "grafo-quest": 6,
  "text-to-sql": 20,
  "tcp-chat": 10,
  "udp-file-transfer": 5,
  "system-monitor-dashboard": 20,
  portfolio: 10,
  "smart-metronome": 10,
  "hxtra-editor": 6,
  "knights-quest": 29,
  clutch: 3,
};
const USAGE = "Uso: node tools/demo/previews.mjs [id do projeto...]";

/**
 * Recorta de `media.video` o trecho que começa em `STARTS[id]` e grava em `media.preview` (data/projects.json):
 * prévia curta, sem som e leve, que toca na miniatura do índice quando o mouse passa pela linha.
 * Sem argumentos, gera todas as prévias de `STARTS`.
 */
async function main(ids) {
  const { items } = JSON.parse(await readFile(repoPath("data/projects.json"), "utf8"));
  const unknown = ids.filter((id) => !Object.hasOwn(STARTS, id));
  if (unknown.length > 0) throw new Error(`Sem trecho definido em STARTS para: ${unknown.join(", ")}\n${USAGE}`);

  for (const id of ids.length > 0 ? ids : Object.keys(STARTS)) {
    await cut(projectMedia(items, id), STARTS[id]);
  }
}

function projectMedia(items, id) {
  const project = items.find((item) => item.id === id);
  if (!project) throw new Error(`Projeto "${id}" não existe em data/projects.json`);
  if (!project.media?.preview) throw new Error(`Projeto "${id}" não tem media.preview em data/projects.json`);
  return project.media;
}

async function cut({ video, preview }, start) {
  const source = repoPath(video);
  const { duration } = await probe(source);
  if (start + CLIP.seconds > duration) {
    throw new Error(`${video} tem ${duration.toFixed(1)} s; o trecho ${start}–${start + CLIP.seconds} s passa do fim`);
  }

  const output = repoPath(preview);
  await ffmpeg([
    "-ss", String(start),
    "-i", source,
    "-t", String(CLIP.seconds),
    "-vf", `fps=${CLIP.fps},scale=${CLIP.width}:${CLIP.height}:flags=lanczos`,
    "-an", "-c:v", "libx264", "-preset", "slow", "-crf", String(CLIP.crf), "-pix_fmt", "yuv420p", "-movflags", "+faststart",
    output,
  ]);

  const info = await probe(output);
  console.log(`${relative(REPO_ROOT, output)} · ${info.duration.toFixed(1)} s · ${(info.bytes / 1024).toFixed(0)} KB`);
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  console.error(`✗ ${error.message}`);
  process.exit(1);
}
