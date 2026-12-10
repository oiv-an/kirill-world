package ru.ivol.kidtube

import android.content.Context
import android.os.Handler
import android.os.Looper
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Shared local state of the service and Activity; the PIN works even offline. */
object TouchLock {
    /** Touch lock releases by itself after one minute. */
    const val AUTO_UNLOCK_MS = 60_000L

    private val mutableLocked = MutableStateFlow(false)
    val locked = mutableLocked.asStateFlow()
    private var prefs: android.content.SharedPreferences? = null
    private val handler = Handler(Looper.getMainLooper())
    private val autoUnlock = Runnable { setLocked(false) }

    @Synchronized fun init(context: Context) {
        if (prefs != null) return
        prefs = context.applicationContext.getSharedPreferences("kidtube_touch", Context.MODE_PRIVATE)
        val wasLocked = prefs!!.getBoolean("locked", false)
        val left = AUTO_UNLOCK_MS - (System.currentTimeMillis() - prefs!!.getLong("lockedAt", 0L))
        if (wasLocked && left > 0) {
            mutableLocked.value = true
            handler.postDelayed(autoUnlock, left)
        } else if (wasLocked) {
            prefs!!.edit().putBoolean("locked", false).apply()
        }
    }

    @Synchronized fun setLocked(value: Boolean) {
        handler.removeCallbacks(autoUnlock)
        prefs?.edit()?.putBoolean("locked", value)?.putLong("lockedAt", System.currentTimeMillis())?.apply()
        mutableLocked.value = value
        if (value) handler.postDelayed(autoUnlock, AUTO_UNLOCK_MS)
    }
}
