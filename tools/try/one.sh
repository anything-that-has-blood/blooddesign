#!/bin/sh
# Runs the one file of a release alone, in an empty home: sh tools/try/one.sh dist/blooddesign-macos-arm64
# With PICTURE=1 there has to be a Chrome, and a picture has to come.
set -eu
port="${PORT:-8260}"
t="$(mktemp -d)"
pid=""
end() { code=$?; [ -z "$pid" ] || kill -9 "$pid" 2> /dev/null || true; [ $code = 0 ] || { echo "failed"; tail -20 "$t/log" 2> /dev/null; }; rm -rf "$t" 2> /dev/null || true; exit $code; }
trap end EXIT
mkdir "$t/home" "$t/alone"
cp "$1" "$t/alone/blooddesign"
cd "$t/alone"
unset DATA XDG_DATA_HOME XDG_CACHE_HOME BLOODDESIGN_KEY 2> /dev/null || true
export HOME="$t/home" BLOODDESIGN_ADDRESS="http://127.0.0.1:$port"
get() { if command -v curl > /dev/null; then curl -fs "$1"; else wget -qO- "$1"; fi; }
wait_for() { i=0; until get "$BLOODDESIGN_ADDRESS/health" > /dev/null 2>&1; do i=$((i + 1)); [ $i -lt 100 ] || { echo "it does not answer"; return 1; }; sleep 0.2; done; }

echo "version $(./blooddesign version)"
./blooddesign local --port "$port" > "$t/log" 2>&1 &
pid=$!
wait_for
get "$BLOODDESIGN_ADDRESS/" | grep -q "<title>blooddesign"
test "$(get "$BLOODDESIGN_ADDRESS/engine.wasm" | wc -c)" -gt 100000
echo "the page: ok"
boat="$(./blooddesign new Boat)"
# Wide and deep, which needs a large stack.
{ i=0; while [ $i -lt 60 ]; do printf '<div style="padding:1px">'; i=$((i + 1)); done; i=0; while [ $i -lt 1500 ]; do printf '<p>Ahoy</p>'; i=$((i + 1)); done; i=0; while [ $i -lt 60 ]; do printf '</div>'; i=$((i + 1)); done; } > "$t/deep.html"
./blooddesign draw "$boat" "$t/deep.html" > "$t/drawn"
if grep -q "Not done" "$t/drawn"; then cat "$t/drawn"; exit 1; fi
top="$(printf '<div style="width:300px;height:200px;background:#e33;font-size:30px">Ahoy</div>' | ./blooddesign draw "$boat" | grep -oE '[a-z0-9]+-[0-9]+' | head -1)"
./blooddesign read "$boat" --html | grep -c Ahoy > /dev/null
echo "a design: ok"
if [ "${PICTURE:-}" = 1 ]; then
  # Chrome needs some seconds when it starts for the first time.
  i=0
  until ./blooddesign look "$boat" "$top" -o "$t/boat.png" 2> "$t/why"; do i=$((i + 1)); [ $i -lt 20 ] || { cat "$t/why"; exit 1; }; sleep 1; done
  test "$(head -c 4 "$t/boat.png" | tail -c 3)" = PNG
  echo "a picture: ok"
fi
kill -INT "$pid"; wait "$pid"; pid=""
# The second time nothing is unpacked, and the design is still there.
./blooddesign local --port "$port" > "$t/log" 2>&1 &
pid=$!
wait_for
./blooddesign list | grep -q Boat
test "$(ls -d "$HOME"/.cache/blooddesign/*/ | wc -l)" -eq 1
echo "once more: ok"
# SQLite takes this file away only when the server closes the database, and not when something cuts it off.
closed() { test ! -e "$HOME/.local/share/blooddesign/designyard.db-wal" || { echo "the server did not close its database"; exit 1; }; }
# The programs that it started and that still run. Small images of Linux have no ps, and there one that ended may stay in the list as Z.
running() {
  if [ -r /proc/self/status ]; then
    for one in /proc/[0-9]*; do
      state="$(awk '/^State:/ { s = $2 } /^PPid:/ { p = $2 } END { print p, s }' "$one/status" 2> /dev/null || true)"
      case "$state" in *Z | "") ;; *) echo "${one#/proc/} ${state% *} $(tr '\0' ' ' < "$one/cmdline" 2> /dev/null || true)" ;; esac
    done
  else ps -ax -o pid=,ppid=,args=; fi
}
helpers() { running | awk -v of="$pid" -v what="$1" '$2 == of && index($0, what) { print $1 }'; }
gone() { i=0; while running | awk '{ print $1 }' | grep -qx "$1"; do i=$((i + 1)); [ $i -lt 50 ] || return 1; sleep 0.2; done; }
# A worker that ends comes back.
chat="$(helpers "worker chat" | head -1)"
kill -9 "$chat"
i=0; until [ "$(helpers "worker chat" | wc -l)" -eq 2 ] && ! helpers "worker chat" | grep -qx "$chat"; do i=$((i + 1)); [ $i -lt 50 ] || { echo "the worker does not come back"; exit 1; }; sleep 0.2; done
echo "a worker that ended: ok"
# When it is killed, the programs that it started end too, and leave the port and the folder.
all="$(helpers /server; helpers /worker)"
test "$(echo "$all" | wc -l)" -ge 4
kill -9 "$pid"; wait "$pid" 2> /dev/null || true; pid=""
for one in $all; do gone "$one" || { echo "$one is still there"; exit 1; }; done
closed
./blooddesign local --port "$port" > "$t/log" 2>&1 &
pid=$!
wait_for
./blooddesign list | grep -q Boat
server="$(helpers /server)"
kill -INT "$pid"; wait "$pid"; pid=""
gone "$server"
closed
echo "killed, and started again: ok"
