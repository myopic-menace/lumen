#!/bin/bash
# The tests in test/ that build.sh does not name one by one, four at a time (about a minute). Stops the build when one fails.
cd "$(dirname "$0")/.."; out=$(mktemp -d)
for f in test/*.test.js test/*.smoke.js; do grep -q "$f" build.sh || [[ $f == test/math-* ]] || echo "$f"; done | TZ=America/Denver xargs -P 4 -I{} bash -c 'node {} > "'"$out"'/$(basename {})" 2>&1 || echo {} >> "'"$out"'/failed"'
if [ -s "$out/failed" ]; then while read -r f; do echo "FAIL $f"; tail -20 "$out/$(basename "$f")"; done < "$out/failed"; rm -rf "$out"; exit 1; fi
echo "$(ls "$out" | wc -l) more test files passed"; rm -rf "$out"
