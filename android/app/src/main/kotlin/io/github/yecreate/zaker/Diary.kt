package io.github.yecreate.zaker

import android.app.ActivityManager
import android.os.Build
import android.webkit.WebView
import java.io.File
import java.io.IOException
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * What the phone did to the app, for finding out why a session didn't hold. It stays on the
 * phone until someone copies it. It never says which app was blocked.
 */
class Diary(private val app: Zaker) {
    private val file = File(app.filesDir, "diary.txt")
    private val format = SimpleDateFormat("MM-dd HH:mm:ss", Locale.ROOT)
    private val lines = try { file.readLines().toMutableList() } catch (_: IOException) { mutableListOf() }

    @Synchronized fun note(text: String) {
        lines += "${format.format(Date())} $text"
        while (lines.size > KEPT) lines.removeAt(0)
        try { file.writeText(lines.joinToString("\n")) } catch (_: IOException) { /* only a diary */ }
    }

    @Synchronized fun report(): String = buildString {
        appendLine("Zaker ${app.packageManager.getPackageInfo(app.packageName, 0).versionName}")
        appendLine("${Build.MANUFACTURER} ${Build.MODEL}, Android ${Build.VERSION.RELEASE} (${Build.VERSION.SDK_INT}) ${Xiaomi.version.orEmpty()}")
        appendLine("WebView ${WebView.getCurrentWebViewPackage()?.versionName}")
        appendLine("Permissions: ${Permissions.all(app)}")
        if (Build.VERSION.SDK_INT >= 30) {
            appendLine("Stopped by the phone:")
            val manager = app.getSystemService(ActivityManager::class.java)
            for (exit in manager.getHistoricalProcessExitReasons(null, 0, 30).filter { it.processName == app.packageName }.take(8)) {
                appendLine("${format.format(Date(exit.timestamp))} reason ${exit.reason}, importance ${exit.importance}, ${exit.description.orEmpty()}")
            }
        }
        appendLine("Diary:")
        lines.forEach(::appendLine)
    }

    private companion object { const val KEPT = 120 }
}
