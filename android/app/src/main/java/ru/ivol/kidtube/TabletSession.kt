package ru.ivol.kidtube

import android.content.Context
import android.content.BroadcastReceiver
import android.content.Intent
import android.content.IntentFilter
import android.os.PowerManager
import android.os.SystemClock
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.time.LocalDate

/** Single time balance: parent grants plus capped screen-off refill within the daily budget. */
object TabletSession {
    data class State(
        val enabled: Boolean = true,
        val unlimited: Boolean = false,
        val remainingMs: Long = 0,
        val paused: Boolean = true,
        val dayLimitMs: Long = 0,
        val dayWatchedMs: Long = 0,
        val musicPlaying: Boolean = false,
    ) {
        val expired get() = enabled && remainingMs <= 0
        val active get() = enabled && !expired
        val seconds get() = ((remainingMs + 999) / 1000).toInt()
        val dayExhausted get() = dayWatchedMs >= dayLimitMs
    }
    private val mutableState = MutableStateFlow(State())
    val state = mutableState.asStateFlow()
    private var context: Context? = null
    private var lastTick = 0L
    private var interactive = false
    val screenOn get() = interactive
    private var day = ""
    private var baseMs = 180 * 60_000L
    private var budgetMs = 0L
    private var watchedMs = 0L
    private var sessionMs = 0L
    private var musicUntil = 0L
    private var videoUntil = 0L
    private var kioskVisible = false
    private var embeddedGamePlaying = false
    private var externalActive = false
    private const val AUTO_CAP_MS = 30 * 60_000L
    /** After time runs out, screen-off refill must save this much before the child can watch again. */
    const val RESTART_MIN_MS = 5 * 60_000L
    private var lockedOut = false
    const val CHILD_EXT_MINUTES = 10
    const val CHILD_EXT_PER_DAY = 3
    private var childExtUsed = 0
    private var restMs = 0L
    private var refillRemainder = 0L
    private val receiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            synchronized(this@TabletSession) {
                tick()
                val screenOn = intent.action == Intent.ACTION_SCREEN_ON
                if (screenOn || interactive) {
                    restMs = 0L
                    refillRemainder = 0L
                }
                interactive = screenOn
                if (!interactive) { videoUntil = 0; externalActive = false }
                publish(); save(sync = true)
            }
        }
    }

    @Synchronized fun start(ctx: Context) {
        if (context != null) return
        context = ctx.applicationContext
        val prefs = ctx.getSharedPreferences("kidtube_tablet_session", Context.MODE_PRIVATE)
        interactive = (ctx.getSystemService(Context.POWER_SERVICE) as PowerManager).isInteractive
        val today = LocalDate.now().toString()
        if (prefs.getInt("schema", 0) >= 2) {
            day = prefs.getString("day", today) ?: today
            baseMs = prefs.getLong("base", baseMs)
            budgetMs = prefs.getLong("budget", baseMs)
            watchedMs = prefs.getLong("watched", 0).coerceAtLeast(0)
            sessionMs = prefs.getLong("remaining", 0).coerceAtLeast(0)
            childExtUsed = prefs.getInt("childExtUsed", 0).coerceIn(0, CHILD_EXT_PER_DAY)
            lockedOut = prefs.getBoolean("lockedOut", false)
        } else {
            val old = ctx.getSharedPreferences("kidtube_session", Context.MODE_PRIVATE)
            day = today
            watchedMs = if (old.getString("dayKey", "") == today) old.getLong("watchedTodayMs", 0).coerceAtLeast(0) else 0
            sessionMs = if (prefs.getBoolean("enabled", false)) {
                if (prefs.getBoolean("unlimited", true)) 0 else prefs.getLong("remaining", 0).coerceAtLeast(0)
            } else if (old.getString("dayKey", "") == today && old.getBoolean("active", false) && !old.getBoolean("unlimited", false)) {
                if (old.getBoolean("paused", true)) old.getLong("pausedRemainingMs", 0).coerceAtLeast(0)
                else (old.getLong("endsAt", 0) - System.currentTimeMillis()).coerceAtLeast(0)
            } else 0
            budgetMs = maxOf(baseMs, watchedMs + sessionMs)
        }
        lastTick = SystemClock.elapsedRealtime()
        val wasResting = prefs.getInt("schema", 0) >= 3 && prefs.getBoolean("resting", false)
        val offlineRest = if (wasResting) {
            (System.currentTimeMillis() - prefs.getLong("savedAt", System.currentTimeMillis()))
                .coerceIn(0L, AUTO_CAP_MS * 4)
        } else 0L
        restMs = if (wasResting) (prefs.getLong("restMs", 0) + offlineRest).coerceIn(0L, AUTO_CAP_MS * 4) else 0L
        refillRemainder = if (wasResting) prefs.getLong("refillRemainder", 0).coerceIn(0L, 3L) else 0L
        val newDay = rollDay()
        refill(if (newDay) restMs else offlineRest)
        updateLockout()
        if (interactive) { restMs = 0; refillRemainder = 0 }
        publish(); save()
        androidx.core.content.ContextCompat.registerReceiver(ctx, receiver,
            IntentFilter().apply {
                addAction(Intent.ACTION_SCREEN_ON); addAction(Intent.ACTION_SCREEN_OFF)
                addAction(Intent.ACTION_SHUTDOWN)
            },
            androidx.core.content.ContextCompat.RECEIVER_NOT_EXPORTED)
    }

    private fun rollDay(): Boolean {
        val today = LocalDate.now().toString()
        if (today == day) return false
        day = today; watchedMs = 0; budgetMs = baseMs; sessionMs = 0; childExtUsed = 0
        refillRemainder = 0
        return true
    }

    private fun effectiveMs() = minOf(sessionMs, (budgetMs - watchedMs).coerceAtLeast(0))

    /** Lock when time runs out; unlock only once the refill has saved RESTART_MIN_MS (anti on/off trick). */
    private fun updateLockout() {
        val left = effectiveMs()
        if (left <= 0) lockedOut = true
        else if (lockedOut && left >= RESTART_MIN_MS) lockedOut = false
    }

    private fun refill(elapsedRestMs: Long) {
        val room = (minOf(AUTO_CAP_MS, (budgetMs - watchedMs).coerceAtLeast(0)) - sessionMs).coerceAtLeast(0)
        val credit = elapsedRestMs + refillRemainder
        sessionMs += minOf(room, credit / 4)
        refillRemainder = if (room > credit / 4) credit % 4 else 0
    }

    @Synchronized fun tick() {
        if (context == null) return
        val now = SystemClock.elapsedRealtime()
        val elapsed = (now - lastTick).coerceAtLeast(0)
        val videoMs = if (kioskVisible) {
            if (embeddedGamePlaying) elapsed else (minOf(now, videoUntil) - lastTick).coerceIn(0, elapsed)
        } else 0L
        val wasExternal = externalActive
        externalActive = context?.let { ctx ->
            val foreground = ForegroundUsage.current(ctx)
            !kioskVisible && ForegroundUsage.isExternalApp(ctx, foreground)
        } ?: false
        val activeMs = if (wasExternal && externalActive) elapsed else videoMs
        lastTick = now
        if (!interactive) restMs = (restMs + elapsed).coerceAtMost(AUTO_CAP_MS * 4)
        val newDay = rollDay()
        if (!interactive) {
            // Reconstruct the overnight allowance once, even if yesterday's budget was exhausted.
            refill(if (newDay) restMs else elapsed)
        } else if (!newDay && sessionMs > 0) {
            val used = minOf(activeMs, sessionMs, (budgetMs - watchedMs).coerceAtLeast(0))
            sessionMs -= used; watchedMs += used
        }
        updateLockout()
        publish(); save()
    }

    /** Pause/buffering stop usage immediately; a lost heartbeat lives at most 6 seconds. */
    @Synchronized fun reportVideoPlaying(playing: Boolean) {
        tick()
        videoUntil = if (playing) SystemClock.elapsedRealtime() + 6000 else 0
        publish()
    }

    @Synchronized fun reportKioskVisible(visible: Boolean) {
        tick()
        kioskVisible = visible
        if (!visible) {
            videoUntil = 0
            embeddedGamePlaying = false
        }
        externalActive = false
        publish()
    }

    /** Embedded "Мир Кирилла" sub-games use session time; the root hub screen does not. */
    @Synchronized fun reportEmbeddedGamePlaying(playing: Boolean) {
        tick()
        embeddedGamePlaying = playing
        publish()
    }

    /** Music in the built-in player is not counted as watching. A game on top of it is. */
    @Synchronized fun reportMusicPlaying(playing: Boolean) {
        tick()
        musicUntil = if (playing) SystemClock.elapsedRealtime() + 6000 else 0
        publish()
    }

    @Synchronized fun configureDay(minutes: Int) {
        tick()
        val newBase = minutes.coerceIn(1, 1440) * 60_000L
        budgetMs = (budgetMs + newBase - baseMs).coerceAtLeast(watchedMs)
        baseMs = newBase
        publish(); save()
    }

    /** The parent grants remaining time and raises the daily budget if needed. */
    @Synchronized fun setMinutes(minutes: Int) {
        require(minutes in 1..600)
        tick()
        sessionMs = minutes * 60_000L
        budgetMs = maxOf(budgetMs, watchedMs + sessionMs)
        lockedOut = false
        publish(); save()
    }

    @Synchronized fun extend(minutes: Int) {
        require(minutes in 1..600)
        tick()
        sessionMs = effectiveMs() + minutes * 60_000L
        budgetMs = maxOf(budgetMs, watchedMs + sessionMs)
        lockedOut = false
        publish(); save()
    }

    /** How many child "+10 minutes" uses are left today. */
    @Synchronized fun childExtensionsLeft(): Int {
        rollDay()
        return (CHILD_EXT_PER_DAY - childExtUsed).coerceAtLeast(0)
    }

    /** The child extends by 10 minutes, at most 3 times a day. Works even when the daily limit is exhausted. */
    @Synchronized fun childExtend(): Boolean {
        tick()
        if (childExtUsed >= CHILD_EXT_PER_DAY || mutableState.value.active) return false
        childExtUsed++
        sessionMs = effectiveMs() + CHILD_EXT_MINUTES * 60_000L
        budgetMs = maxOf(budgetMs, watchedMs + sessionMs)
        lockedOut = false
        publish(); save(sync = true)
        return true
    }

    @Synchronized fun extendDay(minutes: Int) {
        tick()
        if (minutes > 0) {
            val added = minutes.coerceAtMost(600) * 60_000L
            sessionMs = effectiveMs() + added
            budgetMs = maxOf(budgetMs + added, watchedMs + sessionMs)
            lockedOut = false
            publish(); save(); return
        }
        budgetMs = (budgetMs + minutes.coerceAtLeast(-600) * 60_000L).coerceAtLeast(watchedMs)
        publish(); save()
    }

    @Synchronized fun resetDay() {
        tick(); watchedMs = 0; budgetMs = maxOf(baseMs, sessionMs)
        publish(); save()
    }

    @Synchronized fun finish() {
        tick(); sessionMs = 0
        publish(); save()
    }

    private fun publish() {
        val music = SystemClock.elapsedRealtime() < musicUntil
        val kioskUsingTime = kioskVisible && (embeddedGamePlaying || SystemClock.elapsedRealtime() < videoUntil)
        mutableState.value = State(remainingMs = if (lockedOut) 0 else effectiveMs(),
            paused = !interactive || !(externalActive || kioskUsingTime),
            dayLimitMs = budgetMs, dayWatchedMs = watchedMs, musicPlaying = music)
    }

    private fun save(sync: Boolean = false) {
        val editor = context?.getSharedPreferences("kidtube_tablet_session", Context.MODE_PRIVATE)?.edit() ?: return
        editor.putInt("schema", 3).putString("day", day).putLong("base", baseMs)
            .putLong("budget", budgetMs).putLong("watched", watchedMs)
            .putLong("remaining", sessionMs).putBoolean("resting", !interactive)
            .putLong("restMs", restMs).putLong("refillRemainder", refillRemainder)
            .putInt("childExtUsed", childExtUsed).putBoolean("lockedOut", lockedOut)
            .putLong("savedAt", System.currentTimeMillis())
        if (sync) editor.commit() else editor.apply()
    }

    @Synchronized fun stop() {
        tick()
        save(sync = true)
        context?.let { runCatching { it.unregisterReceiver(receiver) } }
        context = null; musicUntil = 0; videoUntil = 0; embeddedGamePlaying = false; externalActive = false
        ForegroundUsage.reset()
    }
}
