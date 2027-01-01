package io.github.yecreate.zaker

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews

/** The home-screen widget: the time left, or a button to start. */
class TimerWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = update(context)

    companion object {
        fun update(context: Context) {
            val manager = AppWidgetManager.getInstance(context) ?: return
            val all = ComponentName(context, TimerWidget::class.java)
            if (manager.getAppWidgetIds(all).isEmpty()) return
            val words = Notices.words(context)
            val session = Sessions.running(context)
            val views = RemoteViews(context.packageName, R.layout.widget).apply {
                setTextViewText(R.id.state, words.getString(if (session == null) R.string.app_name else if (session.isFocus) R.string.focusing else R.string.on_break))
                setViewVisibility(R.id.time, if (session == null) View.GONE else View.VISIBLE)
                setViewVisibility(R.id.start, if (session == null) View.VISIBLE else View.GONE)
                setTextViewText(R.id.start, words.getString(R.string.start_focus))
                if (session != null) {
                    setChronometerCountDown(R.id.time, true)
                    setChronometer(R.id.time, SystemClock.elapsedRealtime() + session.endsAt - System.currentTimeMillis(), null, true)
                }
                setOnClickPendingIntent(R.id.widget, Notices.open(context))
                setOnClickPendingIntent(R.id.start, Notices.pending(context, ActionReceiver.FOCUS))
            }
            manager.updateAppWidget(all, views)
        }
    }
}
