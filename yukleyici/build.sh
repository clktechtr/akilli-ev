#!/usr/bin/env bash
# Yukleyiciyi (frontend/yukleyici.html) yeniden uretir. Once bash firmware/build-bin.sh ile .bin dosyalarini uret.
set -euo pipefail
cd "$(dirname "$0")"
[ -d node_modules ] || npm install --no-audit --no-fund
node build.js
