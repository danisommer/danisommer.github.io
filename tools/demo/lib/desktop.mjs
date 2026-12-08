import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { loadCapture, saveCapture } from "./capture.mjs";
import { posterTime } from "./captions.mjs";
import { FPS, ffmpeg, probe, report, run, writePoster } from "./media.mjs";
import { composeVideo } from "./overlay.mjs";
import { capturePath, repoPath } from "./paths.mjs";
import { waitForWindow } from "./pointer.mjs";
import { prepareProject, runCommands } from "./project.mjs";
import { renderBackground } from "./stage.mjs";

const AREA = { x: 18, y: 16, width: 1244, height: 618 };
const BORDER = 1;
const TITLEBAR = 30;
const WINDOW_TIMEOUT_MS = 30_000;
const RECORDER_START_TIMEOUT_MS = 15_000;
const LOSSLESS = ["-c:v", "libx264", "-preset", "ultrafast", "-crf", "0"];

/**
 * Modo app desktop: grava a janela real com ffmpeg (x11grab no Linux/WSLg, gdigrab no Windows),
 * encaixa no fundo dos outros vídeos, com a barra de janela desenhada, e aplica as legendas.
 * Com `segments` ([{ from, to, caption }], em segundos da gravação), o vídeo é só esses trechos, emendados.
 */
export async function recordDesktop(scenario, { renderOnly }) {
  const raw = capturePath(scenario, "mkv");
  const file = capturePath(scenario, "json");
  const capture = renderOnly ? await loadCapture(file) : await captureDesktop(scenario, raw, file);
  const video = repoPath(scenario.output.video);
  const poster = repoPath(scenario.output.poster);

  const chrome = scenario.chrome ?? true;
  const place = fitWindow(await probe(raw), scenario.scale, chrome);
  const dir = await mkdtemp(join(tmpdir(), "demo-desktop-"));
  let timeline = capture;
  try {
    const background = join(dir, "background.png");
    await renderBackground(chrome ? { rect: place.frame, title: scenario.title ?? scenario.window } : null, background);
    const base = scenario.segments ? join(dir, "segments.mkv") : raw;
    if (scenario.segments) timeline = await joinSegments(raw, scenario.segments, base);
    await composeVideo({ base, ...timeline, variant: "band", background, place, output: video });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }

  const duration = timeline.end - timeline.start;
  const captions = timeline.captions.map((caption) => ({ ...caption, start: Math.max(0, caption.start - timeline.start) }));
  await writePoster(video, posterTime(scenario.poster, captions, duration), poster);
  await report(video, poster);
}

/** Emenda os trechos da gravação (cada um lido como entrada própria) num vídeo sem perdas; a legenda de cada trecho entra no começo dele. */
async function joinSegments(raw, segments, output) {
  const invalid = segments.find(({ from, to }) => !(from >= 0 && to > from));
  if (invalid) throw new Error(`Trecho inválido em "segments": ${JSON.stringify(invalid)} (precisa de 0 <= from < to)`);
  const inputs = segments.flatMap(({ from, to }) => ["-ss", String(from), "-t", String(to - from), "-i", raw]);
  const joined = `${segments.map((_, i) => `[${i}:v]`).join("")}concat=n=${segments.length}:v=1:a=0[out]`;
  await ffmpeg([...inputs, "-filter_complex", joined, "-map", "[out]", ...LOSSLESS, output]);

  let offset = 0;
  const captions = [];
  for (const { from, to, caption } of segments) {
    if (caption) captions.push({ start: offset, text: caption });
    offset += to - from;
  }
  return { start: 0, end: offset, captions };
}

/** Tamanho e posição da gravação no quadro 1280x720: centralizada, sem ampliar além de `scale` (padrão: até 1x). */
function fitWindow({ width, height }, scale, chrome) {
  const extraWidth = chrome ? 2 * BORDER : 0;
  const extraHeight = chrome ? 2 * BORDER + TITLEBAR : 0;
  const factor = scale ?? Math.min(1, (AREA.width - extraWidth) / width, (AREA.height - extraHeight) / height);
  const even = (value) => 2 * Math.round(value / 2);
  const scaledWidth = even(width * factor);
  const scaledHeight = even(height * factor);
  const frameX = Math.round(AREA.x + (AREA.width - scaledWidth - extraWidth) / 2);
  const frameY = Math.round(AREA.y + (AREA.height - scaledHeight - extraHeight) / 2);
  return {
    width: scaledWidth,
    height: scaledHeight,
    x: frameX + (chrome ? BORDER : 0),
    y: frameY + (chrome ? BORDER + TITLEBAR : 0),
    frame: [frameX, frameY, scaledWidth + extraWidth, scaledHeight + extraHeight],
  };
}

async function captureDesktop(scenario, raw, file) {
  const dir = await prepareProject(scenario);
  const env = scenario.env?.(dir) ?? {};
  await runCommands(scenario.reset, dir, env);
  await mkdir(dirname(raw), { recursive: true });

  const app = scenario.launch ? startApp(scenario.launch, dir, env) : null;
  const captions = (scenario.captions ?? []).map(({ at, text }) => ({ start: at, text }));
  let start = 0;
  let end = 0;

  try {
    const manual = !scenario.run && !scenario.duration;
    if (manual) await askEnter("Deixe o app pronto e aperte Enter para começar a gravar. ");
    if (scenario.prepare) await scenario.prepare({ sleep, dir });
    const recorder = await startRecorder(scenario.grabber ?? defaultGrabber(), scenario.window, raw);
    const now = recorder.now;

    if (scenario.run) {
      await scenario.run({
        sleep,
        dir,
        caption: (text) => captions.push({ start: now(), text }),
        begin: () => {
          start = now();
        },
      });
    } else {
      await waitForStop(scenario.duration);
    }
    end = now();
    await recorder.stop();
  } finally {
    if (app) killGroup(app);
    await runCommands(scenario.cleanup, dir, env);
  }

  const capture = { id: scenario.id, start, end, captions: captions.sort((a, b) => a.start - b.start) };
  await saveCapture(file, capture);
  return capture;
}

function defaultGrabber() {
  return process.platform === "win32" || !process.env.DISPLAY ? "gdigrab" : "x11grab";
}

function startApp(command, cwd, env) {
  console.log(`$ ${command}  (app)`);
  return spawn("bash", ["-c", command], { cwd, env: { ...process.env, ...env }, detached: true, stdio: "inherit" });
}

function killGroup(child) {
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch (error) {
    if (error.code !== "ESRCH") throw error;
  }
}

async function startRecorder(grabber, title, output) {
  if (!title) throw new Error('O cenário desktop precisa de "window": o título exato da janela a gravar.');
  switch (grabber) {
    case "x11grab": {
      const id = await findX11Window(title);
      return recordWith("ffmpeg", ["-f", "x11grab", "-framerate", String(FPS), "-window_id", id, "-i", process.env.DISPLAY], output);
    }
    case "gdigrab": {
      await waitForWindow(title);
      const target = process.platform === "linux" ? (await run("wslpath", ["-w", output])).trim() : output;
      return recordWith(
        process.env.DEMO_FFMPEG_WINDOWS ?? "ffmpeg.exe",
        ["-f", "gdigrab", "-framerate", String(FPS), "-use_wallclock_as_timestamps", "1", "-i", `title=${title}`],
        target
      );
    }
    default:
      throw new Error(`grabber "${grabber}" não existe (use x11grab ou gdigrab)`);
  }
}

async function findX11Window(title) {
  const deadline = Date.now() + WINDOW_TIMEOUT_MS;
  while (Date.now() < deadline) {
    try {
      const info = await run("xwininfo", ["-name", title]);
      const id = info.match(/Window id: (0x[0-9a-f]+)/i)?.[1];
      if (id) return id;
    } catch {
      await sleep(250);
    }
  }
  throw new Error(`A janela "${title}" não apareceu em ${WINDOW_TIMEOUT_MS / 1000} s. Veja os títulos com: xwininfo -root -tree`);
}

/**
 * Inicia a gravação sem perdas e só retorna quando o ffmpeg já gravou quadros.
 * `now()` é o instante atual em segundos da gravação, ancorado no último relatório de progresso do próprio ffmpeg,
 * para alinhar legendas e cortes; `stop()` manda "q" ao ffmpeg e espera fechar o arquivo.
 */
async function recordWith(binary, inputArgs, output) {
  const child = spawn(
    binary,
    ["-hide_banner", "-loglevel", "error", "-y", "-progress", "pipe:1", "-stats_period", "0.1", ...inputArgs, ...LOSSLESS, "-tune", "zerolatency", output],
    { stdio: ["pipe", "pipe", "pipe"] }
  );
  let stderr = "";
  child.stderr.on("data", (chunk) => (stderr += chunk));
  let anchor = null;
  const firstFrame = new Promise((resolvePromise) => {
    createInterface({ input: child.stdout }).on("line", (line) => {
      const micros = Number(line.match(/^out_time_us=(\d+)$/)?.[1] ?? 0);
      if (micros === 0) return;
      anchor = { seconds: micros / 1e6, at: performance.now() };
      resolvePromise(true);
    });
  });
  const closed = new Promise((resolvePromise, reject) => {
    child.on("error", (error) =>
      reject(
        error.code === "ENOENT"
          ? new Error(`${binary} não encontrado. No Windows: winget install Gyan.FFmpeg (ou aponte DEMO_FFMPEG_WINDOWS).`)
          : error
      )
    );
    child.on("close", (code) => resolvePromise(code));
  });

  const started = await Promise.race([
    firstFrame,
    closed.then((code) => ({ code })),
    sleep(RECORDER_START_TIMEOUT_MS, { code: "timeout" }),
  ]);
  if (started !== true) {
    child.kill("SIGKILL");
    throw new Error(`A gravação não começou (${binary}, código ${started.code}): ${stderr.trim()}`);
  }

  return {
    now: () => anchor.seconds + (performance.now() - anchor.at) / 1000,
    async stop() {
      child.stdin.write("q");
      const code = await Promise.race([closed, sleep(15_000, "timeout")]);
      if (code === "timeout") {
        child.kill("SIGKILL");
        throw new Error(`${binary} não fechou a gravação em 15 s`);
      }
      if (code !== 0) throw new Error(`${binary} terminou com código ${code}: ${stderr.trim()}`);
    },
  };
}

async function waitForStop(duration) {
  if (duration) {
    console.log(`Gravando por ${duration} s...`);
    await sleep(duration * 1000);
    return;
  }
  await askEnter("Gravando. Use o app e aperte Enter para parar. ");
}

async function askEnter(question) {
  if (!process.stdin.isTTY) throw new Error('Sem "run" nem "duration", a gravação começa e para com Enter; rode num terminal interativo.');
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  await prompt.question(question);
  prompt.close();
}
