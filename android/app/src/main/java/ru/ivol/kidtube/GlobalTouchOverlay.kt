package ru.ivol.kidtube

import android.content.Context
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlin.math.abs
import ru.ivol.kidtube.server.Updater

/** Regular app windows, not system gestures. All window operations run on the main thread. */
object GlobalTouchOverlay {
    data class State(val permitted: Boolean = false, val locked: Boolean = false, val error: String? = null)
    private val mutableState = MutableStateFlow(State())
    val state = mutableState.asStateFlow()
    private var context: Context? = null
    private var scope: CoroutineScope? = null
    private var shield: View? = null
    private var shieldExpired = false
    private var badge: TextView? = null
    private var badgeParams: WindowManager.LayoutParams? = null
    private var menu: View? = null
    private var menuDeadline = 0L
    private var localLocked = false
    private var remoteLocked = false
    private var lastHeartbeat = 0L
    private var attempts = 0
    private var retryAt = 0L
    private var usageSetupUntil = 0L
    private var updateAccessUntil = 0L
    private var updateButton: Button? = null
    private val handler = Handler(Looper.getMainLooper())
    private var hold: Runnable? = null
    var onShieldTouch: (() -> Unit)? = null
    val parentMenuOpen get() = menu != null

    fun start(context: Context) {
        if (scope != null) return
        this.context = context.applicationContext
        TabletSession.start(context.applicationContext)
        localLocked = preferences().getBoolean("touchLocked", false)
        scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
        scope!!.launch {
            while (isActive) {
                TabletSession.tick()
                if (menu != null && (SystemClock.elapsedRealtime() >= menuDeadline ||
                    !TabletSession.screenOn)) closeMenu()
                if (remoteLocked && SystemClock.elapsedRealtime() - lastHeartbeat > 60_000) remoteLocked = false
                // A lock from the parent menu releases by itself after one minute
                if (localLocked && System.currentTimeMillis() - preferences().getLong("touchLockedAt", 0L) > TouchLock.AUTO_UNLOCK_MS) {
                    localLocked = false
                    preferences().edit().putBoolean("touchLocked", false).apply()
                }
                refresh()
                delay(1000)
            }
        }
    }

    private fun preferences() = context!!.getSharedPreferences("kidtube_floating", Context.MODE_PRIVATE)
    private fun manager() = context!!.getSystemService(Context.WINDOW_SERVICE) as WindowManager
    private fun dp(value: Int) = (value * context!!.resources.displayMetrics.density).toInt()
    private fun params(width: Int, height: Int) = WindowManager.LayoutParams(
        width, height, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
        PixelFormat.TRANSLUCENT,
    )
    private fun background(color: Int) = GradientDrawable().apply {
        setColor(color); cornerRadius = dp(18).toFloat()
    }
    private fun remove(view: View?) { if (view != null) runCatching { manager().removeViewImmediate(view) } }
    private fun cancelHold() { hold?.let(handler::removeCallbacks); hold = null }
    private fun closeMenu() { remove(menu); menu = null; updateButton = null }

    private fun refresh() {
        val c = context ?: return
        if (!Settings.canDrawOverlays(c)) {
            cancelHold(); closeMenu()
            remove(shield); shield = null
            remove(badge); badge = null
            mutableState.value = State(error = "Allow KidTube to display over other apps")
            return
        }
        val expired = TabletSession.state.value.expired
        // Time ran out inside the games: return to the kiosk, its "Time is up" screen takes over.
        if (expired && KidGames.active) {
            KidGames.active = false
            runCatching {
                c.startActivity(android.content.Intent(c, KioskActivity::class.java).addFlags(
                    android.content.Intent.FLAG_ACTIVITY_NEW_TASK or
                        android.content.Intent.FLAG_ACTIVITY_REORDER_TO_FRONT,
                ))
            }
        }
        // After the PIN the parent gets two minutes for the system permission, without changing the budget.
        if (usageSetupUntil > 0 && ForegroundUsage.permitted(c)) usageSetupUntil = 0
        val locked = (localLocked || remoteLocked || expired) &&
            SystemClock.elapsedRealtime() >= maxOf(usageSetupUntil, updateAccessUntil)
        refreshUpdateButton()
        try {
            if (shield != null && (!locked || expired != shieldExpired)) {
                remove(shield); shield = null
            }
            if (locked && shield == null) {
                // The shield must lie below the button and the parent menu.
                closeMenu()
                cancelHold(); remove(badge); badge = null
                shield = TextView(c).apply {
                    gravity = Gravity.CENTER
                    textSize = 28f
                    setTextColor(Color.WHITE)
                    text = if (expired) "Time is up\n\nTurn off the screen: 4 minutes of rest = 1 minute of watching\nWatching starts again only after 5 minutes are saved (20 minutes of rest)\nUp to 30 minutes saved, within the daily budget\n\nFor parents: hold the button for 3 seconds" else ""
                    setBackgroundColor(if (expired) Color.rgb(18, 25, 40) else Color.TRANSPARENT)
                    setOnTouchListener { _, event ->
                        if (event.actionMasked == MotionEvent.ACTION_DOWN) onShieldTouch?.invoke()
                        true
                    }
                }.also { manager().addView(it, params(-1, -1)) }
                shieldExpired = expired
            }
            if (badge == null) createBadge()
            val s = TabletSession.state.value
            badge?.text = when {
                !s.enabled -> "◷"
                s.unlimited -> "∞"
                s.expired -> "🔒"
                else -> "%d:%02d".format(s.seconds / 60, s.seconds % 60)
            }
            badge?.contentDescription = "Parent menu: hold for 3 seconds"
            badge?.background = background(if (locked) Color.rgb(155, 46, 54) else Color.rgb(35, 83, 140))
            clampBadge()
            mutableState.value = State(true, locked)
        } catch (e: Exception) {
            mutableState.value = State(true, shield != null, "Floating button error: ${e.message}")
        }
    }

    private fun clampBadge() {
        val p = badgeParams ?: return
        val bounds = windowBounds()
        val x = p.x.coerceIn(0, (bounds.width() - p.width).coerceAtLeast(0))
        val y = p.y.coerceIn(0, (bounds.height() - p.height - dp(32)).coerceAtLeast(0))
        if (p.x != x || p.y != y) {
            p.x = x; p.y = y
            badge?.let { manager().updateViewLayout(it, p) }
        }
    }

    @Suppress("DEPRECATION")
    private fun windowBounds(): android.graphics.Rect {
        if (android.os.Build.VERSION.SDK_INT >= 30) return manager().currentWindowMetrics.bounds
        val metrics = android.util.DisplayMetrics()
        manager().defaultDisplay.getMetrics(metrics)
        return android.graphics.Rect(0, 0, metrics.widthPixels, metrics.heightPixels)
    }

    private fun createBadge() {
        val c = context!!
        val p = params(dp(76), dp(52)).apply {
            gravity = Gravity.TOP or Gravity.LEFT
            x = preferences().getInt("x", 0); y = preferences().getInt("y", dp(90))
        }
        badgeParams = p
        var downX = 0f; var downY = 0f
        var originX = 0; var originY = 0
        var dragged = false
        val view = TextView(c).apply {
            gravity = Gravity.CENTER; textSize = 18f; setTextColor(Color.WHITE)
            elevation = dp(6).toFloat()
            setOnTouchListener { _, e ->
                when (e.actionMasked) {
                    MotionEvent.ACTION_DOWN -> {
                        onShieldTouch?.invoke()
                        cancelHold(); dragged = false
                        downX = e.rawX; downY = e.rawY; originX = p.x; originY = p.y
                        hold = Runnable { showParentMenu() }.also { handler.postDelayed(it, 3000) }
                    }
                    MotionEvent.ACTION_MOVE -> {
                        if (abs(e.rawX - downX) > dp(10) || abs(e.rawY - downY) > dp(10)) {
                            dragged = true; cancelHold()
                        }
                        if (dragged) {
                            p.x = originX + (e.rawX - downX).toInt()
                            p.y = originY + (e.rawY - downY).toInt()
                            clampBadge()
                            manager().updateViewLayout(this, p)
                        }
                    }
                    MotionEvent.ACTION_POINTER_DOWN, MotionEvent.ACTION_CANCEL -> cancelHold()
                    MotionEvent.ACTION_UP -> {
                        cancelHold()
                        preferences().edit().putInt("x", p.x).putInt("y", p.y).apply()
                    }
                }
                true
            }
        }
        manager().addView(view, p)
        badge = view
        clampBadge()
    }

    /** Every entry checks the PIN again; the notification and the old gesture also lead here. */
    fun showParentMenu() {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            handler.post { showParentMenu() }; return
        }
        if (context == null || !Settings.canDrawOverlays(context)) return
        cancelHold(); closeMenu()
        onShieldTouch?.invoke()
        var pin = ""
        val panel = panel("Enter parent PIN")
        val display = label("— — — —")
        panel.addView(display)
        fun digit(value: String) {
            if (SystemClock.elapsedRealtime() < retryAt) {
                display.text = "Wait ${(retryAt - SystemClock.elapsedRealtime()) / 1000 + 1} sec."
                return
            }
            if (pin.length >= 4) pin = ""
            pin += value
            display.text = "•".repeat(pin.length)
            if (pin.length == 4) {
                if (ParentPin.check(pin)) { attempts = 0; showSettings() }
                else {
                    pin = ""; attempts++
                    if (attempts >= 5) { retryAt = SystemClock.elapsedRealtime() + 30_000; attempts = 0 }
                    display.text = "Wrong PIN"
                }
            }
        }
        listOf(listOf("1", "2", "3"), listOf("4", "5", "6"), listOf("7", "8", "9")).forEach { digits ->
            val row = LinearLayout(context)
            digits.forEach { value -> row.addView(button(value) { digit(value) }, LinearLayout.LayoutParams(0, dp(52), 1f)) }
            panel.addView(row)
        }
        val row = LinearLayout(context)
        row.addView(button("Clear") { pin = ""; display.text = "— — — —" }, LinearLayout.LayoutParams(0, dp(52), 1f))
        row.addView(button("0") { digit("0") }, LinearLayout.LayoutParams(0, dp(52), 1f))
        panel.addView(row)
        panel.addView(button("Cancel") { closeMenu() })
        showPanel(panel)
    }

    private fun label(value: String) = TextView(context).apply {
        text = value; textSize = 18f; setTextColor(Color.WHITE); gravity = Gravity.CENTER
        setPadding(dp(6), dp(8), dp(6), dp(8))
    }
    private fun button(value: String, action: () -> Unit) = Button(context).apply {
        text = value; isAllCaps = false; setOnClickListener { action() }
    }
    private fun panel(title: String) = LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL; setPadding(dp(16), dp(12), dp(16), dp(12))
        background = background(Color.rgb(25, 35, 54)); addView(label(title))
    }
    private fun showPanel(panel: LinearLayout) {
        closeMenu()
        val scroll = ScrollView(context).apply { addView(panel) }
        val bounds = windowBounds()
        val height = minOf(dp(600), bounds.height() - dp(80)).coerceAtLeast(dp(200))
        val width = minOf(dp(390), bounds.width() - dp(24))
        runCatching {
            manager().addView(scroll, params(width, height).apply { gravity = Gravity.CENTER })
            menu = scroll
            // Parent access does not stay open after the tablet is handed to the child.
            menuDeadline = SystemClock.elapsedRealtime() + 60_000
        }.onFailure { mutableState.value = mutableState.value.copy(error = "Failed to open menu: ${it.message}") }
    }

    private fun chooseMinutes(minutes: Int) {
        TabletSession.setMinutes(minutes)
        closeMenu(); refresh()
    }
    private fun refreshUpdateButton() {
        val update = Updater.state.value
        updateButton?.apply {
            visibility = if (update.hasUpdate) View.VISIBLE else View.GONE
            text = if (update.installing) "Confirm update"
                else if (update.installRequested) "Opening installer…"
                else "Update to ${update.availableVersion}"
            isEnabled = !update.installRequested
        }
    }

    private fun installFromParentMenu() {
        val c = context ?: return
        val update = Updater.state.value
        if (!update.hasUpdate || update.installRequested) return
        closeMenu()
        // Bounded parent-authorized access; keep the budget and saved locks intact.
        updateAccessUntil = SystemClock.elapsedRealtime() + 120_000
        refresh()
        runCatching {
            if (update.installing) Updater.openConfirmation(c)
            else Updater.requestInstall(c)
        }.onFailure {
            updateAccessUntil = 0
            refresh()
            android.widget.Toast.makeText(c, "Failed to open update: ${it.message}", android.widget.Toast.LENGTH_LONG).show()
        }
    }

    private fun showSettings() {
        val s = TabletSession.state.value
        val title = when {
            !s.enabled -> "Parental control"
            s.unlimited -> "No-timer mode"
            s.expired -> "Time is up"
            else -> "Left ${s.seconds / 60}:${(s.seconds % 60).toString().padStart(2, '0')}"
        }
        val panel = panel(title)
        val installButton = button("Update") { installFromParentMenu() }
        panel.addView(installButton)
        val row = LinearLayout(context)
        listOf(15, 30, 45, 60).forEach { minutes ->
            row.addView(button("$minutes") { chooseMinutes(minutes) }, LinearLayout.LayoutParams(0, dp(56), 1f))
        }
        panel.addView(label("Today: used ${s.dayWatchedMs / 60000} of ${s.dayLimitMs / 60000} min"))
        panel.addView(label("Grant minutes (replaces session remainder)")); panel.addView(row)
        panel.addView(button("Custom time") { showCustomTime() })
        panel.addView(button("Add 15 minutes") { TabletSession.extend(15); closeMenu(); refresh() })
        panel.addView(button(if (localLocked || remoteLocked || TouchLock.locked.value) "Unlock touches" else "Lock touches") {
            localLocked = !(localLocked || remoteLocked || TouchLock.locked.value)
            remoteLocked = false
            TouchLock.setLocked(false)
            preferences().edit().putBoolean("touchLocked", localLocked)
                .putLong("touchLockedAt", System.currentTimeMillis()).apply()
            closeMenu(); refresh()
        })
        panel.addView(button("End time now") { TabletSession.finish(); closeMenu(); refresh() })
        panel.addView(button("Minimize KidTube") { closeMenu(); ParentEscape.perform() })
        val usageAllowed = ForegroundUsage.permitted(context!!)
        panel.addView(label(if (usageAllowed) "Game tracking on" else "Game tracking off: usage access required"))
        panel.addView(button("Set up game tracking") {
            val c = context ?: return@button
            closeMenu()
            ParentEscape.perform()
            usageSetupUntil = SystemClock.elapsedRealtime() + 120_000
            refresh()
            val intent = android.content.Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS,
                android.net.Uri.parse("package:${c.packageName}")).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
            runCatching { c.startActivity(intent) }.recoverCatching {
                c.startActivity(android.content.Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)
                    .addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK))
            }.onFailure {
                usageSetupUntil = 0
                android.widget.Toast.makeText(c, "Open Android settings and grant usage access to KidTube", android.widget.Toast.LENGTH_LONG).show()
                refresh()
            }
        })
        panel.addView(label("Time is used while a video plays or a game is open. Paused video, home screen and KidTube music do not use time. With the screen off: 4 minutes of rest = 1 minute of watching, up to 30 minutes saved within the daily budget. Overnight the reserve is restored and daily usage resets. Manual additions are not limited to 30 minutes. Without the permission, third-party apps are not counted."))
        panel.addView(button("Close") { closeMenu() })
        showPanel(panel)
        updateButton = if (menu != null) installButton else null
        refreshUpdateButton()
    }

    private fun showCustomTime() {
        var digits = ""
        val panel = panel("Minutes: 1 to 600")
        val display = label("Enter time"); panel.addView(display)
        listOf("123", "456", "789", "0").forEach { values ->
            val row = LinearLayout(context)
            values.forEach { char ->
                row.addView(button(char.toString()) {
                    if (digits.length < 3) digits += char
                    display.text = digits
                }, LinearLayout.LayoutParams(0, dp(48), 1f))
            }
            panel.addView(row)
        }
        panel.addView(button("Clear") { digits = ""; display.text = "Enter time" })
        panel.addView(button("Start") {
            val minutes = digits.toIntOrNull()
            if (minutes != null && minutes in 1..600) chooseMinutes(minutes)
            else display.text = "Allowed: 1 to 600 minutes"
        })
        panel.addView(button("Back") { showSettings() })
        showPanel(panel)
    }

    suspend fun lock() = withContext(Dispatchers.Main.immediate) {
        remoteLocked = true; lastHeartbeat = SystemClock.elapsedRealtime(); refresh()
    }
    suspend fun heartbeat() = withContext(Dispatchers.Main.immediate) {
        if (remoteLocked) lastHeartbeat = SystemClock.elapsedRealtime()
    }
    /** A trusted web panel command unlocks touches but does not cancel an expired timer. */
    suspend fun release() = withContext(Dispatchers.Main.immediate) {
        remoteLocked = false; localLocked = false
        if (context != null) preferences().edit().putBoolean("touchLocked", false).apply()
        refresh()
    }
    fun stop() {
        scope?.cancel(); scope = null
        cancelHold(); closeMenu()
        TabletSession.stop()
        remove(shield); shield = null
        remove(badge); badge = null
        badgeParams = null; remoteLocked = false
        updateAccessUntil = 0
        mutableState.value = State()
        context = null
    }
}
