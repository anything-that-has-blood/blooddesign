#!/bin/sh
# Builds everything into release/: the server, the page, and how to start them.
set -eu
cd "$(dirname "$0")/.."
. tools/env.sh
blood pkg fetch
blood build engine --release --opt z --target wasm32-unknown-unknown --emit cdylib -o web/public/engine.wasm
blood build painter --release --opt 2 --target wasm32-unknown-unknown --emit cdylib -o web/public/painter.wasm
blood build reader --release --target wasm32-unknown-unknown --emit cdylib -o web/public/figma.wasm
blood build differ --release --opt z --target wasm32-unknown-unknown --emit cdylib -o web/public/differ.wasm
(cd web && npm ci --no-audit --no-fund && npm run build)
mkdir -p bin
blood build site -o bin/site
bin/site web/dist server
node tools/pack.mjs web/dist
blood build server --release -o bin/server
blood build worker --release -o bin/worker
blood build cli.main --release -o bin/blooddesign
rm -rf release
mkdir -p release
cp -R bin/blooddesign bin/server bin/worker web/dist deploy/Dockerfile deploy/start.sh LICENSE THIRD_PARTY.md release/
mv release/dist release/page
cp bin/blooddesign release/page/blooddesign-linux-x86_64.bin
