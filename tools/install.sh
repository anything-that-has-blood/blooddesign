#!/bin/sh
# Installs or updates blooddesign for macOS and Linux:
#   curl -fsSL https://github.com/anything-that-has-blood/blooddesign/releases/latest/download/install.sh | sh
# It takes the place of a blooddesign that is on the PATH already. Otherwise it goes to ~/.local/bin. BLOODDESIGN_BIN names
# another folder. Designs and the login are kept elsewhere and stay as they are.
set -eu
from="${BLOODDESIGN_FROM:-https://github.com/anything-that-has-blood/blooddesign/releases/latest/download}"
there="$(command -v blooddesign || true)"
case "$there" in /*) ;; *) there="" ;; esac
to="${BLOODDESIGN_BIN:-}"
if [ -z "$to" ]; then
  to="$HOME/.local/bin"
  if [ -n "$there" ] && [ -w "$(dirname "$there")" ]; then to="$(dirname "$there")"; fi
fi
case "$(uname -sm)" in
  "Darwin arm64") name=blooddesign-macos-arm64 ;;
  "Darwin x86_64") name=blooddesign-macos-x86_64 ;;
  "Linux x86_64") name=blooddesign-linux-x86_64 ;;
  "Linux aarch64" | "Linux arm64") name=blooddesign-linux-arm64 ;;
  *) echo "blooddesign has no program for $(uname -sm). It runs on macOS and Linux, on Windows in WSL." >&2; exit 1 ;;
esac
mkdir -p "$to"
to="$(cd "$to" && pwd)"
if [ -d "$to/blooddesign" ]; then echo "$to/blooddesign is a folder. Name another place with BLOODDESIGN_BIN." >&2; exit 1; fi
# What is there now. The first ones could not tell their version.
old=""
if [ -e "$to/blooddesign" ] || [ -L "$to/blooddesign" ]; then
  old="$("$to/blooddesign" version 2> /dev/null < /dev/null || true)"
  case "$old" in [0-9]*.[0-9]*.[0-9]*) ;; *) old="an earlier version" ;; esac
fi
linked=""
if [ -L "$to/blooddesign" ]; then linked="$(readlink "$to/blooddesign")"; fi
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
# This replaces a link, and never what it leads to. One that runs goes on with its own files until it ends.
mv -f "$new/$name" "$to/blooddesign"
if [ -z "$old" ]; then echo "blooddesign $version is in $to."
elif [ "$old" = "$version" ]; then echo "blooddesign $version is in $to again."
else echo "blooddesign in $to went from $old to $version."; fi
if [ -n "$linked" ]; then echo "It was a link to $linked, which is still there."; fi
if [ -n "$there" ] && [ "$there" != "$to/blooddesign" ]; then echo "Your terminal still finds another one first: $there. Remove it, or put $to before it in your PATH."; fi
if command -v pgrep > /dev/null && pgrep -f "blooddesign local" > /dev/null; then echo "A blooddesign is running. Stop and start it to use this version."; fi
case ":$PATH:" in *":$to:"*) ;; *) echo "Add it to your PATH: export PATH=\"$to:\$PATH\"" ;; esac
echo "Start it with: blooddesign local"
