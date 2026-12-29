#!/bin/bash
# Starts `blooddesign serve` in its container, as a user without rights. The settings are the environment of the container, and
# `blooddesign serve init` writes a file that explains each one: see HOSTING.md. For what is not set, this has other defaults:
export ADDRESS="${ADDRESS:-0.0.0.0}" PORT="${PORT:-8080}" CHROME_SANDBOX="${CHROME_SANDBOX:-0}" HOME=/tmp
set -euo pipefail
mkdir -p "$DATA"
if [ "$(id -u)" = 0 ]; then
  # A new volume belongs to root. The service gets its folder, and then runs without any rights beyond that.
  chown -R app "$DATA"
  exec setpriv --reuid=app --regid=app --clear-groups --bounding-set=-all --no-new-privs ./blooddesign serve "$@"
fi
exec ./blooddesign serve "$@"
