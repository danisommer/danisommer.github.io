import { readPreference, removePreference, savePreference } from "./storage.js";

const STORAGE_KEY = "portfolio-fun-installed";

/** Se o pacote fun (comandos divertidos do terminal) está instalado neste navegador. */
export let funInstalled = readPreference(STORAGE_KEY) === "true";

export function markFunInstalled() {
  funInstalled = true;
  savePreference(STORAGE_KEY, "true");
}

export function markFunRemoved() {
  funInstalled = false;
  removePreference(STORAGE_KEY);
}
