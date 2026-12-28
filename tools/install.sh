#!/bin/sh
# Installs or updates blooddesign for macOS and Linux:
#   curl -fsSL https://github.com/anything-that-has-blood/blooddesign/releases/latest/download/install.sh | sh
# It goes to ~/.local/bin, or to the folder that BLOODDESIGN_BIN names. Designs are kept elsewhere and stay as they are.
set -eu
from="${BLOODDESIGN_FROM:-https://github.com/anything-that-has-blood/blooddesign/releases/latest/download}"
to="${BLOODDESIGN_BIN:-$HOME/.local/bin}"
case "$(uname -sm)" in
  "Darwin arm64") name=blooddesign-macos-arm64 ;;
  "Darwin x86_64") name=blooddesign-macos-x86_64 ;;
  "Linux x86_64") name=blooddesign-linux-x86_64 ;;
  "Linux aarch64" | "Linux arm64") name=blooddesign-linux-arm64 ;;
  *) echo "blooddesign has no program for $(uname -sm). It runs on macOS and Linux, on Windows in WSL." >&2; exit 1 ;;
esac
mkdir -p "$to"
new="$(mktemp -d "$to/.blooddesign.XXXXXX")"
trap 'rm -rf "$new"' EXIT
echo "Downloading $name"
curl -fL --progress-bar "$from/$name" -o "$new/$name"
curl -fsSL "$from/SHA256SUMS" -o "$new/SHA256SUMS"
(
  cd "$new"
  grep " $name\$" SHA256SUMS > sum
  if command -v sha256sum > /dev/null; then sha256sum -c sum; else shasum -a 256 -c sum; fi
) > /dev/null 2>&1 || { echo "The download is not what was released, so nothing was installed. Try again." >&2; exit 1; }
chmod 755 "$new/$name"
version="$("$new/$name" version)" || { echo "The program does not run on this computer, so nothing was installed." >&2; exit 1; }
mv "$new/$name" "$to/blooddesign"
echo "blooddesign $version is in $to."
case ":$PATH:" in *":$to:"*) ;; *) echo "Add it to your PATH: export PATH=\"$to:\$PATH\"" ;; esac
echo "Start it with: blooddesign local"
