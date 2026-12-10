package ru.ivol.kidtube.server

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import android.os.SystemClock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/** History starts at install: the old daily counter is not migrated here. */
class WatchStats(context: Context) : SQLiteOpenHelper(context, "watch-stats.db", null, 1) {
    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE meta (started INTEGER NOT NULL)")
        db.execSQL("INSERT INTO meta VALUES (?)", arrayOf(System.currentTimeMillis()))
        db.execSQL("CREATE TABLE watches (visit TEXT NOT NULL, day TEXT NOT NULL, video TEXT NOT NULL, title TEXT NOT NULL, started INTEGER NOT NULL, ended INTEGER NOT NULL, watched INTEGER NOT NULL, PRIMARY KEY(visit, day))")
        db.execSQL("CREATE TABLE limits (day TEXT PRIMARY KEY, seconds INTEGER NOT NULL)")
    }
    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit

    private var video: String? = null
    private var visit = ""
    private var previousPlaying = false
    private var previousMono = 0L
    private var previousWall = 0L
    private var pausedAt = 0L

    /** Last regular video from the log (music is not logged). */
    @Synchronized fun lastVideo(skip: Set<String> = emptySet()): String? =
        readableDatabase.rawQuery("SELECT video FROM watches ORDER BY ended DESC LIMIT 50", null).use { c ->
            while (c.moveToNext()) { val id = c.getString(0); if (id !in skip) return id }
            null
        }

    @Synchronized fun disconnect() {
        previousPlaying = false
        video = null
    }

    /** Only confirmed heartbeat intervals. Gaps >6 s are not counted. */
    @Synchronized fun record(id: String?, title: String?, status: String, limitSeconds: Long) {
        val wall = System.currentTimeMillis()
        val mono = SystemClock.elapsedRealtime()
        val playing = status == "playing"
        val same = id != null && id == video
        val delta = mono - previousMono
        val db = writableDatabase
        if (same && previousPlaying && delta in 1..6000 && wall >= previousWall && wall - previousWall <= 6000) {
            var start = previousWall
            val end = start + delta
            db.beginTransaction()
            try {
                while (start < end) {
                    val date = Instant.ofEpochMilli(start).atZone(ZoneId.systemDefault()).toLocalDate()
                    val boundary = date.plusDays(1).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
                    val until = minOf(end, boundary)
                    db.execSQL("INSERT OR IGNORE INTO watches VALUES (?, ?, ?, ?, ?, ?, 0)", arrayOf(visit, date.toString(), id, title ?: id, start, until))
                    db.execSQL("UPDATE watches SET ended=?, watched=watched+?, title=? WHERE visit=? AND day=?", arrayOf(until, until-start, title ?: id, visit, date.toString()))
                    db.execSQL("INSERT OR REPLACE INTO limits VALUES (?, ?)", arrayOf(date.toString(), limitSeconds))
                    start = until
                }
                db.setTransactionSuccessful()
            } finally { db.endTransaction() }
        }
        if (!same || (playing && !previousPlaying && mono - pausedAt > 30 * 60_000)) visit = UUID.randomUUID().toString()
        if (previousPlaying && !playing) pausedAt = mono
        video = if (status == "ended" || status == "idle" || status == "offline") null else id
        previousPlaying = playing && video != null
        previousMono = mono
        previousWall = wall
    }

    @Synchronized fun report(from: LocalDate, to: LocalDate, excludedIds: Set<String> = emptySet()): Map<String, Any?> {
        require(!to.isBefore(from) && java.time.temporal.ChronoUnit.DAYS.between(from, to) <= 365) { "Choose a period of at most 366 days" }
        val db = readableDatabase
        val started = db.rawQuery("SELECT started FROM meta", null).use { it.moveToFirst(); it.getLong(0) }
        val today = LocalDate.now()
        fun sum(since: LocalDate): Long = db.rawQuery("SELECT COALESCE(SUM(watched),0) FROM watches WHERE day BETWEEN ? AND ?", arrayOf(since.toString(), today.toString())).use { it.moveToFirst(); it.getLong(0)/1000 }
        val days = mutableListOf<Map<String, Any?>>()
        var day = from
        while (!day.isAfter(to)) {
            val seconds = db.rawQuery("SELECT COALESCE(SUM(watched),0) FROM watches WHERE day=?", arrayOf(day.toString())).use { it.moveToFirst(); it.getLong(0)/1000 }
            val limit = db.rawQuery("SELECT seconds FROM limits WHERE day=?", arrayOf(day.toString())).use { if (it.moveToFirst()) it.getLong(0) else null }
            days += mapOf("date" to day.toString(), "seconds" to seconds, "limit" to limit)
            day = day.plusDays(1)
        }
        val journal = mutableListOf<Map<String, Any?>>()
        db.rawQuery("SELECT visit,video,title,MIN(started),MAX(ended),SUM(watched) FROM watches WHERE day BETWEEN ? AND ? GROUP BY visit ORDER BY MIN(started) DESC LIMIT 1000", arrayOf(from.toString(), to.toString())).use { c ->
            while (c.moveToNext()) if (c.getString(1) !in excludedIds) journal += mapOf("visit" to c.getString(0), "videoId" to c.getString(1), "title" to c.getString(2), "start" to c.getLong(3), "end" to c.getLong(4), "seconds" to c.getLong(5)/1000)
        }
        val videos = mutableListOf<Map<String, Any?>>()
        db.rawQuery("SELECT video,MAX(title),COUNT(DISTINCT visit),SUM(watched) FROM watches WHERE day BETWEEN ? AND ? GROUP BY video ORDER BY SUM(watched) DESC", arrayOf(from.toString(), to.toString())).use { c ->
            while (c.moveToNext()) if (c.getString(0) !in excludedIds) videos += mapOf("videoId" to c.getString(0), "title" to c.getString(1), "visits" to c.getInt(2), "seconds" to c.getLong(3)/1000)
        }
        return mapOf("started" to started, "timezone" to ZoneId.systemDefault().id, "today" to today.toString(), "summary" to mapOf("today" to sum(today), "week" to sum(today.minusDays(6)), "month" to sum(today.minusDays(29))), "days" to days, "journal" to journal, "videos" to videos, "journalLimit" to 1000)
    }
}
