import { readPreference, savePreference } from "./storage.js";

const STORAGE_KEY = "portfolio-fun-installed";
export let funInstalled = readPreference(STORAGE_KEY) === "true";

export function markFunInstalled() {
  funInstalled = true;
  savePreference(STORAGE_KEY, "true");
  document.dispatchEvent(new Event("funinstalled"));
}
