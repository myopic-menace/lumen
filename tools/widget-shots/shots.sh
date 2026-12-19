#!/usr/bin/env bash
# Draws Lumen's four home-screen widgets to PNG files on a computer, with no phone or emulator: the real widget
# classes and layouts run on Robolectric (Android's own drawing code), fed by the widget.json files in fixtures/.
#
#   tools/widget-shots/shots.sh [source root] [output folder]
#
# The source root defaults to this checkout; point it at another checkout (a git worktree of main, say) to draw
# "before" pictures. Output: <fixture>-<widget>-<width>x<height>.png at 3 px per dp, clear outside the widget, and
# tree.txt (each view's text, size and whether it takes a tap), which can be diffed between two versions.
#
# Needs Java 21, Maven, git, and the aapt2 and android.jar that tools/toolchain.sh puts in $TC. The first run
# downloads about 600 MB into ~/.m2. Only github.com and Maven Central are used: androidx.test:monitor, which
# Robolectric needs and Google's Maven alone publishes, is compiled here from its source.
# Not part of build.sh or CI. Nothing here goes into the APK.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "${1:-$HERE/../..}" && pwd)
OUT=${2:-/tmp/lumen-widget-shots/out}
WORK=${WORK:-/tmp/lumen-widget-shots}
TC=${TC:-/root/tc}
M2=${M2:-$HOME/.m2/repository}
SDK=16-robolectric-13921718
ANDROID_TEST=d32bb14109c3a7dcff24166dbdbe5c13acd0825e   # android/android-test, source of androidx.test:monitor
AAPT2=$TC/aapt2dl/aapt2/bin/Linux/aapt2
[ -x "$AAPT2" ] && [ -f "$TC/aj/android-34/android.jar" ] || { echo "Run tools/toolchain.sh first (aapt2 and android.jar are missing from $TC)" >&2; exit 1; }
mkdir -p "$WORK" "$OUT"
q() { grep -vE 'JAVA_TOOL|_JAVA_OPTIONS|^Note' || true; }

# Robolectric's Android: the plain jar to compile against, the instrumented one to run on.
AA=$M2/org/robolectric/android-all/$SDK/android-all-$SDK.jar
[ -f "$AA" ] || mvn -q -B dependency:get -Dartifact=org.robolectric:android-all:$SDK 2>&1 | q
[ -f "$M2/org/robolectric/android-all-instrumented/$SDK-i7/android-all-instrumented-$SDK-i7.jar" ] || mvn -q -B dependency:get -Dartifact=org.robolectric:android-all-instrumented:$SDK-i7 2>&1 | q

# androidx.test:monitor from source. Its two Kotlin files and androidx.annotation/tracing are replaced by stubs/.
if [ ! -f "$M2/local/androidx/test/monitor/1/monitor-1.jar" ]; then
  EP=$M2/com/google/errorprone/error_prone_annotations/2.36.0/error_prone_annotations-2.36.0.jar
  [ -f "$EP" ] || mvn -q -B dependency:get -Dartifact=com.google.errorprone:error_prone_annotations:2.36.0 2>&1 | q
  AT=$WORK/android-test
  if [ "$(git -C "$AT" rev-parse HEAD 2>/dev/null || true)" != "$ANDROID_TEST" ]; then
    rm -rf "$AT"; git init -q "$AT"
    git -C "$AT" fetch -q --depth 1 https://github.com/android/android-test "$ANDROID_TEST"
    git -C "$AT" checkout -q FETCH_HEAD
  fi
  rm -rf "$WORK/monitor"; mkdir -p "$WORK/monitor"
  # runtime/ExposedInstrumentationApi is the on-device twin of the compile-time one in hidden/.
  javac -nowarn -proc:none -cp "$AA:$EP" -d "$WORK/monitor" $(find "$HERE/stubs" -name '*.java') \
    $(find "$AT/runner/monitor/java" -name '*.java' | grep -v 'runtime/ExposedInstrumentationApi') 2>&1 | q
  (cd "$WORK/monitor" && jar cf "$WORK/monitor.jar" .)
  mvn -q -B install:install-file -Dfile="$WORK/monitor.jar" -DgroupId=local.androidx.test -DartifactId=monitor -Dversion=1 -Dpackaging=jar 2>&1 | q
fi

# The app as Robolectric wants it: resources linked into an APK, R.java, the sources, and where to find them.
S=$WORK/stage; rm -rf "$S"; mkdir -p "$S/src/com/ev/lumen" "$S/testres/com/android/tools"
"$AAPT2" compile --dir "$ROOT/res" -o "$S/res.zip"
"$AAPT2" link -I "$TC/aj/android-34/android.jar" --manifest "$ROOT/AndroidManifest.xml" "$S/res.zip" \
  --min-sdk-version 31 --target-sdk-version 36 --version-code 1 --version-name shots --java "$S/src" --auto-add-overlay -o "$S/base.apk"
cp -r "$ROOT/src/com" "$S/src/"
echo 'package com.ev.lumen; public final class BuildConfig { public static final String VERSION = "shots"; public static final int CODE = 1; }' > "$S/src/com/ev/lumen/BuildConfig.java"
printf 'android_merged_manifest=%s\nandroid_resource_apk=%s\nandroid_custom_package=com.ev.lumen\n' "$ROOT/AndroidManifest.xml" "$S/base.apk" > "$S/testres/com/android/tools/test_config.properties"

rm -f "$OUT"/*.png "$OUT/tree.txt"
LOG=$WORK/maven.log
if ! (cd "$HERE" && mvn -B -Dstage="$S" -Dshots.out="$OUT" test) > "$LOG" 2>&1; then
  grep -vE 'JAVA_TOOL|_JAVA_OPTIONS' "$LOG" | grep -E 'ERROR|Exception|Caused by' | head -30 >&2
  echo "✗ widget pictures failed, full log: $LOG" >&2; exit 1
fi
echo "✓ $(ls "$OUT"/*.png | wc -l) widget pictures in $OUT"
