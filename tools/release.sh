#!/bin/sh
# Makes the programs of a release in dist/: one file for each system, with everything in it.
#   macOS   blooddesign-macos-arm64 and blooddesign-macos-x86_64
#   Linux   blooddesign-linux-x86_64 or blooddesign-linux-arm64, which need no library of the system. Install musl-tools first.
set -eu
cd "$(dirname "$0")/.."
. tools/env.sh
sh tools/build.sh
mkdir -p dist

# make TARGET NAME
make() {
  parts="$(mktemp -d)"
  for part in server worker cli; do blood build "$part" --release --target "$1" -o "$parts/$part"; done
  mv "$parts/cli" "$parts.program"
  cp -R web/dist "$parts/page"
  bin/blooddesign attach "$parts.program" "$parts" "dist/$2"
  rm -r "$parts" "$parts.program"
  ls -l "dist/$2"
}

case "$(uname -sm)" in
  "Darwin arm64")
    make aarch64-apple-darwin blooddesign-macos-arm64
    make x86_64-apple-darwin blooddesign-macos-x86_64 ;;
  "Linux x86_64")
    # Any 64-bit processor, also one without AVX2.
    export BLOOD_CPU=generic
    make x86_64-unknown-linux-musl blooddesign-linux-x86_64 ;;
  "Linux aarch64") make aarch64-unknown-linux-musl blooddesign-linux-arm64 ;;
  *) echo "There is no release for $(uname -sm)." >&2; exit 1 ;;
esac
