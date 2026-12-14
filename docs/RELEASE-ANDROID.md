# Waylo Android release APK

## What it is
A signed, standalone Android app file (APK) of the Waylo mobile app. It runs without Expo Go and without Metro. It is built on this machine, not in the EAS cloud.

## Build it
Needs JDK 17+, the Android SDK (default `~/Android/Sdk`, or set `ANDROID_HOME`) and `npm ci` done in `mobile/`.

```
EXPO_PUBLIC_API_URL=https://your-server.example.com \
GOOGLE_MAPS_ANDROID_KEY=optional-key \
scripts/build-android-apk.sh
```

Native code is built for `arm64-v8a` only (every current phone). For the x86_64 emulator as well, set `WAYLO_ANDROID_ABIS=arm64-v8a,x86_64`.

The script runs the Expo prebuild, signs with a keystore it creates once in `~/.waylo-release/` (outside the repo, files are mode 0600), then runs Gradle with limited memory (3 GB heap, no daemon, 2 workers). It prints the APK path at the end, under `mobile/android/app/build/outputs/apk/release/`. The `mobile/android/` folder is generated and git-ignored.

Back up `~/.waylo-release/`. Without the same keystore, a phone will refuse to update an installed Waylo.

## Install on a phone
1. Copy the APK to the phone (USB, cloud drive, or `adb install path/to/app-release.apk`).
2. Open it on the phone. When asked, allow installs from this source (the file manager or browser you used).
3. Confirm the install.

## What real use needs
- A stable server address. The API URL is baked into the APK at build time, so a changing tunnel URL means a rebuild each time. Use a fixed domain.
- Use https. Plain http is blocked by Android for non-local addresses.
- A Google Maps Android key (`GOOGLE_MAPS_ANDROID_KEY`) for the in-app hotel maps. Without it the APK shows no map: the hotel page keeps the address and "Haritada açın" (opens the phone's maps app) and hotel results stay a list. Expo Go draws maps without a key.
- Later: EAS builds, and a Play Store account for store distribution.
- Links like `https://waylo.example.com/...` open the app only when that domain is real and serves the Android asset links file. The `waylo://` scheme works now.

## Known limits
- Push notifications are off. Remote push on Android needs Firebase (FCM) set up later. The app skips push registration cleanly and does not crash.
- The package is `com.waylo.app`, version 1.0.0 (code 1). Bump `versionCode` in `mobile/app.json` for each new build you hand out.
