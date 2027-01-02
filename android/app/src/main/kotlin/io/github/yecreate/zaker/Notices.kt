package io.github.yecreate.zaker

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.drawable.Icon
import android.os.Build
import java.util.Locale

/** The notification with the time left, and the one at the end. */
object Notices {
    const val SESSION = 1
    private const val ENDED = 2
    private const val REMINDER = 20
    private const val SOON = 60_000L

    /** The texts in the language that was chosen in Zaker. */
    fun words(context: Context): Context {
        val chosen = Sessions.setting(context.zaker, "language") { optString(it) }?.takeIf { it == "ar" || it == "en" } ?: return context
        return context.createConfigurationContext(Configuration(context.resources.configuration).apply { setLocale(Locale.forLanguageTag(chosen)) })
    }

    private fun manager(context: Context) = context.getSystemService(NotificationManager::class.java)

    private fun channel(context: Context, id: String, name: Int, importance: Int): String {
        manager(context).createNotificationChannel(NotificationChannel(id, words(context).getString(name), importance).apply { setShowBadge(false) })
        return id
    }

    private fun action(context: Context, name: String, label: Int): Notification.Action =
        Notification.Action.Builder(null as Icon?, words(context).getString(label), pending(context, name)).build()

    fun pending(context: Context, action: String): PendingIntent = PendingIntent.getBroadcast(
        context, 0, Intent(context, ActionReceiver::class.java).setAction(action), PendingIntent.FLAG_IMMUTABLE,
    )

    fun open(context: Context): PendingIntent = PendingIntent.getActivity(
        context, 0, Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE,
    )

    fun session(context: Context, session: Session?): Notification {
        val words = words(context)
        val hidden = context.zaker.local.getBoolean("hidden", false)
        return Notification.Builder(context, channel(context, "session", R.string.channel_session, NotificationManager.IMPORTANCE_LOW)).run {
            setSmallIcon(R.drawable.cat)
            setColor(context.getColor(R.color.olive))
            setContentTitle(words.getString(if (session == null) R.string.app_name else if (session.isFocus) R.string.focusing else if (session.isLongBreak) R.string.on_long_break else R.string.on_break))
            if (session != null && session.round > 0) setContentText(words.getString(R.string.round_of, session.round, session.rounds))
            setContentIntent(open(context))
            setOngoing(true)
            setOnlyAlertOnce(true)
            setShowWhen(session != null)
            setCategory(Notification.CATEGORY_PROGRESS)
            setVisibility(Notification.VISIBILITY_PUBLIC)
            if (session != null) {
                setUsesChronometer(true)
                setChronometerCountDown(true)
                setWhen(session.endsAt)
                addAction(if (session.isFocus) action(context, ActionReceiver.EMERGENCY, R.string.emergency) else action(context, ActionReceiver.SKIP, R.string.skip))
            }
            addAction(action(context, ActionReceiver.HIDE, if (hidden) R.string.show_cat else R.string.hide_cat))
            if (Build.VERSION.SDK_INT >= 31) setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
            build()
        }
    }

    fun update(context: Context, session: Session?) = manager(context).notify(SESSION, session(context, session))

    fun ended(context: Context, session: Session) {
        val rest = session.breakAfter(System.currentTimeMillis())
        say(context, when {
            !session.isFocus -> R.string.break_over
            rest != null -> if (rest.isLongBreak) R.string.set_over else R.string.round_over
            session.demo -> R.string.demo_over
            else -> R.string.focus_over
        })
    }

    /** Each reminder has a place of its own, so two at the same time both stay. */
    fun reminder(context: Context, about: Reminder) {
        val words = words(context)
        manager(context).notify(
            about.id, REMINDER,
            Notification.Builder(context, channel(context, "reminders", R.string.channel_reminders, NotificationManager.IMPORTANCE_HIGH))
                .setSmallIcon(R.drawable.cat).setColor(context.getColor(R.color.olive))
                .setContentTitle(if (about.group.isEmpty()) words.getString(R.string.time_to_study) else words.getString(R.string.time_to_study_with, about.group))
                .setContentText(about.text).setContentIntent(open(context)).setAutoCancel(true).setCategory(Notification.CATEGORY_REMINDER).build(),
        )
    }

    fun breakEnding(context: Context) = say(context, R.string.break_ending, SOON)

    /** One for each group, so a later one takes its place. It never has the message itself. */
    fun groupMessage(context: Context, group: String, name: String) = manager(context).notify(
        group, ENDED,
        Notification.Builder(context, channel(context, "groups", R.string.channel_groups, NotificationManager.IMPORTANCE_DEFAULT))
            .setSmallIcon(R.drawable.cat).setColor(context.getColor(R.color.olive)).setContentTitle(words(context).getString(R.string.new_message, name))
            .setContentIntent(open(context)).setAutoCancel(true).setCategory(Notification.CATEGORY_MESSAGE).build(),
    )

    /** lasts is for what soon isn't true any more. */
    private fun say(context: Context, text: Int, lasts: Long = 0) {
        manager(context).notify(
            ENDED,
            Notification.Builder(context, channel(context, "ended", R.string.channel_ended, NotificationManager.IMPORTANCE_HIGH))
                .setSmallIcon(R.drawable.cat).setColor(context.getColor(R.color.olive)).setContentTitle(words(context).getString(text))
                .setContentIntent(open(context)).setAutoCancel(true).setCategory(Notification.CATEGORY_REMINDER)
                .apply { if (lasts > 0) setTimeoutAfter(lasts) }.build(),
        )
    }
}
