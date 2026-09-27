#!/usr/bin/env bash
# Create a fresh copy of the fixture app for one eval run.
# Usage: evals/scripts/prepare-run.sh <dest-dir>
# node_modules is symlinked (not copied) so each run is cheap.
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
fixture="$here/fixtures/app"
dest="$1"

if [ ! -d "$fixture/node_modules" ]; then
  (cd "$fixture" && npm install --no-audit --no-fund >/dev/null)
fi

mkdir -p "$dest"
cp "$fixture/package.json" "$fixture/tsconfig.json" "$dest/"
cp -R "$fixture/src" "$dest/src"
ln -sfn "$fixture/node_modules" "$dest/node_modules"
echo "$dest"
