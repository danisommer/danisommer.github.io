/**
 * Captura uma página de tools/linkedin num Chrome headless já aberto com --remote-debugging-port e escreve o PNG na
 * saída padrão. A página avisa que terminou de montar com `window.ready` (ou `window.failed`, com o erro) e diz o
 * tamanho em `window.FRAME`. No modo `frames`, chama `window.render(t)` para cada quadro de 0 a `window.DURATION` e
 * escreve todos os PNGs em sequência, para o ffmpeg ler com `-f image2pipe`.
 *
 * Uso: node capture.mjs <url> <porta-de-depuração> [still|frames] [fps]
 */
const [, , url, port, mode = "still", fps = "30"] = process.argv;
const WAIT_STEP_MS = 100;
const WAIT_STEPS = 100;

if (!url || !port || !["still", "frames"].includes(mode)) {
  console.error("Uso: node capture.mjs <url> <porta-de-depuração> [still|frames] [fps]");
  process.exit(2);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function connect() {
  for (let step = 0; step < WAIT_STEPS; step += 1) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const page = targets.find((target) => target.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(WAIT_STEP_MS);
  }
  throw new Error(`O Chrome não abriu a porta de depuração ${port}.`);
}

function session(socketUrl) {
  const socket = new WebSocket(socketUrl);
  const pending = new Map();
  let id = 0;

  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    const resolve = pending.get(message.id);
    if (!resolve) return;
    pending.delete(message.id);
    resolve(message);
  });

  const send = async (method, params = {}) => {
    const message = await new Promise((resolve) => {
      id += 1;
      pending.set(id, resolve);
      socket.send(JSON.stringify({ id, method, params }));
    });
    if (message.error) throw new Error(`${method}: ${message.error.message}`);
    return message.result;
  };
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };

  return new Promise((resolve, reject) => {
    const quit = () => {
      socket.send(JSON.stringify({ id: id + 1, method: "Browser.close" }));
      socket.close();
    };
    socket.addEventListener("open", () => resolve({ send, evaluate, quit }));
    socket.addEventListener("error", () => reject(new Error("Não foi possível conectar ao Chrome.")));
  });
}

async function loaded(browser) {
  for (let step = 0; step < WAIT_STEPS; step += 1) {
    const state = await browser.evaluate("({ ready: window.ready === true, failed: window.failed ?? null })");
    if (state.failed) throw new Error(`A página falhou: ${state.failed}`);
    if (state.ready) return browser.evaluate("window.FRAME");
    await sleep(WAIT_STEP_MS);
  }
  throw new Error(`A página não terminou de montar: ${url}`);
}

async function screenshot(browser, frame) {
  const { data } = await browser.send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: frame.width, height: frame.height, scale: 1 } });
  const image = Buffer.from(data, "base64");
  await new Promise((resolve, reject) => process.stdout.write(image, (error) => (error ? reject(error) : resolve())));
}

const browser = await session(await connect());
try {
  await browser.send("Page.enable");
  await browser.send("Page.navigate", { url });
  const frame = await loaded(browser);
  await browser.send("Emulation.setDeviceMetricsOverride", { width: frame.width, height: frame.height, deviceScaleFactor: 1, mobile: false });

  if (mode === "still") {
    await screenshot(browser, frame);
  } else {
    const total = Math.round((await browser.evaluate("window.DURATION")) * Number(fps));
    for (let index = 0; index < total; index += 1) {
      await browser.evaluate(`window.render(${index / Number(fps)})`);
      await screenshot(browser, frame);
    }
    console.error(`${total} quadros capturados.`);
  }
} finally {
  browser.quit();
}
