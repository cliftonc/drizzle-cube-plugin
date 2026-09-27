#!/usr/bin/env bash
# Validate a query JSON file against the fixture's reference cubes (golden/cubes.ts)
# and print the generated SQL. No database connection is opened.
# Usage: evals/scripts/validate-query.sh <query.json>
# Exit 0 = valid ("VALIDATE: PASS"), 1 = invalid (errors printed).
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
file="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
cd "$here/../fixtures/app" && npx --no-install tsx golden/validate-query.ts "$file"
