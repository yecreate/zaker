package io.github.yecreate.zaker

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONException
import org.json.JSONObject

/**
 * Keeps a session going without the pages. The saved session is the truth: whoever saves or
 * removes it, everything else follows. So it survives when the phone stops the app.
 */
object Sessions {
    private const val LOOK_AGAIN = 9 * 60_000L // is the app still alive?

    fun running(context: Context, now: Long = System.currentTimeMillis()): Session? =
        Session.read(context.zaker.storage[Zaker.SESSION])?.takeIf { context.zaker.storage[it.saved] == null }?.followClock(now)?.takeUnless { it.isOver(now) }

    /** Make everything fit what is saved now. */
    fun follow(context: Context) {
        val app = context.zaker
        forgetEnded(app)
        finishIfOver(app)
        val session = running(app)
        warnIfSoon(app, session)
        val service = GuardService.running
        if (session != null || app.local.getBoolean("always", false)) {
            if (service == null) GuardService.start(app) else service.follow(session)
        } else service?.follow(null)
        plan(app, session)
        TimerWidget.update(app)
    }

    /** It may have ended on another device. Then it is in the history, and nothing is blocked any more. */
    private fun forgetEnded(app: Zaker) {
        val session = Session.read(app.storage[Zaker.SESSION]) ?: return
        val ended = app.storage[session.saved] ?: return
        val now = System.currentTimeMillis()
        // A page saves the end and the break after it one by one, so this can be in between.
        val finished = try { JSONObject(ended).getJSONObject("data").getString("outcome") == "finished" } catch (_: JSONException) { false }
        app.storage.set(Zaker.SESSION, if (finished && session.isOver(now)) session.breakAfter(now)?.record(now) else null)
    }

    private fun finishIfOver(app: Zaker) {
        val now = System.currentTimeMillis()
        val session = Session.read(app.storage[Zaker.SESSION])?.followClock(now) ?: return
        if (session.isOver(now)) {
            end(app, session, now)
            announce(app, session)
        }
    }

    /** One minute before a break ends. */
    private fun warnIfSoon(app: Zaker, session: Session?) {
        val at = session?.warnsAt ?: return
        if (System.currentTimeMillis() < at || app.local.getString("warned", null) == session.id) return
        app.local.edit().putString("warned", session.id).apply()
        if (!app.open) Notices.breakEnding(app)
    }

    /** What is in the history first counts, like in the pages. */
    private fun end(app: Zaker, session: Session, now: Long) {
        if (session.isFocus && app.storage[session.saved] == null) app.storage.set(session.saved, session.entry(now))
        // The break takes the place of the focus, so the service never sees a moment without a session.
        val next = if (session.isOver(now)) session.breakAfter(now) else null
        if (Session.read(app.storage[Zaker.SESSION])?.id == session.id) app.storage.set(Zaker.SESSION, next?.record(now))
    }

    /** Say once that the time is over, whoever noticed it first. */
    fun announce(app: Zaker, session: Session) {
        if (app.local.getString("announced", null) == session.id) return
        app.local.edit().putString("announced", session.id).apply()
        if (!app.open) Notices.ended(app, session)
    }

    /** Always works, straight away. */
    fun emergencyExit(context: Context) {
        val app = context.zaker
        val session = Session.read(app.storage[Zaker.SESSION]) ?: return
        end(app, session, System.currentTimeMillis())
        follow(app)
        Push.tell(app)
    }

    /** What the account said while Zaker was closed. Anything that isn't simple is left to the pages, which compare everything. */
    fun arrived(app: Zaker, news: News) {
        val now = System.currentTimeMillis()
        val saved = Session.read(app.storage[Zaker.SESSION])
        when {
            news.over != null -> {
                if (saved?.id != news.session.id) return
                app.diary.note("ended on another device")
                if (!saved.isFocus) app.storage.set(Zaker.SESSION, null)
                else if (app.storage[saved.saved] == null) app.storage.set(saved.saved, saved.endedElsewhere(news.over, now) ?: return)
            }
            news.session.isOver(now) || running(app) != null || app.storage[news.session.saved] != null -> Unit
            else -> {
                app.storage.set(Zaker.SESSION, news.session.record(now))
                follow(app) // at once, because a push only allows starting the service for a moment
                app.diary.note("joined a session from another device${if (GuardService.refused > 0) ", but the phone didn't let it start" else ""}")
                if (GuardService.refused > 0) Notices.update(app, news.session) // tapping it opens Zaker, and that always works
                return
            }
        }
        follow(app)
    }

    fun start(context: Context, kind: String) {
        val app = context.zaker
        if (running(app) != null) return
        val number = { name: String, most: Int, usual: Int -> setting(app, name) { optInt(it) }?.takeIf { it in 1..most } ?: usual }
        val now = System.currentTimeMillis()
        val session = if (kind == "focus") {
            val rounds = number("rounds", 12, 4)
            val round = Session.nextRound(app.storage.list(Zaker.HISTORY), rounds, now)
            val rest = if (round >= rounds) number("longMinutes", 60, 15) else number("breakMinutes", 60, 5)
            Session.start(kind, number("focusMinutes", 180, 25), now).copy(round = round, rounds = rounds, rest = rest * 60_000L, subject = subject(app))
        } else Session.start(kind, number("breakMinutes", 60, 5), now)
        app.storage.set(Zaker.SESSION, session.record(now))
        follow(app)
    }

    /** What was chosen to study, see web/js/core/tasks.js. */
    private fun subject(app: Zaker): String = try {
        val tasks = JSONObject(app.storage[Zaker.TASKS] ?: "{}").getJSONObject("data")
        val list = tasks.getJSONArray("list")
        (0 until list.length()).map(list::getJSONObject).find { it.getString("id") == tasks.optString("current") }?.optString("name").orEmpty()
    } catch (_: JSONException) {
        ""
    }

    fun <T> setting(app: Zaker, name: String, read: JSONObject.(String) -> T): T? = try {
        app.storage[Zaker.SETTINGS]?.let { JSONObject(it).getJSONObject("data").read(name) }
    } catch (_: JSONException) {
        null
    }

    /** An alarm wakes the phone at the end, and now and then before, in case the app was stopped. */
    private fun plan(app: Zaker, session: Session?) {
        val alarms = app.getSystemService(AlarmManager::class.java)
        val intent = PendingIntent.getBroadcast(app, 0, Intent(app, AlarmReceiver::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        if (session == null) return alarms.cancel(intent)
        val now = System.currentTimeMillis()
        // An alarm may start the service when something else may not, so after a refusal it comes at once, and then less and less often.
        val again = if (GuardService.refused == 0) LOOK_AGAIN else minOf(LOOK_AGAIN, 2000L shl minOf(2 * GuardService.refused - 2, 20))
        val warning = session.warnsAt?.takeIf { it > now } ?: Long.MAX_VALUE
        val at = minOf(session.endsAt + 200, now + again, warning)
        val exact = Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()
        if (exact) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent)
        else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent)
    }
}
