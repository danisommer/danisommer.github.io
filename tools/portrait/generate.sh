#!/usr/bin/env bash
set -euo pipefail

SOURCE="${1:-images/retrato.png}"
CHROME="${CHROME:-google-chrome}"
PORT="${PORT:-8124}"
OUT_PREFIX="images/retrato"
BASE_URL="http://127.0.0.1:$PORT"
CHROME_FLAGS=(--headless=new --no-sandbox --disable-gpu --virtual-time-budget=60000)

[[ -f "$SOURCE" ]] || { echo "Retrato de origem não encontrado: $SOURCE (rode da raiz do site)." >&2; exit 1; }

python3 -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
SERVER_PID=$!
trap 'kill "$SERVER_PID"' EXIT

PAGE="$BASE_URL/tools/portrait/variants.html"
for _ in $(seq 1 50); do
  curl -sf "$PAGE" >/dev/null && break
  sleep 0.2
done
curl -sf "$PAGE" >/dev/null || { echo "O servidor local não respondeu em $BASE_URL." >&2; exit 1; }

dom="$("$CHROME" "${CHROME_FLAGS[@]}" --dump-dom "$PAGE?src=/$SOURCE")"
[[ "$dom" == *'data-portrait-ready="true"'* ]] || { echo "As variantes não foram geradas; abra $PAGE?src=/$SOURCE para ver o erro." >&2; exit 1; }

grep -o 'data-variant="[a-z]*">data:image/jpeg;base64,[^<]*' <<<"$dom" | while IFS= read -r line; do
  name="${line#data-variant=\"}"
  name="${name%%\"*}"
  output="$OUT_PREFIX-$name.jpg"
  base64 -d <<<"${line#*base64,}" >"$output"
  echo "Gerado: $output"
done
