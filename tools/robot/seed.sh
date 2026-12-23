#!/usr/bin/env bash
# Starts Lumen with 40 days of made-up nights and a few made-up entries (seed.cjs), up to today.
set -euo pipefail
cd "$(dirname "$0")"
F=$(mktemp); TZ=America/Denver node seed.cjs > "$F"
adb shell cmd time_zone_detector set_auto_detection_enabled false > /dev/null 2>&1 || true
adb shell su 0 setprop persist.sys.timezone America/Denver
adb push -q "$F" /data/local/tmp/robot/state.json > /dev/null
D=/data/data/$APP
adb shell "su 0 sh -c 'mkdir -p $D/files && cp /data/local/tmp/robot/state.json $D/files/state.json && chown -R \$(stat -c %u:%g $D) $D/files && chcon -R \$(stat -c %C $D) $D/files'"
