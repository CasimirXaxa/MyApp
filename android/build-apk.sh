#!/usr/bin/env bash
# Build a signed debug APK WITHOUT Gradle, using the classic aapt/dx toolchain.
# Works with a minimal Android SDK (platform android-23 + build-tools).
#
#   ANDROID_SDK=/usr/lib/android-sdk ./build-apk.sh
#
# Output: build/karyaflow-debug.apk
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
SDK="${ANDROID_SDK:-/usr/lib/android-sdk}"
ANDROID_JAR="${ANDROID_JAR:-$SDK/platforms/android-23/android.jar}"
BT="$SDK/build-tools/debian"

pick(){ command -v "$1" >/dev/null 2>&1 && command -v "$1" || echo "$BT/$1"; }
AAPT="$(pick aapt)"; DX="$(pick dx)"; ZIPALIGN="$(pick zipalign)"; APKSIGNER="$(pick apksigner)"

[ -f "$ANDROID_JAR" ] || { echo "android.jar not found at $ANDROID_JAR"; exit 1; }

SRC="$HERE/app/src/main"
OUT="$HERE/build"
rm -rf "$OUT"; mkdir -p "$OUT/gen" "$OUT/classes"

echo "==> 0/6 bundling web assets"
WEB_SRC="$HERE/../frontend"
[ -d "$WEB_SRC" ] || { echo "frontend/ not found at $WEB_SRC"; exit 1; }
ASSETS="$SRC/assets"
rm -rf "$ASSETS"; mkdir -p "$ASSETS/frontend"
cp -R "$WEB_SRC/." "$ASSETS/frontend/"
echo "    bundled $(find "$ASSETS/frontend" -type f | wc -l) files"

echo "==> 1/6 packaging resources"
"$AAPT" package -f -m \
  -M "$SRC/AndroidManifest.xml" \
  -S "$SRC/res" \
  -A "$ASSETS" \
  -I "$ANDROID_JAR" \
  -J "$OUT/gen" \
  -F "$OUT/app-res.apk"

echo "==> 2/6 compiling java"
find "$SRC/java" "$OUT/gen" -name '*.java' > "$OUT/sources.txt"
if ! javac --release 8 -classpath "$ANDROID_JAR" -d "$OUT/classes" @"$OUT/sources.txt" 2>"$OUT/javac.log"; then
  echo "   (--release 8 unavailable, retrying with -source/-target 8)"
  javac -source 8 -target 8 -bootclasspath "$ANDROID_JAR" -classpath "$ANDROID_JAR" \
    -d "$OUT/classes" @"$OUT/sources.txt"
fi

echo "==> 3/6 dexing"
"$DX" --dex --output="$OUT/classes.dex" "$OUT/classes"

echo "==> 4/6 adding classes.dex to apk"
cp "$OUT/app-res.apk" "$OUT/app-unaligned.apk"
( cd "$OUT" && "$AAPT" add app-unaligned.apk classes.dex >/dev/null )

echo "==> 5/6 debug keystore"
KS="$HERE/debug.keystore"
if [ ! -f "$KS" ]; then
  keytool -genkeypair -v -keystore "$KS" -storepass android -keypass android \
    -alias karyaflow -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=KaryaFlow Debug, OU=Dev, O=KaryaFlow, C=IN" >/dev/null 2>&1
fi

echo "==> 6/6 align + sign"
"$ZIPALIGN" -f 4 "$OUT/app-unaligned.apk" "$OUT/karyaflow-debug.apk"
"$APKSIGNER" sign --ks "$KS" --ks-pass pass:android --key-pass pass:android \
  --min-sdk-version 21 "$OUT/karyaflow-debug.apk"
"$APKSIGNER" verify --min-sdk-version 21 "$OUT/karyaflow-debug.apk" && echo "signature OK"

echo ""
echo "Built: $OUT/karyaflow-debug.apk"
ls -la "$OUT/karyaflow-debug.apk"
