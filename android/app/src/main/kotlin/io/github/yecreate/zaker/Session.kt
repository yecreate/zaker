package io.github.yecreate.zaker

import org.json.JSONException
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId
import java.util.UUID

private const val FORMAT = 1
private const val AWAY = 2 * 60 * 60_000L // after this long a new set of rounds begins

/**
 * One focus session or break, as web/js/core/session.js saves it. The app can end it without
 * the pages, and then it writes exactly what web/js/core/focus.js would.
 */
data class Session(
    val id: String, val kind: String, val demo: Boolean, val startedAt: Long, val endsAt: Long, val seenAt: Long,
    /** How often the cat had to step in. */
    val stepIns: Int = 0,
    /** Its place in a set of rounds, or 0 without one. A break has the round before it. */
    val round: Int = 0, val rounds: Int = 0,
    /** How long the break after it is, in milliseconds. */
    val rest: Long = 0,
    /** What is studied. */
    val subject: String = "",
) {
    val isFocus get() = kind == "focus"
    val isLongBreak get() = !isFocus && round > 0 && round >= rounds
    /** Where it is saved once it has ended. */
    val saved get() = "zaker:${if (demo) "demo" else "history"}:$id"

    /** When the clock was set back, the session moves with it. */
    fun followClock(now: Long): Session {
        val moved = minOf(0, now - seenAt)
        return copy(startedAt = startedAt + moved, endsAt = endsAt + moved, seenAt = now)
    }

    fun isOver(now: Long) = now >= endsAt

    /**
     * The break that follows a finished focus by itself, or nothing when that is over too. The same as
     * breakAfter() in web/js/core/rounds.js, also its ID, so the pages and other devices have the same one.
     */
    fun breakAfter(now: Long): Session? {
        if (!isFocus || rest <= 0 || round <= 0 || now >= endsAt + rest) return null
        val first = (Character.digit(id[0], 16).coerceAtLeast(0) xor 8).toString(16)
        return Session(first + id.substring(1), "break", demo, endsAt, endsAt + rest, now, round = round, rounds = rounds)
    }

    /** When to say that a break is almost over, if it is long enough for that. */
    val warnsAt: Long? get() {
        val before = if (demo) 1000L else 60_000L
        return if (!isFocus && endsAt - startedAt >= 2 * before) endsAt - before else null
    }

    fun record(now: Long): String = pack(
        JSONObject().put("id", id).put("kind", kind).put("demo", demo)
            .put("startedAt", startedAt).put("endsAt", endsAt).put("seenAt", seenAt).counted().inSet().apply { if (rest > 0) put("rest", rest) }
            .about(), now,
    )

    /** How it ended, for the history. Leaving before the end without the page is always the emergency exit. */
    fun entry(now: Long, zone: ZoneId = ZoneId.systemDefault()): String {
        val session = followClock(now)
        val over = session.isOver(now)
        val endedAt = if (over) session.endsAt else now
        return pack(
            JSONObject().put("id", id).put("startedAt", session.startedAt).put("endedAt", endedAt)
                .put("outcome", if (over) "finished" else "emergency")
                .put("day", Instant.ofEpochMilli(endedAt).atZone(zone).toLocalDate().toString()).counted()
                .apply { if (round > 0) put("round", round) }.about(), now,
        )
    }

    /** The same when it ended on another device, which says how. Nothing when that makes no sense. */
    fun endedElsewhere(over: JSONObject, now: Long): String? {
        val fine = over.optLong("endedAt") > 0 && over.optString("outcome") in listOf("quit", "emergency") && over.optString("day").length == 10
        if (!fine) return null
        val entry = JSONObject(over.toString()).put("id", id).put("startedAt", startedAt)
        return pack(entry, now)
    }

    private fun JSONObject.counted() = apply { if (stepIns > 0) put("stepIns", stepIns) }
    private fun JSONObject.inSet() = apply { if (round > 0) put("round", round).put("rounds", rounds) }
    private fun JSONObject.about() = apply { if (subject.isNotEmpty()) put("subject", subject) }

    companion object {
        private fun pack(data: JSONObject, now: Long) =
            JSONObject().put("version", FORMAT).put("updatedAt", now).put("data", data).toString()

        fun start(kind: String, minutes: Int, now: Long) =
            Session(UUID.randomUUID().toString(), kind, false, now, now + minutes * 60_000L, now)

        /** Which round comes next, like nextRound() in web/js/core/rounds.js. history has the saved texts. */
        fun nextRound(history: List<String>, rounds: Int, now: Long): Int {
            val (round, endedAt) = history.mapNotNull { text ->
                try {
                    val entry = JSONObject(text).getJSONObject("data")
                    (entry.optInt("round") to entry.getLong("endedAt")).takeIf { it.first > 0 && entry.getString("outcome") == "finished" }
                } catch (_: JSONException) {
                    null
                }
            }.filter { it.second <= now + AWAY }.maxByOrNull { it.second } ?: return 1
            return if (now - endedAt > AWAY || round >= rounds) 1 else round + 1
        }

        fun read(text: String?): Session? = try {
            val saved = JSONObject(text ?: return null)
            val data = saved.getJSONObject("data")
            Session(
                data.getString("id"), data.getString("kind"), data.optBoolean("demo"),
                data.getLong("startedAt"), data.getLong("endsAt"), data.getLong("seenAt"), data.optInt("stepIns"),
                data.optInt("round"), data.optInt("rounds"), data.optLong("rest"), data.optString("subject"),
            ).takeIf { saved.getInt("version") == FORMAT && it.kind in listOf("focus", "break") && it.endsAt > it.startedAt }
        } catch (_: JSONException) {
            null
        }
    }
}
