# Task for KidTube (project `ANDROIDE/PLANSHET`): games "Мир Кирилла" inside the kiosk

Copy this whole file into the KidTube agent chat.

## Goal

The child can open the games from KidTube and still cannot leave: no status-bar shade, no app switching, no home screen. From the games the child returns only to KidTube. A parent leaves both apps only through the existing KidTube exit (PIN = current tablet time HHMM, the previous minute is also accepted).

The games are a separate app already installed on the same tablet:

- package `ru.ivol.kirillworld`, launcher activity `ru.ivol.kirillworld.MainActivity` (`launchMode="singleTask"`);
- it shows its own games hub (puzzle, race, picture collection) and runs a local server on port 8090. That port does not conflict with KidTube 8080.

## What to change in KidTube

### 1. Allow the games inside Lock Task Mode

In `kiosk/KioskManager.kt` → `enable()`, the device-owner branch currently allows only KidTube:

```kotlin
dpm.setLockTaskPackages(adminComponent, arrayOf(activity.packageName))
```

Change it to:

```kotlin
dpm.setLockTaskPackages(adminComponent, arrayOf(activity.packageName, "ru.ivol.kirillworld"))
```

Leave the lock-task features at their default values: no status bar, no recents, no home button, no notifications. Without this change Android refuses the launch with "Attempted Lock Task Mode violation" and error code 101. We already saw exactly this.

If KidTube is not the device owner (screen pinning only), launching another app breaks the pinning. In that case report it, and we will decide what to do next. Check `dpm.isDeviceOwnerApp`; it is already logged.

### 2. "Games" button in the child kiosk

- Add a large, well-visible button 🎮 «Игры» on the child screen (feed side), sized for a child's finger.
- Show it only when the games are installed: `packageManager.getLaunchIntentForPackage("ru.ivol.kirillworld") != null`. Add a `<queries><package android:name="ru.ivol.kirillworld"/></queries>` element to the manifest, otherwise Android 11+ hides the package.
- On tap:

```kotlin
val i = packageManager.getLaunchIntentForPackage("ru.ivol.kirillworld")!!
    .putExtra("from", "kidtube")
    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
startActivity(i)
```

  The extra `from=kidtube` is required. With it, the games show a 📺 button on their hub, and the system Back button on the hub returns to KidTube instead of going to the background.
- Pause the current video before starting the games, the same way as for any other app switch.

### 3. Returning from the games

The games return by starting KidTube's launch intent with `FLAG_ACTIVITY_NEW_TASK | FLAG_ACTIVITY_REORDER_TO_FRONT` and then calling `finish()`. `KioskActivity` is `singleTask`, so it simply resumes.

Make sure KidTube does not treat this resume as a "parent unlocked" event. It must not reset the lock, stop the timer or show the PIN screen. The child should land back in the normal kiosk.

### 4. Timer: games use time

Time in the games should use the same session/daily budget as cartoons, like third-party games already do through usage tracking (`ForegroundUsage.kt`). Check that:

- `ru.ivol.kirillworld` is counted as "app in use", not as home or system UI;
- when time runs out while the child is in the games, the existing "Time is up" screen or shield appears over the games, exactly as for other third-party apps. If the overlay cannot cover the games, bring `KioskActivity` to front instead.

### 5. Parent panel (optional, small)

Add a «🎮 Open games» action to the Remote tab: it launches the same intent with `from=kidtube`. This is useful for testing.

## Acceptance checklist (on the tablet)

1. KidTube kiosk → 🎮 → the games hub opens with a 📺 button in the top-left corner.
2. In the games, swiping down from the top does not open the shade, the recents/home gestures do nothing, and another app cannot be opened.
3. 📺 on the hub, or system Back on the hub → back in KidTube, the kiosk is still locked, no PIN screen.
4. The timer runs while in the games; when it expires, "Time is up" covers the games.
5. The parent PIN exit from KidTube still works as before.

## Games side (already done, `ANDROIDE/GAME`)

- `MainActivity` reads extra `from`. JS bridge `Android.launchedFrom()` / `Android.exitApp()`; exit = start KidTube launch intent + `finish()`.
- The hub shows a 📺 button only when `from=kidtube`.
- These changes are in APK build `2.0` (versionCode = build minute) from 2026-12-10 08:44. The update has been sent to the tablet through the app's own updater. Until it is installed, the old version ignores `from`, but it still runs inside the lock once step 1 is done.
