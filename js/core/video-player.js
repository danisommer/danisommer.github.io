import { h } from "./dom.js";
import { label } from "./i18n.js";

const SEEK_STEP = 5;
const SEEK_SCALE = 1000;

/**
 * Player de vídeo no visual do site, sem os controles nativos: clicar no vídeo ou no botão toca e pausa, a barra
 * abaixo do vídeo (para não cobrir as legendas gravadas nele) mostra o tempo e permite buscar, e há tela cheia
 * quando o navegador suporta (duplo clique também alterna). Com o foco no player: espaço ou K tocam e pausam, as
 * setas voltam e avançam `SEEK_STEP` segundos, F alterna a tela cheia.
 *
 * Devolve o elemento `.player`, com o `<video>` dentro.
 */
export function videoPlayer({ src, poster, title }) {
  const video = h("video", { src, poster, playsinline: true, preload: "none", tabindex: "-1", "aria-label": title });
  const toggle = h("button", { type: "button", class: "player-toggle" }, h("span", { class: "player-icon", "aria-hidden": "true" }));
  const time = h("span", { class: "player-time" });
  const seek = h("input", { type: "range", class: "player-seek", min: 0, max: SEEK_SCALE, step: 1, value: 0 });
  const fullscreen = fullscreenSupported()
    ? h("button", { type: "button", class: "player-fullscreen" }, h("span", { class: "player-icon", "aria-hidden": "true" }))
    : null;
  const player = h(
    "div",
    { class: "player" },
    h("div", { class: "player-stage" }, video, h("span", { class: "player-cue", "aria-hidden": "true" }, h("span", { class: "player-icon" }))),
    h("div", { class: "player-bar" }, toggle, time, seek, fullscreen)
  );

  const sync = () => {
    const state = playbackState(video);
    player.dataset.state = state;
    toggle.setAttribute("aria-label", label(state === "playing" ? "player.pause" : "player.play"));
    seek.setAttribute("aria-label", label("player.seek"));
    fullscreen?.setAttribute("aria-label", label(document.fullscreenElement === player ? "player.exitFullscreen" : "player.fullscreen"));
  };

  const progress = () => {
    const duration = knownDuration(video);
    time.textContent = `${clock(video.currentTime)} / ${duration === null ? "--:--" : clock(duration)}`;
    if (duration !== null && !seek.matches(":active")) seek.value = String(Math.round((video.currentTime / duration) * SEEK_SCALE));
    seek.style.setProperty("--progress", `${(Number(seek.value) / SEEK_SCALE) * 100}%`);
  };

  const togglePlay = () => (video.paused || video.ended ? play(video) : video.pause());
  const skip = (seconds) => {
    const duration = knownDuration(video);
    if (duration !== null) video.currentTime = Math.min(duration, Math.max(0, video.currentTime + seconds));
  };
  const switchFullscreen = () => toggleFullscreen(player, video);

  for (const type of ["play", "pause", "ended", "emptied"]) video.addEventListener(type, sync);
  for (const type of ["timeupdate", "durationchange", "seeked", "emptied"]) video.addEventListener(type, progress);
  video.addEventListener("waiting", () => player.setAttribute("data-loading", ""));
  video.addEventListener("playing", () => player.removeAttribute("data-loading"));
  video.addEventListener("click", togglePlay);
  video.addEventListener("dblclick", switchFullscreen);
  toggle.addEventListener("click", togglePlay);
  fullscreen?.addEventListener("click", switchFullscreen);
  player.addEventListener("fullscreenchange", sync);
  seek.addEventListener("input", () => {
    const duration = knownDuration(video);
    if (duration !== null) video.currentTime = (Number(seek.value) / SEEK_SCALE) * duration;
    progress();
  });
  player.addEventListener("keydown", (event) => {
    const action = keyAction(event);
    if (!action) return;
    event.preventDefault();
    ({ toggle: togglePlay, back: () => skip(-SEEK_STEP), forward: () => skip(SEEK_STEP), fullscreen: switchFullscreen })[action]();
  });

  sync();
  progress();
  return player;
}

/** Toca o vídeo; recusas esperadas (interrompido por pausa/troca, autoplay bloqueado) são ignoradas. */
export function play(video) {
  return video.play().catch((error) => {
    switch (error.name) {
      case "AbortError":
      case "NotAllowedError":
        return;
      default:
        console.error(`Não foi possível tocar o vídeo "${video.getAttribute("src")}":`, error);
    }
  });
}

function playbackState(video) {
  if (video.ended) return "ended";
  if (video.paused) return "paused";
  return "playing";
}

function knownDuration({ duration }) {
  return Number.isFinite(duration) && duration > 0 ? duration : null;
}

function keyAction(event) {
  if (event.altKey || event.ctrlKey || event.metaKey) return null;
  const onButton = event.target.closest("button") !== null;
  const onSeek = event.target.classList.contains("player-seek");

  switch (event.key) {
    case " ":
      return onButton ? null : "toggle";
    case "k":
    case "K":
      return "toggle";
    case "ArrowLeft":
      return onSeek ? null : "back";
    case "ArrowRight":
      return onSeek ? null : "forward";
    case "f":
    case "F":
      return "fullscreen";
    default:
      return null;
  }
}

function fullscreenSupported() {
  return document.fullscreenEnabled || "webkitEnterFullscreen" in HTMLVideoElement.prototype;
}

function toggleFullscreen(player, video) {
  if (document.fullscreenElement === player) {
    document.exitFullscreen().catch((error) => console.error("Não foi possível sair da tela cheia:", error));
    return;
  }
  if (!document.fullscreenEnabled) {
    video.webkitEnterFullscreen();
    return;
  }
  player.requestFullscreen().catch((error) => console.error("Não foi possível abrir a tela cheia:", error));
}

function clock(seconds) {
  const whole = Math.floor(seconds);
  return `${String(Math.floor(whole / 60)).padStart(2, "0")}:${String(whole % 60).padStart(2, "0")}`;
}
