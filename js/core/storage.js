/** Lê uma preferência salva; null se não existir ou se o navegador bloquear o armazenamento. */
export function readPreference(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Salva uma preferência; se o navegador bloquear o armazenamento, ela vale só para esta visita. */
export function savePreference(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch (error) {
    console.warn(`Preferência "${key}" não foi salva:`, error);
  }
}

/** Lê uma preferência salva em JSON; null se não existir, se o armazenamento estiver bloqueado ou se não for JSON válido. */
export function readJSONPreference(key) {
  const raw = readPreference(key);
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    console.warn(`Preferência "${key}" ignorada: o valor salvo não é JSON válido.`);
    return null;
  }
}

/** Salva uma preferência em JSON, com as mesmas garantias de savePreference. */
export function saveJSONPreference(key, value) {
  savePreference(key, JSON.stringify(value));
}

/** Apaga uma preferência salva; se o navegador bloquear o armazenamento, não há o que apagar. */
export function removePreference(key) {
  try {
    window.localStorage.removeItem(key);
  } catch (error) {
    console.warn(`Preferência "${key}" não foi apagada:`, error);
  }
}
