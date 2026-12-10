package ru.ivol.kidtube.server

import java.net.URI
import java.net.URLDecoder

/**
 * YouTube link parsing (port of server/src/youtube-url.js).
 * Detects what the parent pasted: video, playlist, channel or @handle.
 */
data class ParsedInput(val type: String, val id: String? = null, val handle: String? = null)

object YouTubeUrl {

    private val videoId = Regex("^[A-Za-z0-9_-]{11}$")
    private val playlistId = Regex("^(PL|UU|LL|FL|OL|RD)[A-Za-z0-9_-]{10,}$")
    private val channelId = Regex("^UC[A-Za-z0-9_-]{22}$")

    private fun normalize(input: String?): String? {
        val t = input?.trim().orEmpty()
        if (t.isEmpty()) return null
        if (Regex("^https?://", RegexOption.IGNORE_CASE).containsMatchIn(t)) return t
        if (Regex("^(www\\.|m\\.)?(youtube\\.com|youtu\\.be)", RegexOption.IGNORE_CASE).containsMatchIn(t)) {
            return "https://$t"
        }
        return t
    }

    private fun query(uri: URI): Map<String, String> =
        uri.rawQuery.orEmpty().split("&").filter { it.contains("=") }.associate {
            val (k, v) = it.split("=", limit = 2)
            k to URLDecoder.decode(v, "UTF-8")
        }

    fun parse(input: String?): ParsedInput? {
        val raw = normalize(input) ?: return null

        if (videoId.matches(raw)) return ParsedInput("video", raw)
        if (playlistId.matches(raw)) return ParsedInput("playlist", raw)
        if (channelId.matches(raw)) return ParsedInput("channel", raw)
        if (raw.startsWith("@")) return ParsedInput("handle", handle = raw.drop(1))

        val uri = runCatching { URI(raw) }.getOrNull() ?: return null
        val host = (uri.host ?: return null).lowercase()
            .replace(Regex("^(www\\.|m\\.|music\\.)"), "")
        val segments = uri.path.orEmpty().trimEnd('/').split("/").filter { it.isNotEmpty() }
        val q = query(uri)
        val list = q["list"]?.takeIf { playlistId.matches(it) }

        if (host == "youtu.be") {
            val id = segments.firstOrNull()?.takeIf { videoId.matches(it) } ?: return null
            return if (list != null) ParsedInput("playlist", list) else ParsedInput("video", id)
        }

        if (host != "youtube.com" && host != "youtube-nocookie.com") return null

        when (segments.firstOrNull()) {
            "playlist" -> return list?.let { ParsedInput("playlist", it) }
            "watch" -> {
                // /watch?v=X&list=Y: the parent almost certainly wants the whole list
                if (list != null) return ParsedInput("playlist", list)
                val v = q["v"]?.takeIf { videoId.matches(it) } ?: return null
                return ParsedInput("video", v)
            }
            "shorts", "embed", "live", "v" -> {
                val id = segments.getOrNull(1)?.takeIf { videoId.matches(it) } ?: return null
                return ParsedInput("video", id)
            }
            "channel" -> {
                val id = segments.getOrNull(1)?.takeIf { channelId.matches(it) } ?: return null
                return ParsedInput("channel", id)
            }
            "c", "user" -> {
                val h = segments.getOrNull(1) ?: return null
                return ParsedInput("handle", handle = h)
            }
        }

        val first = segments.firstOrNull() ?: return null
        if (first.startsWith("@")) return ParsedInput("handle", handle = first.drop(1))
        return null
    }

    fun thumbnailUrl(videoId: String) = "https://i.ytimg.com/vi/$videoId/hqdefault.jpg"

    /** ISO 8601 (PT1H2M3S) -> seconds. */
    fun parseDuration(iso: String?): Int {
        if (iso.isNullOrEmpty()) return 0
        val m = Regex("^P(?:(\\d+)D)?T?(?:(\\d+)H)?(?:(\\d+)M)?(?:(\\d+)S)?$").find(iso) ?: return 0
        val (d, h, min, s) = m.destructured
        return (d.toIntOrNull() ?: 0) * 86400 +
            (h.toIntOrNull() ?: 0) * 3600 +
            (min.toIntOrNull() ?: 0) * 60 +
            (s.toIntOrNull() ?: 0)
    }
}
