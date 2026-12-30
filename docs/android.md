# The Android app (mobile version)

`android/` is a small app: a full-screen web view (`MainActivity.java`) around the same game files as
the desktop app, which are copied into the APK. It works offline; online games use the network.

The page knows it runs in the app by `window.megacityAndroid` and then plays as the **mobile
version** (`src/platform.js`, `isMobile`). `npm run serve` and http://127.0.0.1:8765/?mobile=1 shows the
same thing in a browser on a PC.

## What is different from the PC version

- **The city without street life.** Buildings, megastructure and streets stand in the plaza as on the
  PC. Cars, set pieces, streetlights, traffic lights and billboards are neither drawn nor loaded, and
  their models aren't in the APK (`LIFE_FILES` / `LIFE_SETS` in `src/local/models.js`, `copyGame` in
  `android/app/build.gradle`). **Settings → Graphics → City** switches the city off, for slower
  phones; the switch also works during a game. The bots' idle breathing is off.
- **Tap a square** (any of the 40) for its stat card, with an ✕ to close it (`src/local/square-card.js`).
  When the player can do something with the square, the card has a button for it, so a stray tap never
  buys or sells. The game's own info cards get an ✕ too.
- **Lying down (landscape)**, a choice with a description shows only its name on the button; a tap opens a
  window with the rest, and only **OK** chooses it (`src/local/choice-text.js`, `openChoice` in `src/local/app.js`).
- **Free camera** (`src/local/free-camera.js`, also on the PC): the camera button on the board, then swipe to
  go round it and pinch to zoom. A short tap still opens a square's card.
- **Layout:** upright the board is on top and the panel below; lying down the panel is on the right.
- **Settings** start at Medium quality and 30 FPS, and leave out window modes, keys and
  Streamer Mode.
- **Benchmark** (Settings → Graphics) works as on the PC, and **Send results** opens the same form in the
  browser. The app adds the chip, RAM, Android version and device model (`Bridge.system()`); the column
  "Window mode" says `mobile, city on` or `city off`. There is no results file: the app keeps the last
  result. Without the street life the numbers don't compare with a PC's.
- **Back** closes what is on top, then leaves the game for the menu (`megacityBack` in `app.js`).
  Leaving the app autosaves, pauses the music and stops a running benchmark.

## Building

Needs JDK 17+ and the Android SDK (Android Studio has both; it can open the `android` folder).

```
cd android
./gradlew assembleDebug      # app/build/outputs/apk/debug/app-debug.apk
./gradlew assembleRelease    # signed if MEGACITY_KEYSTORE and MEGACITY_KEYSTORE_PASSWORD are set
```

GitHub builds it too: **Actions → Build Android app**, then Artifacts on the run's page. That run also
installs the app on an emulator and plays a little (`tools/android/smoke-test.mjs`).

**Version:** online games need the same first two version numbers on every device, so the APK takes the
number of the newest `v*` release tag (or `-PgameVersion=0.2.0`).

**Releases:** when a release is published, `.github/workflows/release-android.yml` builds the APK with the
release's number, signs it and attaches it as `Megacity-Tycoon-<version>.apk`. It needs the two secrets
below; without them the release gets no APK. To redo one: **Actions → Release Android app → Run workflow**
with the release's tag.

**Signing:** Android only installs an update over the game if it has the same signature, so always use
the same keystore (alias `megacity`). It must never be committed: this repository is public. For
signed builds on GitHub, store it as the secrets `ANDROID_KEYSTORE` (base64) and
`ANDROID_KEYSTORE_PASSWORD`.

Needs Android 8 or newer with an up-to-date Android System WebView.
