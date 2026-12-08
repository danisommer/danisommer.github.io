export const FADE_S = 0.15;

/** Legendas de uma linha do tempo, como [{ text, start }] (start em segundos do vídeo). */
export function captionTimes(events) {
  return events.filter((event) => event.type === "caption").map(({ text, vt }) => ({ text, start: vt }));
}

/** Cada legenda com início e fim: ela fica até a próxima começar (a última, até `end`). */
export function captionSpans(captions, end) {
  return captions.map((caption, index) => ({ ...caption, end: captions[index + 1]?.start ?? end }));
}

/** Legenda visível em `time` e a opacidade dela (sai em FADE_S antes da próxima, que entra em FADE_S). */
export function captionAt(captions, time) {
  const index = captions.findLastIndex((caption) => caption.start <= time);
  if (index === -1) return { text: "", opacity: 0 };

  const current = captions[index];
  const next = captions[index + 1];
  const fadeIn = (time - current.start) / FADE_S;
  const fadeOut = next ? (next.start - time) / FADE_S : Infinity;
  const opacity = Math.max(0, Math.min(1, fadeIn, fadeOut));
  return { text: current.text, opacity: Math.round(opacity * 20) / 20 };
}

/**
 * Segundo do vídeo usado no poster: `{ at: s }` (negativo conta do fim), `{ caption: i }`
 * (meio da legenda i, contando de 0) ou, sem opção, o meio da última legenda.
 */
export function posterTime(option, captions, end) {
  if (option?.at !== undefined) return option.at < 0 ? end + option.at : option.at;
  if (captions.length === 0) return end / 2;

  const index = option?.caption ?? captions.length - 1;
  const span = captionSpans(captions, end)[index];
  if (!span) throw new Error(`poster.caption = ${index}, mas o vídeo tem ${captions.length} legenda(s) (0 a ${captions.length - 1})`);
  return (span.start + span.end) / 2;
}
