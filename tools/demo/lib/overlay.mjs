import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FADE_S, captionSpans } from "./captions.mjs";
import { FPS, H264_ARGS, HEIGHT, WIDTH, ffmpeg } from "./media.mjs";
import { renderCaptionImages } from "./stage.mjs";

/**
 * Monta o vídeo final a partir de uma gravação real (`base`):
 * recorta de `start` a `end`, opcionalmente encaixa a gravação sobre `background` na posição `place`
 * e sobrepõe as legendas ([{ text, start }], em segundos da gravação) no estilo `variant`.
 */
export async function composeVideo({ base, start = 0, end, captions, variant, background, place, output }) {
  const duration = end - start;
  const dir = await mkdtemp(join(tmpdir(), "demo-captions-"));
  try {
    const shifted = captions.map((caption) => ({ ...caption, start: Math.max(0, caption.start - start) }));
    const spans = captionSpans(shifted, duration);
    const images = await renderCaptionImages(spans.map((span) => span.text), variant, dir);

    const inputs = ["-ss", start.toFixed(3), "-t", duration.toFixed(3), "-i", base];
    const filters = [];
    let nextInput = 1;

    if (background) {
      inputs.push("-loop", "1", "-framerate", String(FPS), "-i", background);
      filters.push(`[0:v]scale=${place.width}:${place.height}:flags=lanczos,setsar=1[win]`);
      filters.push(`[${nextInput}:v][win]overlay=${place.x}:${place.y}:shortest=1[v0]`);
      nextInput += 1;
    } else {
      filters.push(`[0:v]scale=${WIDTH}:${HEIGHT}:flags=lanczos,setsar=1[v0]`);
    }
    let video = "[v0]";

    spans.forEach((span, index) => {
      const input = nextInput + index;
      const fadeOut = Math.max(span.start, span.end - FADE_S);
      inputs.push("-loop", "1", "-framerate", String(FPS), "-i", images[index]);
      filters.push(
        `[${input}:v]format=rgba,fade=t=in:st=${span.start.toFixed(3)}:d=${FADE_S}:alpha=1,` +
          `fade=t=out:st=${fadeOut.toFixed(3)}:d=${FADE_S}:alpha=1[c${index}]`
      );
      filters.push(`${video}[c${index}]overlay=0:0:shortest=1[v${index + 1}]`);
      video = `[v${index + 1}]`;
    });

    await ffmpeg([
      ...inputs,
      "-filter_complex",
      filters.join(";"),
      "-map",
      video,
      "-r",
      String(FPS),
      "-t",
      duration.toFixed(3),
      ...H264_ARGS,
      output,
    ]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
