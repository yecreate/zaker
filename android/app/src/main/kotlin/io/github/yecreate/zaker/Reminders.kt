package io.github.yecreate.zaker

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId

/** When to study: at this time once, or from then on every day or every week. group is a name, or empty for my own. */
data class Reminder(val id: String, val text: String, val at: Long, val every: String, val group: String = "") {
    /** The next time after a moment, or null. At the same time of day, also when the clocks change. */
    fun next(after: Long, zone: ZoneId = ZoneId.systemDefault()): Long? {
        if (at > after) return at
        val step = when (every) { "day" -> 1L; "week" -> 7L; else -> return null }
        val first = Instant.ofEpochMilli(at).atZone(zone)
        val skipped = maxOf(0, (after - at) / (step * DAY) - 1)
        return (skipped..skipped + 3).map { first.plusDays(it * step).toInstant().toEpochMilli() }.firstOrNull { it > after }
    }

    companion object {
        const val DAY = 24 * 60 * 60_000L

        private fun list(items: JSONArray?, group: String): List<Reminder> = (0 until (items?.length() ?: 0)).mapNotNull { n ->
            try {
                items!!.getJSONObject(n).run { Reminder(getString("id"), getString("text"), getLong("at"), getString("every"), group) }
            } catch (_: JSONException) {
                null
            }
        }
        private fun data(record: String?): JSONObject? = try {
            record?.let { JSONObject(it).getJSONObject("data") }
        } catch (_: JSONException) {
            null
        }

        /** From the saved records of web/js/core/reminders.js: my own, and the ones of my groups. */
        fun read(own: String?, planned: String?): List<Reminder> {
            val groups = data(planned)?.optJSONArray("groups")
            return list(data(own)?.optJSONArray("list"), "") + (0 until (groups?.length() ?: 0)).flatMap { n ->
                val group = groups!!.optJSONObject(n)
                list(group?.optJSONArray("list"), group?.optString("name").orEmpty().ifEmpty { "Zaker" })
            }
        }
    }
}

/** Keeps an alarm for the next reminder. It comes without internet, and when nothing of Zaker is running. */
object Reminders {
    private const val LATE = 30 * 60_000L // a phone that was off doesn't come with old ones

    fun follow(app: Zaker) {
        val now = System.currentTimeMillis()
        val all = Reminder.read(app.storage[Zaker.REMINDERS], app.storage[Zaker.PLANNED])
        val from = app.local.getLong("reminded", now).coerceIn(now - LATE, now)
        app.local.edit().putLong("reminded", now).apply()
        // Who is already focusing doesn't need to be told.
        if (Sessions.running(app)?.isFocus != true) for (one in all) if ((one.next(from) ?: Long.MAX_VALUE) <= now) Notices.reminder(app, one)
        plan(app, all.mapNotNull { it.next(now) }.minOrNull())
    }

    private fun plan(app: Zaker, at: Long?) {
        val alarms = app.getSystemService(AlarmManager::class.java)
        val intent = PendingIntent.getBroadcast(app, 0, Intent(app, ReminderReceiver::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        if (at == null) return alarms.cancel(intent)
        if (Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent)
        else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent)
    }
}

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = Reminders.follow(context.zaker)
}
