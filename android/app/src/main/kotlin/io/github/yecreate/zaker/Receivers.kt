package io.github.yecreate.zaker

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** The session is over, or it is time to see whether the app still runs. */
class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val app = context.zaker
        if (GuardService.running == null && Sessions.running(app) != null) app.diary.note("revived by the alarm")
        Sessions.follow(app)
    }
}

/** The phone started, the app was updated, or the clock was changed. */
class SystemReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val app = context.zaker
        when (intent.action) {
            Intent.ACTION_BOOT_COMPLETED -> app.diary.note("phone started")
            Intent.ACTION_MY_PACKAGE_REPLACED -> app.diary.note("updated")
            Intent.ACTION_TIME_CHANGED -> Unit
            else -> return
        }
        Reminders.follow(app)
        Sessions.follow(app)
    }
}

/** The buttons in the notification and the widget. */
class ActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val app = context.zaker
        when (intent.action) {
            EMERGENCY -> Sessions.emergencyExit(app)
            SKIP -> if (Sessions.running(app)?.isFocus == false) Sessions.emergencyExit(app)
            FOCUS -> Sessions.start(app, "focus")
            HIDE -> {
                app.local.edit().putBoolean("hidden", !app.local.getBoolean("hidden", false)).apply()
                GuardService.running?.look()
            }
        }
    }

    companion object {
        const val EMERGENCY = "emergency"
        const val SKIP = "skip"
        const val FOCUS = "focus"
        const val HIDE = "hide"
    }
}
