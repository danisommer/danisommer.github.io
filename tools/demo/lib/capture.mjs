import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

/** Lê a captura salva de uma gravação anterior (usada por --render-only). */
export async function loadCapture(file) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    throw new Error(`Sem captura em ${file}; grave antes sem --render-only.`, { cause: error });
  }
}

export async function saveCapture(file, capture) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(capture));
  console.log(`Captura salva em ${file}.`);
}
