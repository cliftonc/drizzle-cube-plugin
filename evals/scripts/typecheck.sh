#!/usr/bin/env bash
# Typecheck an eval run's app copy against the published drizzle-cube types.
# Usage: evals/scripts/typecheck.sh <run-app-dir>
# Exit 0 = compiles. Output (tsc errors) is what graders quote as evidence.
set -uo pipefail
dir="$1"
cd "$dir"
if npx --no-install tsc --noEmit -p . ; then
  echo "TYPECHECK: PASS"
else
  echo "TYPECHECK: FAIL"
  exit 1
fi
