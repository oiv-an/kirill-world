package ru.ivol.kidtube

import java.time.LocalTime
import java.time.format.DateTimeFormatter

/** PIN = current tablet time HHMM (24 h). The previous minute is also accepted in case the minute changes while typing. */
object ParentPin {
    private val format = DateTimeFormatter.ofPattern("HHmm")

    fun check(pin: String): Boolean {
        val now = LocalTime.now()
        return pin == now.format(format) || pin == now.minusMinutes(1).format(format)
    }
}
