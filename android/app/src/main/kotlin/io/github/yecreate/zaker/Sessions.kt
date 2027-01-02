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
        plan(app, session)
        val service = GuardService.running
        if (session != null || app.local.getBoolean("always", false)) {
            if (service == null) GuardService.start(app) else service.follow(session)
        } else service?.follow(null)
        TimerWidget.update(app)
    }

    /** It may have ended on another device. Then it is in the history, and nothing is blocked any more. */
    private fun forgetEnded(app: Zaker) {
        val session = Session.read(app.storage[Zaker.SESSION]) ?: return
        if (app.storage[session.saved] != null) app.storage.set(Zaker.SESSION, null)
    }

    private fun finishIfOver(app: Zaker) {
        val now = System.currentTimeMillis()
        val session = Session.read(app.storage[Zaker.SESSION])?.followClock(now) ?: return
        if (session.isOver(now)) {
            end(app, session, now)
            announce(app, session)
        }
    }

    /** What is in the history first counts, like in the pages. */
    private fun end(app: Zaker, session: Session, now: Long) {
        if (session.isFocus && app.storage[session.saved] == null) app.storage.set(session.saved, session.entry(now))
        if (Session.read(app.storage[Zaker.SESSION])?.id == session.id) app.storage.set(Zaker.SESSION, null)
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
    }

    fun start(context: Context, kind: String) {
        val app = context.zaker
        if (running(app) != null) return
        val minutes = setting(app, "${kind}Minutes") { optInt(it) }?.takeIf { it in 1..180 } ?: if (kind == "focus") 25 else 5
        val now = System.currentTimeMillis()
        app.storage.set(Zaker.SESSION, Session.start(kind, minutes, now).record(now))
        follow(app)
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
        val at = minOf(session.endsAt + 200, System.currentTimeMillis() + LOOK_AGAIN)
        val exact = Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()
        if (exact) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent)
        else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent)
    }
}
