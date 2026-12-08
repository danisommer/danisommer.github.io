import { copyFile, mkdir, readFile, rm } from "node:fs/promises";
import { connect } from "node:net";
import { basename, extname, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { loadCapture, saveCapture } from "./capture.mjs";
import { captionAt, captionTimes, posterTime } from "./captions.mjs";
import { FPS, report, startFrameEncoder, writePoster } from "./media.mjs";
import { capturePath, repoPath, tildePath } from "./paths.mjs";
import { prepareProject, runCommands } from "./project.mjs";
import { PROMPT, TerminalSession } from "./pty.mjs";
import { openStage } from "./stage.mjs";

const TYPE_DELAY_MS = 45;
const ENTER_PAUSE_MS = 300;
const DEFAULT_TIMEOUT_MS = 20_000;
const PORT_POLL_MS = 100;
const MAX_IDLE_S = 1.5;
const END_HOLD_S = 2.5;
const KEYS = { enter: "\r", "ctrl-c": "\x03" };
const VIEWER_TYPES = { ".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg" };

/** Modo terminal: roda o cenário em terminais reais, salva a captura e renderiza o vídeo e o poster. */
export async function recordTerminal(scenario, { renderOnly }) {
  const file = capturePath(scenario, "json");
  const capture = renderOnly ? await loadCapture(file) : await captureTerminal(scenario, file);
  const video = repoPath(scenario.output.video);
  const poster = repoPath(scenario.output.poster);

  const timeline = buildTimeline(capture.events, scenario.maxIdle ?? MAX_IDLE_S);
  await renderTerminal(scenario, capture, timeline, video);
  await writePoster(video, posterTime(scenario.poster, captionTimes(timeline.events), timeline.end), poster);
  await report(video, poster);
}

async function captureTerminal(scenario, file) {
  const dir = await prepareProject(scenario);
  const env = scenario.env?.(dir) ?? {};
  await runCommands(scenario.reset, dir, env);

  const stage = await openStage(stageConfig(scenario, dir));
  const { dims } = stage;
  await stage.close();

  const events = [];
  const startedAt = performance.now();
  const now = () => (performance.now() - startedAt) / 1000;
  const files = capturePath(scenario, "files");
  await rm(files, { recursive: true, force: true });
  const sessions = new Map(
    scenario.windows.filter(isTerminal).map((window) => [
      window.id,
      new TerminalSession({
        id: window.id,
        cwd: windowDir(dir, window),
        env,
        ...dims[window.id],
        onOutput: (data) => events.push({ t: now(), type: "output", window: window.id, data }),
      }),
    ])
  );

  try {
    for (const session of sessions.values()) session.start();
    await Promise.all([...sessions.values()].map((session) => session.waitFor(PROMPT, { timeout: 10_000 })));
    await scenario.run(createContext({ sessions, viewers: viewerIds(scenario), dir, files, events, now }));
  } catch (error) {
    for (const session of sessions.values()) console.error(`\n--- ${session.id} (últimas linhas)\n${session.tail()}`);
    throw new Error(`O roteiro de "${scenario.id}" parou: ${error.message}`, { cause: error });
  } finally {
    for (const session of sessions.values()) session.kill();
    await runCommands(scenario.cleanup, dir, env);
  }

  const capture = { id: scenario.id, dir, dims, duration: now(), events };
  await saveCapture(file, capture);
  console.log(`Execução real: ${capture.duration.toFixed(1)} s.`);
  return capture;
}

/** Espera um servidor aceitar conexões TCP em `port` (o log de "iniciando" pode sair antes de a porta abrir). */
async function waitForPort(port, { host = "127.0.0.1", timeout = DEFAULT_TIMEOUT_MS } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const open = await new Promise((resolvePromise) => {
      const socket = connect({ port, host });
      socket.once("connect", () => {
        socket.end();
        resolvePromise(true);
      });
      socket.once("error", () => resolvePromise(false));
    });
    if (open) return;
    await sleep(PORT_POLL_MS);
  }
  throw new Error(`A porta ${host}:${port} não abriu em ${timeout / 1000} s`);
}

function isTerminal(window) {
  return (window.kind ?? "terminal") === "terminal";
}

/** Pasta onde o bash da janela abre: `cwd` da janela, relativo à pasta do projeto. */
function windowDir(dir, window) {
  return resolve(dir, window.cwd ?? ".");
}

function viewerIds(scenario) {
  return new Set(scenario.windows.filter((window) => window.kind === "viewer").map(({ id }) => id));
}

function createContext({ sessions, viewers, dir, files, events, now }) {
  let focused = null;
  let shown = 0;

  const session = (id) => {
    const found = sessions.get(id);
    if (!found) throw new Error(`Terminal "${id}" não existe no cenário`);
    return found;
  };
  const focus = (id) => {
    if (!sessions.has(id) && !viewers.has(id)) throw new Error(`Janela "${id}" não existe no cenário`);
    if (focused === id) return;
    focused = id;
    events.push({ t: now(), type: "focus", window: id });
  };
  const checkpoint = () => Object.fromEntries([...sessions].map(([id, found]) => [id, found.position]));
  const startOf = (positions, id) => (positions === "start" ? 0 : positions[id]);

  const type = async (id, text) => {
    focus(id);
    for (const character of text) {
      session(id).write(character);
      await sleep(TYPE_DELAY_MS);
    }
  };
  const press = (id, key) => {
    if (!Object.hasOwn(KEYS, key)) throw new Error(`Tecla "${key}" não suportada (use ${Object.keys(KEYS).join(", ")})`);
    focus(id);
    session(id).write(KEYS[key]);
  };

  /** Espera `pattern` em qualquer uma das janelas `ids`; devolve { window, match }. */
  const waitFor = async (ids, pattern, { after, timeout = DEFAULT_TIMEOUT_MS } = {}) => {
    const list = [ids].flat();
    const positions = after === "start" ? "start" : (after ?? checkpoint());
    const controller = new AbortController();
    const attempts = list.map((id) =>
      session(id)
        .waitFor(pattern, { from: startOf(positions, id), timeout, signal: controller.signal })
        .then((match) => ({ window: id, match }))
    );
    try {
      return await Promise.any(attempts);
    } catch {
      throw new Error(`"${pattern}" não apareceu em ${list.join(", ")} em ${timeout / 1000} s`);
    } finally {
      controller.abort(new Error("outra janela respondeu antes"));
    }
  };

  return {
    sleep,
    /** Pausa para o público ver a tela (ex.: um gráfico no viewer); ao contrário de `sleep`, o vídeo mantém a duração inteira. */
    async hold(ms) {
      events.push({ t: now(), type: "hold", seconds: ms / 1000 });
      await sleep(ms);
    },
    checkpoint,
    waitFor,
    waitForPort,
    caption(text) {
      events.push({ t: now(), type: "caption", text });
    },
    type,
    press: async (id, key) => press(id, key),
    /** Digita o comando, aperta Enter e, com `waitFor`, espera o padrão na mesma janela; devolve o match. */
    async run(id, command, { waitFor: pattern, timeout } = {}) {
      const before = checkpoint();
      await type(id, command);
      await sleep(ENTER_PAUSE_MS);
      press(id, "enter");
      if (!pattern) return null;
      const { match } = await waitFor([id], pattern, { after: before, timeout });
      return match;
    },
    /** Ctrl+C na janela e espera o prompt voltar. */
    async interrupt(id) {
      const before = checkpoint();
      press(id, "ctrl-c");
      await waitFor([id], PROMPT, { after: before, timeout: 10_000 });
    },
    /**
     * Abre na janela viewer `id` um arquivo gerado pela execução (PNG/JPG ou PDF), relativo à pasta do projeto.
     * Opções: `page` (PDF), `fit` ("width", o padrão, ou "contain": o arquivo inteiro, centralizado),
     * `top` (px a pular do topo, com fit "width") e `pixelated` (imagem pequena ampliada sem borrar).
     */
    async show(id, file, { page = 1, fit = "width", top = 0, pixelated = false } = {}) {
      if (!viewers.has(id)) throw new Error(`Janela "${id}" não é um viewer`);
      const source = resolve(dir, file);
      const copy = join(files, `${++shown}-${basename(source)}`);
      await mkdir(files, { recursive: true });
      await copyFile(source, copy);
      events.push({ t: now(), type: "show", window: id, file: copy, title: basename(source), page, fit, top, pixelated });
      focus(id);
    },
  };
}

/**
 * Tempo do vídeo de cada evento: igual ao real, mas cada pausa sem nenhum evento fica com no máximo `maxIdle` s,
 * exceto o trecho coberto por um `hold`, que fica inteiro.
 */
function buildTimeline(captured, maxIdle) {
  const sorted = [...captured].sort((a, b) => a.t - b.t);
  let previous = 0;
  let videoTime = 0;
  let holdUntil = 0;
  const events = sorted.map((event) => {
    const gap = event.t - previous;
    const held = Math.min(Math.max(holdUntil - previous, 0), gap);
    videoTime += held + Math.min(gap - held, maxIdle);
    previous = event.t;
    if (event.type === "hold") holdUntil = Math.max(holdUntil, event.t + event.seconds);
    return { ...event, vt: videoTime };
  });
  const tail = Math.max(holdUntil - previous, 0);
  return { events, end: videoTime + Math.max(tail, END_HOLD_S) };
}

function stageConfig(scenario, dir) {
  const titled = (window) => ({ ...window, title: `${window.title} · ${tildePath(windowDir(dir, window))}` });
  return {
    captionVariant: "band",
    windows: scenario.windows.map((window) => (isTerminal(window) ? titled(window) : window)),
  };
}

async function viewerFile({ file, title, page, fit, top, pixelated }) {
  const extension = extname(file).toLowerCase();
  if (!Object.hasOwn(VIEWER_TYPES, extension)) {
    throw new Error(`O viewer não abre "${extension}" (${file}); use ${Object.keys(VIEWER_TYPES).join(", ")}`);
  }
  const data = (await readFile(file)).toString("base64");
  return { title, type: VIEWER_TYPES[extension], data, page, fit, top, pixelated };
}

async function renderTerminal(scenario, capture, timeline, output) {
  const stage = await openStage(stageConfig(scenario, capture.dir));
  try {
    for (const [id, size] of Object.entries(capture.dims)) {
      const now = stage.dims[id];
      if (!now || now.cols !== size.cols || now.rows !== size.rows) {
        throw new Error(`O layout da janela "${id}" mudou desde a captura; grave de novo sem --render-only.`);
      }
    }

    const encoder = startFrameEncoder(output);
    const captions = captionTimes(timeline.events);
    const totalFrames = Math.ceil(timeline.end * FPS);
    let next = 0;
    let frame = null;
    let shownCaption = null;

    for (let index = 0; index <= totalFrames; index++) {
      const time = index / FPS;
      const writes = new Map();
      const shows = [];
      let focus;
      while (next < timeline.events.length && timeline.events[next].vt <= time) {
        const event = timeline.events[next++];
        if (event.type === "output") writes.set(event.window, (writes.get(event.window) ?? "") + event.data);
        if (event.type === "focus") focus = event.window;
        if (event.type === "show") shows.push([event.window, await viewerFile(event)]);
      }

      const caption = captionAt(captions, time);
      const captionChanged = caption.text !== shownCaption?.text || caption.opacity !== shownCaption?.opacity;
      if (frame === null || writes.size > 0 || shows.length > 0 || focus !== undefined || captionChanged) {
        await stage.page.evaluate((update) => window.stage.apply(update), {
          writes: [...writes],
          shows,
          focus,
          caption: captionChanged ? caption : undefined,
        });
        frame = await stage.page.screenshot({ type: "png" });
        shownCaption = caption;
      }
      await encoder.write(frame);
      if (index % (FPS * 10) === 0) console.log(`Renderizando: ${Math.round(time)} de ${Math.round(timeline.end)} s`);
    }
    await encoder.finish();
  } finally {
    await stage.close();
  }
}
