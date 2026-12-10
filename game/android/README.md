# Мир Кирилла — Android (v2: games platform)

Installed once; afterwards games are changed over Wi-Fi without reinstalling.

## How it works

- `MainActivity` — full-screen WebView showing `http://127.0.0.1:8090/` (game hub).
- `GameServer` — HTTP server inside the app, port **8090**, also reachable from the home network (`http://<tablet-ip>:8090`). Kept alive by the foreground service `GameService` (starts on boot and after update).
- File lookup order: `filesDir/www` (files pushed from the Mac) → `assets/web` (project `web/`, bundled into APK) → assets root (picture collection from `public/`: `catalog.js`, `img/**`).
- `CollectionActivity` — the old native picture collection, opened from the hub card «Картинки».
- JS bridge `window.Android`: `say(text)` (Russian TTS), `buzz(ms)`, `openCollection()`, `version()`. Shared helpers in `web/kw.js` (sounds via WebAudio, back handling `kw.onBack`).
- No internet links: WebView only navigates inside `127.0.0.1:8090`.

## Remote control API (header `X-Token`, value in `.kw-token`, compiled into the APK)

`GET /api/ping` (no token), `GET /api/files` (md5 list), `PUT|DELETE /api/files/<path>`, `POST /api/reset`, `POST /api/reload`, `POST /api/open`, `POST /api/eval`, `GET /api/shot?scale=0.5`, `GET /api/log`, `PUT /api/apk` (self-update, the parent confirms the system dialog).

Mac CLI: `node tools/kw.mjs ping|push|watch|reload|open|eval|shot|log|reset|apk|serve`. Host via `KW_HOST` (default 192.168.1.124).

## Build

```sh
JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home ANDROID_HOME=/opt/homebrew/share/android-commandlinetools gradle -p android :app:assembleDebug --console=plain
```

versionCode = build minute, so each build installs over the previous one. Debug signature (same as v1, update keeps data).

## First install (once)

- USB: `adb -s 8614XCCEBK00002774 install -r android/app/build/outputs/apk/debug/app-debug.apk`
- Without USB: on the Mac `LAN=1 node tools/kw.mjs serve 8095`, on the tablet open `http://192.168.1.114:8095/kw.apk` in Chrome and install.
- Then open the app once (starts the server), allow notifications if asked. For later `kw.mjs apk` updates Android asks once to allow "Install unknown apps" for this app.
