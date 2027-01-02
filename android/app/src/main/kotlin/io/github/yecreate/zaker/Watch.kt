package io.github.yecreate.zaker

import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent

/** Asks Android which app is in front. Only used during focus, and nothing of it is saved. */
class Watch(private val context: Context) {
    private val front = Front()
    private val usage = context.getSystemService(UsageStatsManager::class.java)
    private var homes = emptySet<String>()
    private var last = 0L
    private val seen = HashSet<String>() // what happened in the last millisecond that was looked at

    fun reset() {
        front.clear()
        last = 0
        seen.clear()
        homes = context.packageManager.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), 0)
            .map { it.activityInfo.packageName }.filter { it != "com.android.settings" }.toSet() // it only stands in for a missing home screen
    }

    fun screens(): List<Front.Screen> {
        val now = System.currentTimeMillis()
        if (last == 0L || now < last) {
            reset()
            last = now - BEFORE
        }
        val events = usage.queryEvents(last, now + 1) ?: return front.screens()
        val event = UsageEvents.Event()
        while (events.getNextEvent(event)) {
            val kind = event.eventType
            if (kind != OPENED && kind != LEFT && kind != STOPPED) continue
            val app = event.packageName ?: continue
            val name = event.className ?: continue
            if (event.timeStamp > last) seen.clear()
            if (event.timeStamp < last || !seen.add("$kind $app $name")) continue
            last = event.timeStamp
            if (kind == OPENED) front.opened(app, name, event.timeStamp, app in homes) else front.left(app, name)
        }
        return front.screens()
    }

    private companion object {
        const val BEFORE = 3 * 3_600_000L // what was opened long ago can still be in front
        // The names changed in Android 10, the numbers didn't.
        const val OPENED = 1
        const val LEFT = 2
        const val STOPPED = 23
    }
}
