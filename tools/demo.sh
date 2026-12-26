#!/bin/sh
# Builds the demo into web/demo/: the start page and the editor, for GitHub Pages. It has no server and no accounts.
# Takes bin/server and web/public/engine.wasm, which tools/build.sh makes.
set -eu
cd "$(dirname "$0")/.."
. tools/env.sh
(cd web && npx tsc --noEmit && npx vite build --mode demo)

# What the page asks a server for is the same for everyone, so it is kept as files.
data="$(mktemp -d)"
key=only-for-the-few-seconds-of-this-build
DATA="$data" SECRET=$key WORKER_KEY=$key ./bin/server 127.0.0.1 8097 2> /dev/null &
server=$!
trap 'kill $server; rm -rf "$data"' EXIT
mkdir -p web/demo/api
for name in me skills; do
  curl -fsS --retry 20 --retry-delay 1 --retry-connrefused "http://127.0.0.1:8097/api/$name" -o "web/demo/api/$name.json"
done
node tools/demo.mjs
