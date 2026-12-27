#!/usr/bin/env bash
# Runs every test file by itself: together they get in each other's way. Some fail in the original too, because they need its
# cloud, a program of its makers or a real browser. These are named below, and only others count.
#   app/test.sh          page and desktop
#   app/test.sh page     only the page
set -uo pipefail
cd "$(dirname "$0")/.."
KNOWN="analytics engine-session-native updater no-bare-external-fetch"
OUT=$(mktemp -d); trap 'rm -rf "$OUT"' EXIT
export OUT KNOWN
mkdir -p "$OUT/home"
page() { (cd "$1" && bun test "$2" >"$OUT/$(basename "$2").log" 2>&1) && return; local n; n=$(basename "$2"); n=${n%%.test.*}
  if [[ " ${KNOWN//$'\n'/ } " == *" $n "* ]]; then echo "known   $2"; else echo "FAILED  $2"; grep '^(fail)' "$OUT/$(basename "$2").log" | head -5; touch "$OUT/bad"; fi; }
desktop() { (cd "$1" && HOME=$OUT/home node --test --test-force-exit "$2" >"$OUT/$(basename "$2").log" 2>&1) && return; local n; n=$(basename "$2"); n=${n%%.test.*}
  if [[ " ${KNOWN//$'\n'/ } " == *" $n "* ]]; then echo "known   $2"; else echo "FAILED  $2"; grep '✖' "$OUT/$(basename "$2").log" | head -5; touch "$OUT/bad"; fi; }
export -f page desktop
(cd apps/app && find tests -maxdepth 1 -name '*.test.ts*' -print0) | xargs -0 -P 6 -I{} bash -c 'page apps/app "$1"' _ {}
[ "${1:-}" = page ] || (cd apps/desktop && find electron -maxdepth 1 -name '*.test.mjs' -print0) | xargs -0 -P 4 -I{} bash -c 'desktop apps/desktop "$1"' _ {}
[ ! -e "$OUT/bad" ] && echo "Nothing fails that doesn't fail in the original."
