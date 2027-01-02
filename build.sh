#!/usr/bin/env bash
# Lumen build: Gradle-free, same toolchain as Engram. Tests must pass before the APK is packaged.
set -euo pipefail
VERSION="${VERSION:-0.166.0}"
CODE="${CODE:-226}"
TC=${TC:-/root/tc}
JC=${JSON_CLASSES:-$TC/json/classes}; [ -d "$JC" ] || JC=$TC/json-classes
AJ=$TC/aj/android-36/android.jar
AJRES=$TC/aj/android-34/android.jar  # this aapt2 cannot read the API 35+ resource table
AAPT2=$TC/aapt2dl/aapt2/bin/Linux/aapt2
DX=$TC/bt/common/framework/dx.jar
ZIPALIGN=$TC/bt/linux-x86/bin/zipalign
KS=${LUMEN_KEYS:-/root/lumen-keys}/lumen.p12
cd "$(dirname "$0")"

# Signing key guard. Every Lumen release must be signed by the one key whose certificate
# fingerprint is pinned in signing-cert.sha256, or Android refuses to install it as an update.
# Never generate a new key to get past this: restore the owner's existing key instead.
EXPECT=$(tr -d ' \n' < signing-cert.sha256)
keyfail() { echo "✗ SIGNING KEY: $1" >&2
  echo "  Lumen must be signed with the key whose certificate SHA-256 is $EXPECT." >&2
  echo "  Put that key at $KS (alias lumen) and its password in $(dirname "$KS")/pass.txt." >&2
  echo "  Do NOT create a new key: a different key breaks updates for everyone who has Lumen installed." >&2
  exit 1; }
[ -f "$KS" ] || keyfail "no keystore at $KS"
[ -f "$(dirname "$KS")/pass.txt" ] || keyfail "no password file next to $KS"
PW=$(cat "$(dirname "$KS")/pass.txt")
HAVE=$(keytool -list -v -storetype PKCS12 -keystore "$KS" -storepass "$PW" -alias lumen 2>/dev/null | sed -n 's/^[[:space:]]*SHA256: //p' | head -1)
[ -n "$HAVE" ] || keyfail "could not read alias lumen from $KS (wrong password or wrong file)"
[ "$HAVE" = "$EXPECT" ] || keyfail "$KS holds certificate $HAVE, which is not Lumen's key"
echo "▸ Signing key matches $EXPECT"
B=build; rm -rf $B; mkdir -p $B/gen/com/ev/lumen $B/classes $B/res dist

echo "▸ BuildConfig $VERSION ($CODE)"
cat > $B/gen/com/ev/lumen/BuildConfig.java <<JAVA
package com.ev.lumen;
public final class BuildConfig { public static final String VERSION = "$VERSION"; public static final int CODE = $CODE; }
JAVA
sed -i "s/version: '[^']*'/version: '$VERSION'/" assets/web/js/app.js

echo "▸ JS tests"
node test/logic.test.js
node test/css.test.js
TZ=America/Denver node test/optimization.test.js
node test/patterns.test.js
for t in alike food health discover estcap; do TZ=America/Denver node test/math-$t.test.js | tail -1; done
node test/store.test.js | tail -1
node test/past.test.js | tail -1
TZ=America/Denver node test/onefile.smoke.js | tail -1
TZ=America/Denver node test/backup-safe.smoke.js | tail -1
node test/calm.test.js | tail -1
TZ=America/Denver node test/morning-light.smoke.js | tail -1
TZ=America/Denver node test/direction.test.js | tail -1
node test/ui.smoke.js
TZ=America/Denver node test/ring.test.js
TZ=America/Denver node test/native.smoke.js | tail -1
TZ=America/Denver node test/ring-onboarding.smoke.js | tail -1
node test/logfold.smoke.js | tail -1
node test/summary.smoke.js | tail -1
TZ=America/Denver node test/stopped.smoke.js | tail -1
TZ=America/Denver node test/behind.smoke.js | tail -1
TZ=America/Denver node test/shade.smoke.js | tail -1
node test/resume.smoke.js | tail -1
TZ=America/Denver node test/sweep.smoke.js | tail -1
TZ=America/Denver node test/calm.smoke.js | tail -1
TZ=America/Denver node test/quiz.test.js | tail -1
TZ=America/Denver node test/hc.test.js | tail -1
node test/zones.test.js | tail -1
TZ=America/Denver node test/hcwrite.test.js | tail -1
node test/voice.test.js | tail -1
TZ=America/Denver node test/lookback.test.js | tail -1
TZ=America/Denver node test/daily-tags.test.js | tail -1
TZ=America/Denver node test/supp-setup.smoke.js | tail -1
TZ=America/Denver node test/bathroom.test.js | tail -1
TZ=America/Denver node test/sexual.test.js | tail -1
TZ=America/Denver node test/qol.smoke.js | tail -1
TZ=America/Denver node test/hcshare.smoke.js | tail -1
TZ=America/Denver node test/partread.smoke.js | tail -1
TZ=America/Denver node test/qol2.smoke.js | tail -1
TZ=America/Denver node test/bedtime.test.js | tail -1
TZ=America/Denver node test/remtimes.test.js | tail -1
TZ=America/Denver node test/remtimes.smoke.js | tail -1
TZ=America/Denver node test/reminders.smoke.js | tail -1
TZ=America/Denver node test/bp.test.js | tail -1
TZ=America/Denver node test/bp.smoke.js | tail -1
TZ=America/Denver node test/said.test.js | tail -1
TZ=America/Denver node test/quicklog.smoke.js | tail -1
TZ=America/Denver node test/logrows.test.js | tail -1
TZ=America/Denver node test/logrows.smoke.js | tail -1
TZ=America/Denver node test/onelist.smoke.js | tail -1
TZ=America/Denver node test/roadmap.test.js | tail -1
TZ=America/Denver node test/clear.test.js | tail -1
TZ=America/Denver node test/console.smoke.js | tail -1
TZ=America/Denver node test/care.test.js | tail -1
TZ=America/Denver node test/care.smoke.js | tail -1
TZ=America/Denver node test/notice.test.js | tail -1
node test/personal.test.js | tail -1
node test/ingredients.test.js | tail -1
node test/fitwalk.test.js | tail -1
node test/foods.test.js | tail -1
TZ=America/Denver node test/sources.test.js | tail -1
node test/cycle.test.js | tail -1
TZ=America/Denver node test/lives.test.js | tail -1
TZ=America/Denver node test/readiness.test.js | tail -1
node test/altitude.test.js | tail -1
node test/sleepcoach.test.js | tail -1
node test/safety.test.js | tail -1
node test/movement.test.js | tail -1
node test/review.test.js | tail -1
node test/rotation.test.js | tail -1
TZ=America/Denver node test/nightwake.test.js | tail -1
TZ=America/Denver node test/tag-timing.test.js | tail -1
TZ=America/Denver node test/notice.smoke.js | tail -1
node test/helps.test.js | tail -1
node test/longevity.test.js | tail -1
node test/longplan.test.js | tail -1
node test/longlife.test.js | tail -1
TZ=America/Denver node test/longlife.smoke.js | tail -1
node test/longgoal.test.js | tail -1
node test/longturn.test.js | tail -1
node test/longpick.test.js | tail -1
TZ=America/Denver node test/longfront.smoke.js | tail -1
node test/roadone.test.js | tail -1
node test/longday.test.js | tail -1
TZ=America/Denver node test/longroad.smoke.js | tail -1
TZ=America/Denver node test/healthscore.smoke.js | tail -1
TZ=America/Denver node test/activity.test.js | tail -1
TZ=America/Denver node test/activity.smoke.js | tail -1
TZ=America/Denver node test/everyday.smoke.js | tail -1
TZ=America/Denver node test/calmlog.smoke.js | tail -1
TZ=America/Denver node test/polish.smoke.js | tail -1
TZ=America/Denver node test/helps.smoke.js | tail -1
TZ=America/Denver node test/gadgetbridge.test.js | tail -1
node test/adddays.test.js | tail -1
node test/numfmt.test.js | tail -1
TZ=America/Denver node test/phone-sync.smoke.js | tail -1
TZ=America/Denver node test/pull.smoke.js | tail -1
TZ=America/Denver node test/autowalk.test.js | tail -1
node test/burn.test.js | tail -1
TZ=America/Denver node test/readings.smoke.js | tail -1
TZ=America/Denver node test/autowalk.smoke.js | tail -1
TZ=America/Denver node test/workout-hr.smoke.js | tail -1
TZ=America/Denver node test/aishare.test.js | tail -1
TZ=America/Denver node test/ringwhy.test.js | tail -1
TZ=America/Denver node test/ringwhy.smoke.js | tail -1
node test/longstress.test.js | tail -1
TZ=America/Denver node test/strapring.smoke.js | tail -1
TZ=America/Denver node test/speed.smoke.js | tail -1
tools/more-tests.sh

echo "▸ Ring protocol tests (Java)"
mkdir -p $B/ptest
javac -nowarn -d $B/ptest src/com/ev/lumen/RingProto.java test/RingProtoTest.java 2>&1 | grep -v JAVA_TOOL || true
java -cp $B/ptest RingProtoTest 2>&1 | grep -v JAVA_TOOL
javac -nowarn -d $B/dtest src/com/ev/lumen/RingProto.java src/com/ev/lumen/DayHr.java test/DayHrTest.java 2>&1 | grep -v JAVA_TOOL || true
java -cp $B/dtest com.ev.lumen.DayHrTest 2>&1 | grep -v JAVA_TOOL
javac -nowarn -d $B/ftest src/com/ev/lumen/Fired.java test/FiredTest.java 2>&1 | grep -v JAVA_TOOL || true
java -cp $B/ftest com.ev.lumen.FiredTest 2>&1 | grep -v JAVA_TOOL
javac -nowarn -d $B/wtest src/com/ev/lumen/RingPower.java test/RingPowerTest.java 2>&1 | grep -v JAVA_TOOL || true
java -cp $B/wtest com.ev.lumen.RingPowerTest
javac -nowarn -d $B/stest src/com/ev/lumen/StrapProto.java test/StrapProtoTest.java 2>&1 | grep -v JAVA_TOOL || true
java -cp $B/stest com.ev.lumen.StrapProtoTest 2>&1 | grep -v JAVA_TOOL

echo "▸ Simulated ring (Java: the real RingLink against a pretend radio and pretend rings, about a minute)"
mkdir -p $B/rsim
javac -nowarn -d $B/rsim $(find test/ringsim -name '*.java') src/com/ev/lumen/RingLink.java src/com/ev/lumen/RingProto.java 2>&1 | grep -vE 'JAVA_TOOL|^Note' || true
# In parts, side by side: each waits in real time for its pretend ring.
pids=()
for part in 1-6 7-9 10-13 14-16 17 18 19 20-21 22 23; do java -cp $B/rsim com.ev.lumen.RingLinkSim $part > $B/rsim/$part.log 2>&1 & pids+=($!); done
for pid in "${pids[@]}"; do wait "$pid" || { cat $B/rsim/*.log; exit 1; }; done
grep -h "tests passed" $B/rsim/*.log

echo "▸ GitHub export tests (Java, needs org.json classes: JSON-java compiled into \$JC)"
mkdir -p $B/gtest
javac -nowarn -cp $JC -d $B/gtest src/com/ev/lumen/GitHubExport.java test/GitHubExportTest.java 2>&1 | grep -vE 'JAVA_TOOL|^Note' || true
java -cp $B/gtest:$JC com.ev.lumen.GitHubExportTest 2>&1 | grep -v JAVA_TOOL | tail -1
javac -nowarn -cp $JC -d $B/gtest src/com/ev/lumen/FoodLookup.java src/com/ev/lumen/FatSecret.java test/FoodLookupTest.java 2>&1 | grep -vE 'JAVA_TOOL|^Note' || true
java -cp $B/gtest:$JC com.ev.lumen.FoodLookupTest 2>&1 | grep -v JAVA_TOOL | tail -1
javac -nowarn -cp $JC -d $B/gtest src/com/ev/lumen/VaultCrypto.java test/VaultTest.java 2>&1 | grep -vE 'JAVA_TOOL|^Note' || true
java -cp $B/gtest:$JC com.ev.lumen.VaultTest 2>&1 | grep -v JAVA_TOOL | tail -1

echo "▸ Simulated backup (Java: the real Vault from one pretend phone to another)"
mkdir -p $B/bsim
javac -nowarn -cp $JC -d $B/bsim $(find test/ringsim/android test/backupsim -name '*.java') src/com/ev/lumen/{Vault,VaultCrypto,Keep,StateDisk,App,RingLink,RingProto}.java 2>&1 | grep -vE 'JAVA_TOOL|^Note' || true
java -cp $B/bsim:$JC com.ev.lumen.BackupSim 2>/dev/null

echo "▸ Simulated chest strap (Java: the real Live against a pretend strap and ring)"
mkdir -p $B/ssim
javac -nowarn -cp $JC -d $B/ssim $(find test/ringsim test/strapsim -name '*.java') src/com/ev/lumen/{RingLink,RingProto,Strap,StrapProto,Live}.java 2>&1 | grep -vE 'JAVA_TOOL|^Note' || true
pids=()
for part in 1 2 3 4; do java -cp $B/ssim:$JC com.ev.lumen.StrapSim $part > $B/ssim/$part.log 2>/dev/null & pids+=($!); done
for pid in "${pids[@]}"; do wait "$pid" || { cat $B/ssim/*.log; exit 1; }; done
grep -h "tests passed" $B/ssim/*.log

echo "▸ Resources"
$AAPT2 compile --dir res -o $B/res/compiled.zip
$AAPT2 link -I $AJRES --manifest AndroidManifest.xml -A assets $B/res/compiled.zip \
  --min-sdk-version 31 --target-sdk-version 36 --version-code $CODE --version-name $VERSION \
  --java $B/gen --auto-add-overlay -o $B/base.apk

echo "▸ Java"
javac -nowarn -source 8 -target 8 -bootclasspath $AJ -d $B/classes $(find src $B/gen -name '*.java') 2>&1 | grep -vE 'JAVA_TOOL|bootstrap|source value 8|target value 8|To suppress|^warning|^[0-9]+ warning' || true
for c in MainActivity RingLink RingProto Secrets GitHubExport App Phone Widget HealthWidget HealthImport FoodLookup ShareFile; do test -f $B/classes/com/ev/lumen/$c.class || { echo "Java compile failed: $c"; exit 1; }; done

echo "▸ Dex + package"
java -jar $DX --dex --min-sdk-version=26 --output=$B/classes.dex $B/classes 2>&1 | grep -v JAVA_TOOL || true
cp $B/base.apk $B/unaligned.apk
(cd $B && zip -q -j unaligned.apk classes.dex)
LD_LIBRARY_PATH=$TC/bt/linux-x86/lib64 $ZIPALIGN -p -f 4 $B/unaligned.apk $B/aligned.apk
java -cp $TC/apksig-classes:$TC/sign Sign $KS "$PW" lumen $B/aligned.apk dist/Lumen-$VERSION.apk 2>&1 | { grep -v JAVA_TOOL || true; }  # Sign prints nothing on a clean JVM
python3 -I tools/apk-cert.py dist/Lumen-$VERSION.apk --expect "$EXPECT" >/dev/null || { rm -f dist/Lumen-$VERSION.apk; exit 1; }
echo "▸ Signed APK verified against signing-cert.sha256"
ls -la dist/Lumen-$VERSION.apk

# RELEASE=1 ./build.sh copies the signed APK to releases/. Committing it to main makes
# .github/workflows/release.yml publish GitHub Release v$VERSION, which Obtainium picks up.
# Older APKs leave releases/ (their GitHub Releases stay). The release workflow re-checks the
# signer against signing-cert.sha256 and refuses to publish a mismatch.
if [ "${RELEASE:-0}" = 1 ]; then
  find releases -maxdepth 1 -name 'Lumen-*.apk' ! -name "Lumen-$VERSION.apk" -delete
  cp dist/Lumen-$VERSION.apk releases/
  [ -f releases/notes-$VERSION.md ] || echo "Add releases/notes-$VERSION.md (what changed, in plain words) before committing."
  echo "▸ Release ready: commit releases/ to main to publish v$VERSION"
fi
