#!/bin/sh
# Runs everything on this computer: the page on http://localhost:5180 (or PAGE_PORT), with the server, the workers and Chrome behind it.
# CHROME_BIN names another Chrome. Data goes to .data/.
set -eu
cd "$(dirname "$0")/.."
. tools/env.sh
blood build engine --release --opt z --target wasm32-unknown-unknown --emit cdylib -o web/public/engine.wasm
blood build painter --release --opt 2 --target wasm32-unknown-unknown --emit cdylib -o web/public/painter.wasm
blood build reader --release --target wasm32-unknown-unknown --emit cdylib -o web/public/figma.wasm
blood build differ --release --opt z --target wasm32-unknown-unknown --emit cdylib -o web/public/differ.wasm
mkdir -p bin .data
blood build server -o bin/server
blood build worker -o bin/worker
chrome="${CHROME_BIN:-$(command -v chromium || command -v google-chrome-stable || ls "$HOME"/.cache/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell 2>/dev/null | tail -1)}"
export PAGE_PORT="${PAGE_PORT:-5180}"
export ORIGIN="${ORIGIN:-http://localhost:$PAGE_PORT}" DATA=.data PAGE=web/dist LOCAL_MODELS="${LOCAL_MODELS:-1}" SIGNUP_ALLOW="${SIGNUP_ALLOW:-*}" GUESTS="${GUESTS:-5}" CHROME=127.0.0.1:9322 SERVER=http://127.0.0.1:8080
export SECRET="${SECRET:-a-secret-for-this-computer-only-0000}" WORKER_KEY="${WORKER_KEY:-a-worker-key-for-this-computer-0000}"
ulimit -s 65520 2>/dev/null || true
trap 'kill 0' INT TERM EXIT
"$chrome" --headless=new --no-sandbox --disable-features=IsolateSandboxedIframes --host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE 127.0.0.1" --remote-debugging-port=9322 --user-data-dir=.data/chrome --no-first-run about:blank >/dev/null 2>&1 &
./bin/server 127.0.0.1 8080 &
./bin/worker quick &
./bin/worker post &
./bin/worker chat &
./bin/worker chat &
if [ "${1:-}" = "--no-page" ]; then wait; else (cd web && npx vite --port "$PAGE_PORT" --strictPort); fi
