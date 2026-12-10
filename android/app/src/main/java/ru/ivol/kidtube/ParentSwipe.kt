package ru.ivol.kidtube

import android.view.MotionEvent
import kotlin.math.abs

/** Three fingers up at once. Capture until the last UP so a gesture fragment is not passed on. */
class ParentSwipe(private val density: Float, private val onSwipe: () -> Unit) {
    private var captured = false
    private var tracking = false
    private var started = 0L
    private var ids = intArrayOf()
    private var xs = floatArrayOf()
    private var ys = floatArrayOf()

    fun reset() { captured = false; tracking = false }

    fun onTouch(e: MotionEvent): Boolean {
        if (e.actionMasked == MotionEvent.ACTION_DOWN) reset()
        if (!captured && e.actionMasked == MotionEvent.ACTION_POINTER_DOWN && e.pointerCount == 3) {
            captured = true
            tracking = true
            started = e.eventTime
            ids = IntArray(3) { e.getPointerId(it) }
            xs = FloatArray(3) { e.getX(it) }
            ys = FloatArray(3) { e.getY(it) }
        }
        if (!captured) return false
        if (e.pointerCount != 3 || e.eventTime - started > 1500 ||
            e.actionMasked == MotionEvent.ACTION_POINTER_UP || e.actionMasked == MotionEvent.ACTION_CANCEL) tracking = false
        if (tracking && e.actionMasked == MotionEvent.ACTION_MOVE) {
            val indices = ids.map { e.findPointerIndex(it) }
            if (indices.any { it < 0 } || indices.indices.any { abs(e.getX(indices[it]) - xs[it]) > 100 * density }) {
                tracking = false
            } else if (indices.indices.all { ys[it] - e.getY(indices[it]) >= 100 * density }) {
                tracking = false
                onSwipe()
            }
        }
        if (e.actionMasked == MotionEvent.ACTION_UP || e.actionMasked == MotionEvent.ACTION_CANCEL) reset()
        return true
    }
}

/** Only the visible Activity is subscribed; other games are not minimized and KidTube is not launched. */
object ParentEscape {
    var minimize: (() -> Unit)? = null
    fun perform() {
        TouchLock.setLocked(false)
        minimize?.invoke()
    }
}
