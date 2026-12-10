# Kirill World (KidTube) — unified kids' cartoons & games kiosk for Android tablets

Everything lives inside a single locked Android app on the tablet: the child hub (**cartoons + offline games**) plus a built-in Ktor web server with the parent panel and Wi-Fi live updates.
From your computer you only need a browser.

- Parent panel: **http://`<tablet-ip>`:8080** (shown in the tablet notification)
- Child hub (`game/web/index.html`): opens first with **🎬 Cartoons**, **🧩 Puzzles**, **🏎 Racing**, **🔧 Workshop** (18 interactive build/fix scenarios across 4 worlds), and **🖼 Pictures** (20 themes / 420 illustrated cards with voice).
- Kiosk cartoons mode: feed on the left, YouTube / offline HTML5 player on the right. Pressing `🏠` or system Back returns to the hub without leaving the locked `KioskActivity` window. Exit: hold the floating button for 3 s (or bottom-right corner for 5 s) + parent PIN.

## Floating button and the shared tablet timer

After granting "Display over other apps", a draggable button is visible. Hold it **3 seconds → parent PIN → menu**. The PIN is the current tablet time HHMM (24 h, e.g. 14:37 → 1437); the previous minute is also accepted. The same PIN is used to exit the kiosk.

- **15 / 30 / 45 / 60 minutes** or a custom **1–600 minutes**: replaces the remaining time. In KidTube only regular video playback uses time. Pause, buffering, stop, the home screen and a turned-off screen do not. Open third-party apps (including games) use time even without touches.
- **"Set up game tracking"** in the parent menu: grant KidTube Android usage access once. Without it KidTube video is still tracked, but third-party games are not; a warning is shown in the menu. After the PIN the shield is lifted for at most 2 minutes for setup; the budget does not change. Game/home switching is detected in about a second; system settings and Android UI are excluded. Pauses inside third-party apps are not detected.
- **"Add 15 minutes"**: always increases the available time, even after the day is used up; raises the daily budget if needed. The no-timer mode was removed. Music from KidTube music playlists (including paused) does not use time, but an open third-party game is counted regardless of music. Third-party music is not detected automatically.
- **"Lock touches"**: a transparent shield, playback continues. Separate from the timer. The button and PIN entry stay available; entering again lets you restore touches. Releases by itself after 1 minute.
- When time is up, an opaque "Time is up" screen appears. Extension on the tablet only after the PIN; time can also be granted from the trusted web panel. Foreign audio is not stopped automatically. The child can press "Continue for 10:00 more" up to 3 times a day.
- Mode, remaining time, button position and the local lock are persisted. While the device is off or the service is not running, time is not used; after a crash the last asynchronous write may be lost.
- One source of state for the panel, kiosk and overlay: daily usage and the manually granted session remainder. Both counters stop on video pause and the home screen. When the session or budget runs out, touches are locked. A parent grant extends the budget when needed. Watched-video tracking and feed batches are unaffected.
- The old three-finger gesture and the notification action open PIN entry; they do not remove protection. The menu closes after a minute or when the screen turns off; five wrong PINs cause a 30-second pause.
- Local mode does not depend on the panel connection. Only the remote touch lock has a safety net: 60 seconds without a panel heartbeat removes it, but not the local lock or an expired timer.

This is **not a strict system kiosk**: Android may hide overlays in protected windows; the system shade, navigation and force-stop remain limitations of regular app permissions.

## Panel features

- **Sources**: YouTube channels, playlists, single videos (by link). New videos are fetched only with the "Refresh" button (per source or all), to save YouTube API quota. Each source in the list has a **"Disable / Enable"** button: no need to open it, no confirmation, no video deletion. Disabled sources stay in place with a clear mark; their videos are hidden from the child feed, random mode and playlists, including duplicates in other sources. The child finishes the current video. Re-enabling keeps the previous per-video moderation.
- **Playlists**: custom selections, reordered by dragging. The "show now" checkbox: the child sees only checked playlists. No checkboxes: the whole collection.
- **All videos / Pending approval / Problems**: moderation. Click a thumbnail to open the video on YouTube on the Mac.
- **Remote**: watch time (session: start / +15 minutes / end), play/pause/next, play a video on the tablet.
- **Settings**: switch lock after picking a video (sec), sorting, YouTube API key.
- **Tablet battery**: percentage and charging status in the header next to "tablet online", on all tabs. At ≤20% without charging there is a warning (blinking favicon and tab title), at ≤10% it is red. If the cable is plugged in but not charging, the warning stays. Updated every 15 seconds regardless of the kiosk; on connection loss or no fresh data for more than 45 seconds the old percentage is hidden. The warning does not stop playback.
- **"💾 Download backup"**: downloads the collection autosave (`kidtube-YYYY-MM-DD.json`).

For the child: only the floating button shows remaining time; the kiosk shows warnings at 15/10/5/1 min and "Time is up" at the end. Videos resume where they stopped.

Each new day (tablet time) resets daily usage and additions. The base budget is kept, but access does not open by itself: the parent grants a new session. If "no daily limit" was set before, migration sets a 180-minute budget; this is not a hard cap for parent additions.

## Video batches and watched videos

In **"Sources"** set the **"Batch"** field, e.g. **10**; it saves automatically. This limits the child feed, not the number of videos loaded from YouTube. Allowed values: **1–1000** (0 is not allowed).

- A batch is fixed: after watching three of ten, seven remain. A new batch appears when the current one is used up. Hidden/unavailable videos do not delay it. Changing the size starts a new batch from unwatched videos.
- Watched videos are excluded from the child feed, random mode and video playlists, including duplicates. Old "finished" marks are kept.
- A view counts after **90% of unique played seconds**, based on short sequential player messages. Opening, pausing, seeking to the end and replaying one fragment do not count as a full view. The current video can be finished even though it is already removed from the choice.
- Batches and progress are stored on the tablet. Partial progress is written every 10 seconds and on pause/video change/disconnect; on sudden power loss the last seconds may be lost.
- The parent **"Watched"** tab lists watched videos of the current collection with **"Return to queue"**. Returning removes the watched mark, but not blocks or moderation. There is no automatic second round: when new available videos run out, add more or return selected ones.
- New batches follow the sort setting. With active video playlists, batches are picked from their videos; in random mode, from approved ones. Music is not counted as watching and is not limited by child batches.
- The child feed is shuffled so that two videos of the same channel are not adjacent when possible.

## Music without using time

On the **"Playlists"** tab choose the **"♫ Music"** type when creating, or change the type of an existing playlist. In the add field you can paste a single video, a **whole channel** (including an @handle/videos address) or a **YouTube playlist**. All videos available through the YouTube API are added without duplicates; Shorts are excluded, private/deleted videos may not be returned by the API. Music import keeps only tracks of 30 minutes or longer. A large channel may take several minutes. This is a one-time import: paste the link again to add new uploads. Works for the "Video" type too. The "+ to playlist" button in the catalog is also available. **"Play music"** starts the queue on the tablet; "To tablet" on a track starts from that place in the queue.

- Music tracks are hidden from the child in all selections and random mode, even if present in a video playlist.
- Only the parent controls music: pause, resume, next/previous, volume and stop via the remote. The tablet shows a music screen without child controls.
- The top card has a seek bar with position/duration and a "From start" (0:00) button for music and video. Seeking does not add watch minutes. Without a connection or known duration the control is unavailable.
- Music does not use session minutes or the daily limit and does not add to watch statistics. It is available even when cartoon time is over. The nightly day reset still applies; access does not resume automatically.
- To return to cartoons, stop the music or start a regular video from the panel (header button "▶ Back to video"): the saved remainder is used again while the tablet is in use. The end of the music queue does not start cartoons by itself.
- This is playback inside the open KidTube, not a separate background audio player: minimizing the app pauses the music. After a restart music does not start by itself. During music the screen dims to 5% after 30 s idle; the first touch only restores brightness.

## Offline cartoons (no internet)

- Panel tab **"⬇ Offline"**: paste a YouTube video or playlist link and press **"⬇ Download"**, or press **"⬇ Offline"** on any video card (All videos, source detail, playlists).
- The Mac downloader must be running: `node scripts/offline-worker.mjs [tablet IP]`. It polls the tablet queue, downloads with `yt-dlp` (max 720p, h264/aac mp4) into `offline-cache/` and uploads mp4 + thumbnail to the tablet. The tab shows whether the downloader is running, the queue with progress and free space.
- Files live in the app's external files dir (`Android/data/ru.ivol.kidtube/files/offline`). In the child feed they are the first group **"📥 Offline cartoons"** and play through a local HTML5 player (no YouTube needed). Timer rules apply as for normal videos; offline videos auto-advance only to other offline videos.

## Collection safety

- `collection.json` is written with fsync; the previous intact version goes to `collection.json.bak`; daily copies are kept for 14 days in `collection-backups/`. A corrupted or empty file is recovered automatically from the copies.
- `collection-autosave.json` is rewritten only when something is added (source, playlist, playlist videos) or when it is missing.
- Local copy on the Mac: `scripts/pull-backup.sh [IP]` saves `backups/kidtube-collection.json`.
- Restore: `curl -X POST --data-binary @backups/kidtube-collection.json http://192.168.1.124:8080/api/backups/import`

## Build and install

JDK 17 is required (25 does not work).

```sh
cd android && JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home gradle assembleDebug --console=plain
```

First install over USB:

```sh
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb shell am start -n ru.ivol.kidtube/.KioskActivity
```

After that, update the full APK over Wi-Fi (the tablet shows an "Update" button; also available in the parent menu):

```sh
scripts/push-update.sh            # or scripts/push-update.sh <tablet IP>
```

For instant live updates of HTML/JS/CSS games (`game/web/`) over Wi-Fi without rebuilding the APK (requires a token in `game/.kw-token` matching the build):

```sh
KW_HOST=<tablet IP> node game/tools/kw.mjs push
```

The first time, Android asks to allow the app to "install unknown apps".

## Optional local secret files (git-ignored)

- `.youtube-api-key` — optional default YouTube Data API v3 key injected into `BuildConfig.YOUTUBE_API_KEY` at build time (can also be configured in the parent panel Settings tab).
- `game/.kw-token` — shared token for `/api/kw/*` live game push/reload endpoints.

## Debugging

- `tools/wv.cjs` runs JS inside the WebView player over adb: `node tools/wv.cjs '<js>' [shot.png]`
- `game/tools/kw.mjs` runs `ping`, `push`, `watch`, `eval`, `shot`, `log` over Wi-Fi against the embedded games WebView.
- `tools/podborka.json` is the original video selection (can be uploaded via `POST /api/sources/batch`).
- Logs: `adb logcat -s KidTubePlayer:I KioskViewModel:W KidTubeUpdate:I`

## Structure

```
android/                          Android app (Kotlin, Jetpack Compose, Ktor)
  app/src/main/java/ru/ivol/kidtube/
    KioskActivity.kt, KioskViewModel.kt, ui/   — unified child kiosk (hub + cartoons)
    games/                                     — embedded games WebView, JS bridge & /api/kw/* live push
    server/                                    — built-in Ktor server: API, WebSocket, sessions, offline library, auto-update
  app/src/main/assets/
    panel/                                     — parent panel (HTML/JS)
    player.html                                — YouTube IFrame + local HTML5 offline video player
    seed-collection.json                       — seed cartoon collection
game/                             Embedded HTML5 games & assets synced into APK at build time
  web/                            Hub (index.html, games.json, kw.js) + games (workshop, pictures, race, puzzle)
  public/                         Shared static game art & themes
  tools/                          kw.mjs Wi-Fi live push CLI & asset generation utilities
scripts/push-update.sh            build + upload APK update to the tablet over Wi-Fi
scripts/offline-worker.mjs        optional yt-dlp downloader worker for offline cartoons
scripts/pull-backup.sh            download the collection backup
tools/                            debugging scripts
```
