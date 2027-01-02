package io.github.yecreate.zaker

import org.json.JSONException
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId
import java.util.UUID

private const val FORMAT = 1

/**
 * One focus session or break, as web/js/core/session.js saves it. The app can end it without
 * the pages, and then it writes exactly what web/js/core/focus.js would.
 */
data class Session(
    val id: String, val kind: String, val demo: Boolean, val startedAt: Long, val endsAt: Long, val seenAt: Long,
    /** How often the cat had to step in. */
    val stepIns: Int = 0,
) {
    val isFocus get() = kind == "focus"
    /** Where it is saved once it has ended. */
    val saved get() = "zaker:${if (demo) "demo" else "history"}:$id"

    /** When the clock was set back, the session moves with it. */
    fun followClock(now: Long): Session {
        val moved = minOf(0, now - seenAt)
        return copy(startedAt = startedAt + moved, endsAt = endsAt + moved, seenAt = now)
    }

    fun isOver(now: Long) = now >= endsAt

    fun record(now: Long): String = pack(
        JSONObject().put("id", id).put("kind", kind).put("demo", demo)
            .put("startedAt", startedAt).put("endsAt", endsAt).put("seenAt", seenAt).counted(), now,
    )

    /** How it ended, for the history. Leaving before the end without the page is always the emergency exit. */
    fun entry(now: Long, zone: ZoneId = ZoneId.systemDefault()): String {
        val session = followClock(now)
        val over = session.isOver(now)
        val endedAt = if (over) session.endsAt else now
        return pack(
            JSONObject().put("id", id).put("startedAt", session.startedAt).put("endedAt", endedAt)
                .put("outcome", if (over) "finished" else "emergency")
                .put("day", Instant.ofEpochMilli(endedAt).atZone(zone).toLocalDate().toString()).counted(), now,
        )
    }

    private fun JSONObject.counted() = apply { if (stepIns > 0) put("stepIns", stepIns) }

    companion object {
        private fun pack(data: JSONObject, now: Long) =
            JSONObject().put("version", FORMAT).put("updatedAt", now).put("data", data).toString()

        fun start(kind: String, minutes: Int, now: Long) =
            Session(UUID.randomUUID().toString(), kind, false, now, now + minutes * 60_000L, now)

        fun read(text: String?): Session? = try {
            val saved = JSONObject(text ?: return null)
            val data = saved.getJSONObject("data")
            Session(
                data.getString("id"), data.getString("kind"), data.optBoolean("demo"),
                data.getLong("startedAt"), data.getLong("endsAt"), data.getLong("seenAt"), data.optInt("stepIns"),
            ).takeIf { saved.getInt("version") == FORMAT && it.kind in listOf("focus", "break") && it.endsAt > it.startedAt }
        } catch (_: JSONException) {
            null
        }
    }
}
