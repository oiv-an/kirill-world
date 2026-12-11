# Kid World (KidTube) — a safe cartoons & games kiosk for Android tablets

One Android app turns a tablet into a locked children's space:

- **🎬 Cartoons** — only the YouTube channels, playlists and videos a parent has approved. No recommendations, no comments, no search, no Shorts.
- **🎮 Games** — 13 offline toddler games built in: puzzles, coloring, connect-the-dots, busy board, color sorting, piano, music, real animal/bird/thing sounds, learning (counting, letters, stories), racing, workshop, car wash, picture cards. Bilingual voice (Russian + English).
- **⏱ Screen time** — daily budget and sessions; "Time is up" screen when it ends.
- **👨‍👩‍👧 Parent panel** — a web page served by the tablet itself. Open it from any phone or computer on the same Wi-Fi. No cloud, no account, no subscription.

All data stays on the tablet. The app talks only to YouTube (to play videos and read channel lists with **your own** free API key).

> 🇷🇺 **Коротко по-русски.** Приложение превращает планшет в детский киоск: мультики только с разрешённых родителем YouTube-каналов, 13 офлайн-игр для малышей, таймер экранного времени. Управление — с телефона или компьютера через веб-панель, которую раздаёт сам планшет (нужна одна Wi-Fi сеть). Установка: скачайте APK из [Releases](https://github.com/oiv-an/kirill-world/releases), откройте ссылку/QR с экрана планшета, вставьте свой бесплатный ключ YouTube (пошаговая инструкция прямо в панели) и добавьте каналы.

## Screenshots

**Child hub** — everything starts here: cartoons and games behind big picture buttons.

![Hub](docs/screenshots/hub.jpg)

**Cartoons** — only approved videos; the feed slides out on the left.

| Player                                          | Feed                                        |
| ----------------------------------------------- | ------------------------------------------- |
| ![Player](docs/screenshots/cartoons-player.jpg) | ![Feed](docs/screenshots/cartoons-feed.jpg) |

**Games** (offline, voiced in Russian and English)

|                                                                                               |                                                                                                  |                                                                                               |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| ![Puzzles](docs/screenshots/puzzle.jpg) **Puzzles** — 40 pictures, 2×2 → 7×7, hints           | ![Coloring](docs/screenshots/coloring.jpg) **Coloring** — 36 pages, fill / brush / stickers      | ![Dots](docs/screenshots/dots.jpg) **Connect the dots** — 16 shapes                           |
| ![Busy board](docs/screenshots/busy.jpg) **Busy board** — doors, switches, real animal sounds | ![Sort](docs/screenshots/sort.jpg) **Colors** — sorting by color, 8 levels                       | ![Piano](docs/screenshots/piano.jpg) **Piano** — free play, animals, songs, "repeat after me" |
| ![Music](docs/screenshots/music.jpg) **Music** — 11 instruments, keys, ✨ magic mode           | ![Sounds](docs/screenshots/sounds.jpg) **Sounds** — 43 real recordings of animals, birds, things | ![Learn](docs/screenshots/learn.jpg) **Learn** — counting, letters, stories                   |
| ![Race](docs/screenshots/race.jpg) **Racing**                                                 | ![Workshop](docs/screenshots/workshop.jpg) **Workshop** — build & fix scenarios                  | ![Car wash](docs/screenshots/carwash.jpg) **Car wash** — 10 vehicles                          |
| ![Pictures](docs/screenshots/collection.jpg) **Pictures** — 420 voiced cards in 20 themes     |                                                                                                  |                                                                                               |

**Parent panel** (opens in any browser on the same Wi-Fi)

| Sources                                        | Remote & timer                               | Settings                                         |
| ---------------------------------------------- | -------------------------------------------- | ------------------------------------------------ |
| ![Sources](docs/screenshots/panel-sources.jpg) | ![Remote](docs/screenshots/panel-remote.jpg) | ![Settings](docs/screenshots/panel-settings.jpg) |

## Quick start

1. **Download** `KidWorld-<version>.apk` from [Releases](https://github.com/oiv-an/kirill-world/releases) on the tablet and install it (Android 8.0+; allow "install unknown apps" when asked). A 10" tablet in landscape is recommended.
2. **Open the app.** With an empty library it shows a **QR code and a link** like `http://192.168.x.x:8080`.
3. **Open that link** on your phone or computer (same Wi-Fi as the tablet). This is the parent panel.
4. **Settings → YouTube API key.** Follow the built-in 5-step guide (Google Cloud → enable *YouTube Data API v3* → create an API key → paste). The key is checked and stored only on the tablet. It is free; the daily quota (10 000 units) is plenty for a family.
5. **Sources** → paste links to channels / playlists / videos you allow → **Refresh**.
6. Optionally set the **daily budget**, **session length** and **child screen language** (Русский / English) in Settings.

The app ships with a starter collection of Russian kids' channels; remove or replace it on the Sources tab.

## Locking the tablet (recommended)

Without extra setup the app uses Android **screen pinning** and an overlay button, which a determined child may get around. For a real kiosk make the app the **device owner** once (requires a computer with `adb`, and the tablet must have **no Google/other accounts** added while you run it):

```sh
adb install KidWorld-<version>.apk
adb shell dpm set-device-owner ru.ivol.kidtube/.kiosk.KioskDeviceAdminReceiver
```

Then the status bar, home and recents are blocked, and only the built-in games can be opened.

**Leaving the kiosk (parent):** hold the floating button for 3 s (or the bottom-right corner for 5 s) and enter the PIN = **current tablet time HHMM** (24 h, e.g. 14:37 → `1437`; the previous minute also works).

To remove device owner later: exit the kiosk and run `adb shell dpm remove-active-admin ru.ivol.kidtube/.kiosk.KioskDeviceAdminReceiver`, or factory-reset.

## Parent panel

| Tab                                 | What it does                                                                                                                                                                            |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Sources**                         | Add YouTube channels, playlists, single videos. Refresh on demand (saves API quota). Disable/enable a source without deleting it. "Batch" = how many new videos the child sees at once. |
| **Playlists**                       | Your own selections, drag to reorder. Tick "show now" to limit the child to them. **♫ Music** playlists play without using screen time.                                                 |
| **Pending / All videos / Problems** | Approve or block individual videos.                                                                                                                                                     |
| **Watched**                         | Videos the child has finished (90% watched); return any to the queue.                                                                                                                   |
| **⬇ Offline**                       | Queue videos for offline viewing (needs the optional downloader on a computer, see below).                                                                                              |
| **Remote**                          | Start/stop a session, add time, play/pause/next, play a specific video, open games.                                                                                                     |
| **History**                         | What was watched and for how long.                                                                                                                                                      |
| **Settings**                        | Child screen language, feed order, switch lock, daily budget, session length, **YouTube API key**, **Download / Load collection file**.                                                 |

The panel header shows tablet battery and connection status.

### Screen time rules

- Video playback and open games use time; pause, the hub screen, music playlists and a turned-off screen do not.
- Each day (tablet time) resets usage; a new session is started by the parent.
- Warnings at 15/10/5/1 minutes, then an opaque "Time is up" screen. The child may press "10 more minutes" up to 3 times a day.
- With **usage access** granted (parent menu → "Set up game tracking") third-party apps are counted too.

### Backups

- The collection is saved with fsync plus a `.bak` copy and 14 daily copies on the tablet; a corrupted file is recovered automatically.
- **Settings → Download collection** saves everything (sources, playlists, moderation, settings — without the API key) to a JSON file. **Load from file** restores it on the same or another tablet.

## Privacy and security

- No analytics, no accounts, no servers of ours. The parent panel is served on the local network only.
- The panel has **no password**: anyone on your Wi-Fi can open it. Use it on a home network you trust.
- Videos play through the official YouTube embedded player (YouTube's own terms and cookies apply).

## Updating

Install a newer APK from Releases over the old one; the collection and settings are kept. Builds published here are signed with the same key, so updates install in place.

## Building from source

Requirements: JDK 17 (newer JDKs fail), Android SDK (compileSdk 34), Gradle.

```sh
cd android
JAVA_HOME=/path/to/jdk17 gradle assembleDebug     # app/build/outputs/apk/debug/app-debug.apk
JAVA_HOME=/path/to/jdk17 gradle assembleRelease   # unsigned unless a release key is configured
```

Optional, all git-ignored:

- `android/key.properties` — release signing: `IVOL_ANDROID_STORE_FILE=/abs/path.jks`, `IVOL_ANDROID_STORE_PASSWORD=…`, `IVOL_ANDROID_KEY_ALIAS=…`, `IVOL_ANDROID_KEY_PASSWORD=…`.
- `.youtube-api-key` — a key baked into **debug** builds only (release builds never contain a key).
- `game/.kw-token` — token for live game updates in debug builds.

Games (`game/web/`, plain HTML/JS) are copied into the APK at build time.

### Developer tools

- `scripts/push-update.sh [tablet-ip]` — build a debug APK and send it to the tablet over Wi-Fi (the tablet shows an "Update" button).
- `KW_HOST=<tablet-ip> node game/tools/kw.mjs push|watch|eval|shot|log` — live-update games without rebuilding.
- `node scripts/offline-worker.mjs [tablet-ip]` — offline downloader: polls the tablet queue, downloads with `yt-dlp` (≤720p mp4) and uploads files to the tablet.
- `scripts/pull-backup.sh [tablet-ip]` — save the collection to `backups/`.
- `tools/wv.cjs` — run JS in the player WebView over adb. Logs: `adb logcat -s KidTubePlayer:I KioskViewModel:W KidTubeUpdate:I`.
- `game/tools/make-voice.mjs`, `fetch-sounds.mjs`, `trim-sounds.mjs` — asset generation (voice via an OpenAI-compatible TTS proxy, sounds from Wikimedia Commons).

## Project structure

```
android/                      Android app (Kotlin, Jetpack Compose, Ktor)
  app/src/main/java/ru/ivol/kidtube/
    KioskActivity.kt, ui/     child kiosk: hub, cartoons, setup screen, time-up screen
    games/                    embedded games WebView + local game server
    kiosk/                    lock task / device owner
    server/                   built-in web server: REST API, WebSocket, YouTube API, storage, updates
  app/src/main/assets/
    panel/                    parent panel (HTML/JS/CSS)
    player.html               YouTube IFrame + offline HTML5 player
    seed-collection.json      starter collection
game/
  web/                        games hub (index.html, games.json, kw.js) and games/*
  public/                     picture cards and themes
  tools/                      live push CLI and asset generators
scripts/                      update push, offline downloader, backup
```

## License

Code: [MIT](LICENSE). Sound recordings come from Wikimedia Commons under CC0 / public domain / CC BY / CC BY-SA; authors are listed in `game/web/sounds/LICENSES.txt` and `game/web/games/piano/sounds/LICENSES.txt`.
