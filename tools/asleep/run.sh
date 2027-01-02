#!/usr/bin/env bash
# Builds Lumen from this checkout (or the one given) with a throwaway key, starts an Android emulator and runs asleep.py on it.
#   tools/asleep/run.sh [source root] [out folder]
# Needs ANDROID_HOME, Java, Node and a computer that can run the emulator, such as GitHub's.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "${1:-$HERE/../..}" && pwd); OUT=${2:-$HERE/../../asleep-out}; mkdir -p "$OUT"; OUT=$(cd "$OUT" && pwd)
export ANDROID_AVD_HOME=$HOME/.android/avd; mkdir -p "$ANDROID_AVD_HOME"
IMAGE="system-images;android-36;google_apis;x86_64"; SDK=$ANDROID_HOME; export PATH=$SDK/platform-tools:$SDK/emulator:$SDK/cmdline-tools/latest/bin:$PATH
W=$(mktemp -d); BT=$(ls -d "$SDK"/build-tools/3[4-9]* | sort -V | tail -1)
for i in 1 2 3; do (yes || true) | sdkmanager --install emulator platform-tools "platforms;android-36" "$IMAGE" > "$W/sdk.log" 2>&1 && break; tail -n 5 "$W/sdk.log"; [ $i = 3 ] && exit 1; sleep 15; done
JAR=$SDK/platforms/android-36/android.jar
keytool -genkeypair -keystore "$W/k" -storepass asleep -alias asleep -keyalg RSA -dname CN=asleep -validity 30 2>/dev/null # never signs a release
pack() { # name, apk without code, classes folder, min api
  mkdir -p "$W/$1-dex"; "$BT/d8" --lib "$JAR" --min-api "$4" --output "$W/$1-dex" $(find "$3" -name '*.class')
  cp "$2" "$W/$1-u.apk"; (cd "$W/$1-dex" && zip -q "$W/$1-u.apk" classes*.dex); "$BT/zipalign" -f 4 "$W/$1-u.apk" "$W/$1.apk"
  "$BT/apksigner" sign --ks "$W/k" --ks-pass pass:asleep "$W/$1.apk"
}
mkdir -p "$W/gen/com/ev/lumen" "$W/cls" "$W/hcls"
echo 'package com.ev.lumen; public final class BuildConfig { public static final String VERSION = "asleep"; public static final int CODE = 1; }' > "$W/gen/com/ev/lumen/BuildConfig.java"
"$BT/aapt2" compile --dir "$ROOT/res" -o "$W/res.zip"
"$BT/aapt2" link -I "$JAR" --manifest "$ROOT/AndroidManifest.xml" -A "$ROOT/assets" "$W/res.zip" --min-sdk-version 31 --target-sdk-version 36 --version-code 1 --version-name asleep --java "$W/gen" --auto-add-overlay -o "$W/lumen-r.apk"
javac -nowarn -source 8 -target 8 -bootclasspath "$JAR" -d "$W/cls" $(find "$ROOT/src" "$W/gen" -name '*.java') 2>&1 | grep -v '^Note\|warning' || true
pack lumen "$W/lumen-r.apk" "$W/cls" 31
"$BT/aapt2" link -I "$JAR" --manifest "$HERE/host/AndroidManifest.xml" -o "$W/host-r.apk"
javac -nowarn -source 8 -target 8 -bootclasspath "$JAR" -d "$W/hcls" "$HERE/host/Host.java" 2>&1 | grep -v '^Note\|warning' || true
pack host "$W/host-r.apk" "$W/hcls" 34
echo no | avdmanager create avd -f -n asleep -k "$IMAGE" -d pixel_6 > "$W/avd.log" 2>&1 || cat "$W/avd.log"
sed -i '/^hw.lcd\|^hw.ramSize\|^hw.cpu.ncore\|^skin\|^disk.dataPartition/d' "$ANDROID_AVD_HOME/asleep.avd/config.ini"
printf 'hw.lcd.width=720\nhw.lcd.height=1600\nhw.lcd.density=280\nhw.ramSize=4096\nhw.cpu.ncore=3\ndisk.dataPartition.size=6G\n' >> "$ANDROID_AVD_HOME/asleep.avd/config.ini"
emulator -avd asleep -no-window -no-audio -no-boot-anim -no-snapshot -no-metrics -gpu swangle_indirect -camera-back none -camera-front none > "$OUT/emulator.log" 2>&1 &
EMU=$!; trap 'kill $EMU 2>/dev/null || true' EXIT
timeout 600 bash -c 'adb wait-for-device; until [ "$(adb shell getprop sys.boot_completed | tr -d "\r")" = 1 ]; do sleep 2; done'
for p in com.google.android.googlequicksearchbox com.android.vending com.google.android.apps.messaging com.google.android.apps.photos com.google.android.youtube com.google.android.apps.maps com.google.android.adservices.api com.google.android.apps.wellbeing; do adb shell pm disable-user --user 0 $p > /dev/null 2>&1 || true; done
for i in $(seq 40); do [ "$(adb shell cat /proc/loadavg | cut -d. -f1)" -lt 4 ] && break; sleep 3; done
python3 "$HERE/asleep.py" "$W/lumen.apk" "$W/host.apk" "$OUT"
