#!/usr/bin/env bash
set -euo pipefail

TARGET="${1:-all}"
CHROME="${CHROME:-google-chrome}"
NODE="${NODE:-node}"
PORT="${PORT:-8123}"
DEBUG_PORT="${DEBUG_PORT:-9333}"
FPS="${FPS:-30}"
OUT="${OUT:-$HOME/linkedin}"
LANGS=(pt en)
BASE_URL="http://127.0.0.1:$PORT/tools/linkedin"
CHROME_FLAGS=(--headless=new --no-sandbox --disable-gpu --hide-scrollbars --remote-debugging-port="$DEBUG_PORT")
CAPTURE="tools/linkedin/capture.mjs"

case "$TARGET" in
  all | banner | video) ;;
  *) echo "Uso: bash tools/linkedin/generate.sh [all|banner|video]" >&2; exit 2 ;;
esac
[[ -f "$CAPTURE" ]] || { echo "Rode da raiz do site." >&2; exit 1; }
[[ "$TARGET" == banner ]] || command -v ffmpeg >/dev/null || { echo "O vídeo precisa do ffmpeg no PATH." >&2; exit 1; }
[[ "$NODE" != *.exe ]] || CAPTURE="$(wslpath -w "$PWD/$CAPTURE")"
mkdir -p "$OUT"

python3 -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
SERVER_PID=$!
trap 'kill "$SERVER_PID"' EXIT

for _ in $(seq 1 50); do
  curl -sf "$BASE_URL/banner.html" >/dev/null && break
  sleep 0.2
done
curl -sf "$BASE_URL/banner.html" >/dev/null || { echo "O servidor local não respondeu em $BASE_URL." >&2; exit 1; }

capture() {
  local page="$1"
  shift
  "$CHROME" "${CHROME_FLAGS[@]}" about:blank >/dev/null 2>&1 &
  local chrome_pid=$!
  "$NODE" "$CAPTURE" "$BASE_URL/$page" "$DEBUG_PORT" "$@"
  wait "$chrome_pid"
}

still() {
  local page="$1" output="$OUT/$2"
  capture "$page" still >"$output.part"
  mv "$output.part" "$output"
  echo "Gerado: $output"
}

video() {
  local lang="$1" output="$OUT/launch-$lang.mp4"
  capture "promo.html?lang=$lang" frames "$FPS" |
    ffmpeg -y -loglevel error -f image2pipe -framerate "$FPS" -c:v png -i - \
      -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p -movflags +faststart "$output"
  echo "Gerado: $output"
}

if [[ "$TARGET" != video ]]; then
  for lang in "${LANGS[@]}"; do still "banner.html?part=banner&lang=$lang" "banner-$lang.png"; done
  still "banner.html?part=photo" "photo.png"
fi

if [[ "$TARGET" != banner ]]; then
  for lang in "${LANGS[@]}"; do video "$lang"; done
fi
