#!/bin/sh
# Tries tools/install.sh with what may be there already: sh tools/try/install.sh dist
set -eu
here="$(cd "$(dirname "$0")/../.." && pwd)"
dist="$(cd "$1" && pwd)"
t="$(mktemp -d)"
trap 'rm -rf "$t"' EXIT
mkdir "$t/from"
cp "$dist"/blooddesign-* "$t/from/"
(cd "$t/from" && if command -v sha256sum > /dev/null; then sha256sum blooddesign-*; else shasum -a 256 blooddesign-*; fi > SHA256SUMS)
export BLOODDESIGN_FROM="file://$t/from"
base="/usr/bin:/bin:/usr/sbin:/sbin"
install() { HOME="$1" PATH="$2" sh "$here/tools/install.sh" 2> /dev/null; }
says() { case "$out" in *"$1"*) ;; *) echo "it does not say \"$1\": $out"; exit 1 ;; esac; }
old() { mkdir -p "$(dirname "$1")"; printf '#!/bin/sh\necho "%s"\n' "$2" > "$1"; chmod 755 "$1"; }

out="$(install "$t/new" "$base")"; says "is in $t/new/.local/bin."; says "Add it to your PATH"
version="$("$t/new/.local/bin/blooddesign" version)"
out="$(install "$t/new" "$t/new/.local/bin:$base")"; says "blooddesign $version is in $t/new/.local/bin again."
echo "nothing there, and the same one: ok"

old "$t/a/tools/blooddesign" 0.0.9
out="$(install "$t/a" "$t/a/tools:$base")"; says "went from 0.0.9 to $version"
test "$("$t/a/tools/blooddesign" version)" = "$version"; test ! -e "$t/a/.local/bin/blooddesign"
echo "an older one in another folder: ok"

old "$t/b/source/bin/blooddesign" "Unknown command"; mkdir -p "$t/b/.local/bin"; ln -s "$t/b/source/bin/blooddesign" "$t/b/.local/bin/blooddesign"
out="$(install "$t/b" "$t/b/.local/bin:$base")"; says "from an earlier version to $version"; says "It was a link to $t/b/source/bin/blooddesign"
test "$("$t/b/source/bin/blooddesign")" = "Unknown command"; test ! -L "$t/b/.local/bin/blooddesign"
echo "a link into a source folder: ok"

mkdir -p "$t/c/.local/bin"; ln -s "$t/gone" "$t/c/.local/bin/blooddesign"
out="$(install "$t/c" "$t/c/.local/bin:$base")"; says "went from an earlier version"; test "$("$t/c/.local/bin/blooddesign" version)" = "$version"
echo "a link that leads nowhere: ok"

if [ "$(id -u)" != 0 ]; then
  old "$t/d/system/blooddesign" 0.0.9; chmod 555 "$t/d/system"
  out="$(install "$t/d" "$t/d/system:$t/d/.local/bin:$base")"; says "is in $t/d/.local/bin."; says "still finds another one first: $t/d/system/blooddesign"
  chmod 755 "$t/d/system"
  echo "one that may not be changed: ok"
fi

for f in "$t"/from/blooddesign-*; do echo x >> "$f"; done
if out="$(install "$t/a" "$t/a/tools:$base")"; then echo "a damaged download went in"; exit 1; fi
test "$("$t/a/tools/blooddesign" version)" = "$version"; test "$(ls -A "$t/a/tools")" = blooddesign
echo "a damaged download leaves the old one: ok"
