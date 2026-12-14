#!/usr/bin/env bash
# Builds a signed release APK locally (no EAS, no Expo account).
# Usage: EXPO_PUBLIC_API_URL=https://xyz.example.com [GOOGLE_MAPS_ANDROID_KEY=...] scripts/build-android-apk.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MOBILE="$ROOT/mobile"
REL_DIR="$HOME/.waylo-release"
KEYSTORE="$REL_DIR/waylo-release.keystore"
PROPS="$REL_DIR/signing.properties"
ALIAS="waylo"

die() { echo "error: $*" >&2; exit 1; }

: "${EXPO_PUBLIC_API_URL:?EXPO_PUBLIC_API_URL is required (for example your tunnel URL)}"
export EXPO_PUBLIC_API_URL

# Java 17+
command -v java >/dev/null || die "java not found, install JDK 17 or newer"
JV="$(java -version 2>&1 | head -n1 | sed -E 's/.*"([0-9]+)(\.[0-9]+)*.*/\1/')"
[[ "$JV" =~ ^[0-9]+$ ]] && [ "$JV" -ge 17 ] || die "Java 17+ required, found: $JV"
command -v keytool >/dev/null || die "keytool not found (install a full JDK)"

# Android SDK
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
[ -d "$ANDROID_HOME" ] || die "ANDROID_HOME not found at $ANDROID_HOME"
export ANDROID_SDK_ROOT="$ANDROID_HOME"

if [ -n "${GOOGLE_MAPS_ANDROID_KEY:-}" ]; then
  export GOOGLE_MAPS_ANDROID_KEY
else
  echo "note: GOOGLE_MAPS_ANDROID_KEY not set, maps will be blank in this build"
fi

# Release keystore, created once, outside the repo
umask 077
mkdir -p "$REL_DIR"
chmod 700 "$REL_DIR"
if [ ! -f "$KEYSTORE" ] || [ ! -f "$PROPS" ]; then
  PASS="$(head -c 48 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24)"
  [ "${#PASS}" -ge 16 ] || die "could not generate a password"
  rm -f "$KEYSTORE"
  keytool -genkeypair -v -storetype PKCS12 -keystore "$KEYSTORE" -alias "$ALIAS" \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$PASS" -keypass "$PASS" \
    -dname "CN=Waylo, OU=Mobile, O=Waylo, C=TR" >/dev/null
  printf 'storeFile=%s\nstorePassword=%s\nkeyAlias=%s\nkeyPassword=%s\n' \
    "$KEYSTORE" "$PASS" "$ALIAS" "$PASS" > "$PROPS"
  chmod 600 "$PROPS" "$KEYSTORE"
  echo "created release keystore in $REL_DIR (back it up, losing it blocks app updates)"
fi
prop() { grep "^$1=" "$PROPS" | head -n1 | cut -d= -f2-; }
SF="$(prop storeFile)"; SP="$(prop storePassword)"; KA="$(prop keyAlias)"; KP="$(prop keyPassword)"

cd "$MOBILE"
[ -d node_modules ] || die "mobile/node_modules missing, run npm ci in mobile/ first"

ANDROID_DIR="$MOBILE/android"

# Prebuild only when the native config changed (app.json, app.config.ts, package.json, maps key) or android/ is
# missing: a new API URL alone needs no prebuild, and --clean would throw away the warm android/ build.
STAMP="$(cat app.json app.config.ts package.json 2>/dev/null | sha256sum | cut -c1-16)-$( [ -n "${GOOGLE_MAPS_ANDROID_KEY:-}" ] && printf %s "$GOOGLE_MAPS_ANDROID_KEY" | sha256sum | cut -c1-8 || echo nokey)"
if [ "${WAYLO_PREBUILD:-}" = 1 ] || [ ! -d "$ANDROID_DIR/app" ] || [ "$(cat "$ANDROID_DIR/.waylo-prebuild" 2>/dev/null)" != "$STAMP" ]; then
  echo "== prebuild =="
  # prebuild rewrites the android/ios scripts in package.json; keep the tracked file unchanged
  PKG_BAK="$(mktemp)"
  cp package.json "$PKG_BAK"
  EXPO_NO_GIT_STATUS=1 npx expo prebuild --platform android --clean --no-install
  cp "$PKG_BAK" package.json
  rm -f "$PKG_BAK"
  [ -d "$ANDROID_DIR/app" ] || die "prebuild did not produce $ANDROID_DIR"
  echo "$STAMP" > "$ANDROID_DIR/.waylo-prebuild"
else
  echo "== prebuild skipped (native config unchanged) =="
fi

# EXPO_PUBLIC_API_URL is inlined into the JS bundle, but Metro's transform cache does not key on it: one cache per
# URL, and the bundle task always reruns, so a rebuild for a new URL never ships the old one.
export EXPO_METRO_CACHE_OUTPUT_DIR="$REL_DIR/metro-cache/$(printf %s "$EXPO_PUBLIC_API_URL" | sha256sum | cut -c1-12)"
mkdir -p "$EXPO_METRO_CACHE_OUTPUT_DIR"

# Signing is passed as Gradle properties on the command line plus an init script
# kept in the release dir, so nothing secret lands in the repo or android/ files.
INIT="$REL_DIR/signing.init.gradle"
cat > "$INIT" <<'EOF'
allprojects {
  afterEvaluate { p ->
    if (p.plugins.hasPlugin('com.android.application')) {
      p.android {
        signingConfigs {
          waylorelease {
            storeFile file(System.getenv('WAYLO_STORE_FILE'))
            storePassword System.getenv('WAYLO_STORE_PASSWORD')
            keyAlias System.getenv('WAYLO_KEY_ALIAS')
            keyPassword System.getenv('WAYLO_KEY_PASSWORD')
          }
        }
        buildTypes.release.signingConfig = signingConfigs.waylorelease
      }
    }
  }
}
EOF
chmod 600 "$INIT"

export WAYLO_STORE_FILE="$SF" WAYLO_STORE_PASSWORD="$SP" WAYLO_KEY_ALIAS="$KA" WAYLO_KEY_PASSWORD="$KP"

# Native code is built only for these ABIs. Phones are arm64-v8a; add x86_64 for the emulator.
ABIS="${WAYLO_ANDROID_ABIS:-arm64-v8a}"

echo "== gradle release build ($ABIS) =="
cd "$ANDROID_DIR"
./gradlew --no-daemon --max-workers=2 \
  -Dorg.gradle.jvmargs="-Xmx3g -XX:MaxMetaspaceSize=512m" \
  -Dorg.gradle.workers.max=2 \
  -Pkotlin.compiler.execution.strategy=in-process \
  -PreactNativeArchitectures="$ABIS" \
  -I "$INIT" \
  -x lintVitalAnalyzeRelease -x lintVitalReportRelease -x lintVitalRelease \
  :app:createBundleReleaseJsAndAssets --rerun \
  :app:assembleRelease

APK="$(find "$ANDROID_DIR/app/build/outputs/apk/release" -name '*.apk' | head -n1)"
[ -n "$APK" ] || die "APK not found after build"
# the bundle must carry this build's API URL (Hermes bytecode keeps strings readable); grep -c reads to the end, so
# unzip never hits a closed pipe under pipefail
HITS="$(unzip -p "$APK" assets/index.android.bundle | grep -a -c -F "$EXPO_PUBLIC_API_URL" || true)"
[ "${HITS:-0}" -gt 0 ] || die "the APK bundle does not contain $EXPO_PUBLIC_API_URL"
echo
echo "APK ready: $APK (API $EXPO_PUBLIC_API_URL)"
