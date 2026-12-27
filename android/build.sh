#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
ROOT="$(realpath ..)"
BT="${ANDROID_BUILD_TOOLS:-$ROOT/toolchain/build-tools/android-15}"
SDK="${ANDROID_JAR:-$ROOT/toolchain/platform/android-35/android.jar}"
JDK="${JAVA_HOME:-$ROOT/toolchain/jdk/usr/lib/jvm/java-21-openjdk-amd64}"
export JAVA_HOME="$JDK" PATH="$JDK/bin:$PATH"
(cd "$ROOT" && node assemble-tools.mjs)
mkdir -p build/classes build/dex build/assets build/generated/com/yourpuppy/social
node "$ROOT/scripts/android-origin.mjs" build/generated/com/yourpuppy/social/OriginConfig.java
cp "$ROOT/client/"{index.html,style.css,cache.js,app.js,tool-modules.js,tools.css} build/assets/
"$BT/aapt2" compile --dir res -o build/resources.zip
"$BT/aapt2" link -o build/base.apk -I "$SDK" --manifest AndroidManifest.xml -A build/assets build/resources.zip
"$JDK/bin/javac" --release 8 -classpath "$SDK" -d build/classes src/com/yourpuppy/social/*.java build/generated/com/yourpuppy/social/OriginConfig.java
"$BT/d8" --min-api 26 --lib "$SDK" --output build/dex $(find build/classes -name '*.class')
(cd build/dex && zip -q ../base.apk classes.dex)
"$BT/zipalign" -f 4 build/base.apk build/aligned.apk
"$BT/apksigner" sign --ks "$SOCIAL_KEYSTORE" --ks-key-alias "${SOCIAL_KEY_ALIAS:-puppy-social}" --ks-pass env:SOCIAL_KEY_PASSWORD --key-pass env:SOCIAL_KEY_PASSWORD --out build/Puppy-Live-Social-21.apk build/aligned.apk
"$BT/apksigner" verify --verbose --print-certs build/Puppy-Live-Social-21.apk
"$BT/aapt2" dump badging build/Puppy-Live-Social-21.apk | head -12
