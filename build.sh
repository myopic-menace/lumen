#!/usr/bin/env bash
# Lumen build: Gradle-free, same toolchain as Habits and Engram. Tests must pass before the APK is packaged.
set -euo pipefail
VERSION="${VERSION:-0.10.0}"
CODE="${CODE:-13}"
TC=${TC:-/root/tc}
JC=${JSON_CLASSES:-$TC/json/classes}; [ -d "$JC" ] || JC=$TC/json-classes
AJ=$TC/aj/android-36/android.jar
AJRES=$TC/aj/android-34/android.jar  # this aapt2 cannot read the API 35+ resource table
AAPT2=$TC/aapt2dl/aapt2/bin/Linux/aapt2
DX=$TC/bt/common/framework/dx.jar
ZIPALIGN=$TC/bt/linux-x86/bin/zipalign
KS=${LUMEN_KEYS:-/root/lumen-keys}/lumen.p12
PW=$(cat ${LUMEN_KEYS:-/root/lumen-keys}/pass.txt)
cd "$(dirname "$0")"
B=build; rm -rf $B; mkdir -p $B/gen/com/ev/lumen $B/classes $B/res dist

echo "▸ BuildConfig $VERSION ($CODE)"
cat > $B/gen/com/ev/lumen/BuildConfig.java <<JAVA
package com.ev.lumen;
public final class BuildConfig { public static final String VERSION = "$VERSION"; public static final int CODE = $CODE; }
JAVA
sed -i "s/version: '[^']*'/version: '$VERSION'/" assets/web/js/app.js

echo "▸ JS tests"
node test/logic.test.js
node test/store.test.js | tail -1
TZ=America/Denver node test/habits.test.js | tail -1
TZ=America/Denver node test/direction.test.js | tail -1
node test/ui.smoke.js
TZ=America/Denver node test/ring.test.js
TZ=America/Denver node test/native.smoke.js | tail -1
TZ=America/Denver node test/ring-onboarding.smoke.js | tail -1
TZ=America/Denver node test/quiz.test.js | tail -1
TZ=America/Denver node test/hc.test.js | tail -1
node test/voice.test.js | tail -1
TZ=America/Denver node test/lookback.test.js | tail -1

echo "▸ Ring protocol tests (Java)"
mkdir -p $B/ptest
javac -nowarn -d $B/ptest src/com/ev/lumen/RingProto.java test/RingProtoTest.java 2>&1 | grep -v JAVA_TOOL || true
java -cp $B/ptest RingProtoTest 2>&1 | grep -v JAVA_TOOL

echo "▸ GitHub export tests (Java, needs org.json classes: JSON-java compiled into \$JC)"
mkdir -p $B/gtest
javac -nowarn -cp $JC -d $B/gtest src/com/ev/lumen/GitHubExport.java test/GitHubExportTest.java 2>&1 | grep -vE 'JAVA_TOOL|^Note' || true
java -cp $B/gtest:$JC com.ev.lumen.GitHubExportTest 2>&1 | grep -v JAVA_TOOL | tail -1
javac -nowarn -cp $JC -d $B/gtest src/com/ev/lumen/FoodLookup.java test/FoodLookupTest.java 2>&1 | grep -vE 'JAVA_TOOL|^Note' || true
java -cp $B/gtest:$JC com.ev.lumen.FoodLookupTest 2>&1 | grep -v JAVA_TOOL | tail -1

echo "▸ Resources"
$AAPT2 compile --dir res -o $B/res/compiled.zip
$AAPT2 link -I $AJRES --manifest AndroidManifest.xml -A assets $B/res/compiled.zip \
  --min-sdk-version 31 --target-sdk-version 36 --version-code $CODE --version-name $VERSION \
  --java $B/gen --auto-add-overlay -o $B/base.apk

echo "▸ Java"
javac -nowarn -source 8 -target 8 -bootclasspath $AJ -d $B/classes $(find src $B/gen -name '*.java') 2>&1 | grep -vE 'JAVA_TOOL|bootstrap|source value 8|target value 8|To suppress|^warning|^[0-9]+ warning' || true
for c in MainActivity RingLink RingProto Secrets GitHubExport App Phone Widget HealthImport FoodLookup; do test -f $B/classes/com/ev/lumen/$c.class || { echo "Java compile failed: $c"; exit 1; }; done

echo "▸ Dex + package"
java -jar $DX --dex --min-sdk-version=26 --output=$B/classes.dex $B/classes 2>&1 | grep -v JAVA_TOOL || true
cp $B/base.apk $B/unaligned.apk
(cd $B && zip -q -j unaligned.apk classes.dex)
LD_LIBRARY_PATH=$TC/bt/linux-x86/lib64 $ZIPALIGN -p -f 4 $B/unaligned.apk $B/aligned.apk
java -cp $TC/apksig-classes:$TC/sign Sign $KS "$PW" lumen $B/aligned.apk dist/Lumen-$VERSION.apk 2>&1 | grep -v JAVA_TOOL
ls -la dist/Lumen-$VERSION.apk

# RELEASE=1 ./build.sh copies the signed APK to releases/. Committing it to main makes
# .github/workflows/release.yml publish GitHub Release v$VERSION, which Obtainium picks up.
# Older APKs leave releases/ (their GitHub Releases stay). Sign every release with the same key.
if [ "${RELEASE:-0}" = 1 ]; then
  find releases -maxdepth 1 -name 'Lumen-*.apk' ! -name "Lumen-$VERSION.apk" -delete
  cp dist/Lumen-$VERSION.apk releases/
  [ -f releases/notes-$VERSION.md ] || echo "Add releases/notes-$VERSION.md (what changed, in plain words) before committing."
  echo "▸ Release ready: commit releases/ to main to publish v$VERSION"
fi
