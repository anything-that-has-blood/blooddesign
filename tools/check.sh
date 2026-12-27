#!/bin/sh
# Everything that has to hold before a change goes out.
set -eu
cd "$(dirname "$0")/.."
. tools/env.sh
blood pkg fetch
blood check
blood test
(cd web && npm ci --no-audit --no-fund && npm run check && npm test)
