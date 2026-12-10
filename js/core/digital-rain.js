import { h } from "./dom.js";

const GLYPHS = [..."ｦｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ0123456789"];
const SIZE = 16;
const STEP_MS = 55;
const TRAIL = 0.1;
const RESTART = 0.03;
const FADE_OUT_MS = 1200;
const MAX_RATIO = 2;

/**
 * Chuva de caracteres caindo em colunas por cima da página inteira, num canvas fixo que não recebe cliques: cada
 * coluna desce um caractere por passo, com a cabeça em `--color-text` e o rastro em `--color-matrix` apagando aos
 * poucos. Dura `duration` ms e some num fade. Devolve `stop()`, que remove na hora. Sem canvas 2D, não faz nada.
 */
export function startDigitalRain(duration) {
  const canvas = h("canvas", { class: "digital-rain", "aria-hidden": "true" });
  const context = canvas.getContext("2d");
  if (!context) return () => {};

  document.body.append(canvas);
  const style = getComputedStyle(canvas);
  const colors = { trail: style.getPropertyValue("--color-matrix").trim(), head: style.getPropertyValue("--color-text").trim() };
  const rain = { drops: [], rows: 0, width: 0, height: 0, last: null, frame: null };

  const resize = () => {
    const ratio = Math.min(MAX_RATIO, window.devicePixelRatio || 1);
    rain.width = window.innerWidth;
    rain.height = window.innerHeight;
    rain.rows = Math.ceil(rain.height / SIZE);
    canvas.width = Math.round(rain.width * ratio);
    canvas.height = Math.round(rain.height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.font = `${SIZE}px ${style.fontFamily}`;
    context.textBaseline = "top";
    rain.drops = Array.from(
      { length: Math.ceil(rain.width / SIZE) },
      (_, column) => rain.drops[column] ?? { row: -Math.floor(Math.random() * rain.rows), glyph: null }
    );
  };

  const step = () => {
    context.globalCompositeOperation = "destination-out";
    context.fillStyle = `rgba(0, 0, 0, ${TRAIL})`;
    context.fillRect(0, 0, rain.width, rain.height);
    context.globalCompositeOperation = "source-over";

    rain.drops.forEach((drop, column) => {
      const x = column * SIZE;
      if (drop.glyph) {
        context.fillStyle = colors.trail;
        context.fillText(drop.glyph, x, drop.row * SIZE);
      }
      drop.row += 1;
      if (drop.row > rain.rows && Math.random() < RESTART) drop.row = 0;
      drop.glyph = drop.row >= 0 && drop.row <= rain.rows ? GLYPHS[Math.floor(Math.random() * GLYPHS.length)] : null;
      if (drop.glyph) {
        context.fillStyle = colors.head;
        context.fillText(drop.glyph, x, drop.row * SIZE);
      }
    });
  };

  const loop = (now) => {
    rain.frame = requestAnimationFrame(loop);
    if (rain.last !== null && now - rain.last < STEP_MS) return;
    rain.last = now;
    step();
  };

  const stop = () => {
    clearTimeout(timer);
    cancelAnimationFrame(rain.frame);
    window.removeEventListener("resize", resize);
    canvas.remove();
  };

  const timer = setTimeout(() => {
    canvas.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_OUT_MS, easing: "ease-out", fill: "forwards" }).finished.then(stop);
  }, duration);

  window.addEventListener("resize", resize);
  resize();
  rain.frame = requestAnimationFrame(loop);
  return stop;
}
