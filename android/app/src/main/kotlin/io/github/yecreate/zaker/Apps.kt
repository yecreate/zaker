package io.github.yecreate.zaker

import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.Build
import android.provider.AlarmClock
import android.provider.Telephony
import android.telecom.TelecomManager
import android.util.Base64
import android.view.inputmethod.InputMethodManager
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.Locale

/** The apps on this phone. */
object Apps {
    /** Calls, emergencies, and what someone needs to get out of trouble. Nothing here is ever blocked. */
    private val ALWAYS = setOf(
        "android", "com.android.systemui", "com.android.settings", "com.android.intentresolver",
        "com.android.phone", "com.android.server.telecom", "com.android.incallui", "com.android.dialer", "com.google.android.dialer",
        "com.samsung.android.dialer", "com.samsung.android.incallui", "com.android.contacts", "com.google.android.contacts", "com.samsung.android.app.contacts",
        "com.android.emergency", "com.google.android.apps.safetyhub", "com.sec.android.app.safetyassurance", "com.samsung.android.emergencylauncher",
        "com.android.cellbroadcastreceiver", "com.android.cellbroadcastreceiver.module", "com.google.android.cellbroadcastreceiver", "com.google.android.gms",
        "com.android.packageinstaller", "com.google.android.packageinstaller", "com.miui.packageinstaller", "com.samsung.android.packageinstaller",
        "com.android.permissioncontroller", "com.google.android.permissioncontroller", "com.miui.securitycenter", "com.lbe.security.miui",
        "com.android.deskclock", "com.google.android.deskclock", "com.sec.android.app.clockpackage",
        "com.miui.home", "com.sec.android.app.launcher", "com.google.android.apps.nexuslauncher",
    )

    fun neverBlocked(context: Context): Set<String> {
        val manager = context.packageManager
        fun answering(intent: Intent) = manager.queryIntentActivities(intent, 0).map { it.activityInfo }
        fun system(info: ApplicationInfo) = info.flags and ApplicationInfo.FLAG_SYSTEM != 0
        return buildSet {
            addAll(ALWAYS)
            add(context.packageName)
            answering(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)).forEach { add(it.packageName) }
            // Only the ones that came with the phone: any app can say that it answers these.
            for (action in listOf(Intent.ACTION_DIAL, AlarmClock.ACTION_SET_ALARM, AlarmClock.ACTION_SHOW_ALARMS)) {
                answering(Intent(action)).filter { system(it.applicationInfo) }.forEach { add(it.packageName) }
            }
            context.getSystemService(TelecomManager::class.java)?.let { phone ->
                phone.defaultDialerPackage?.let(::add)
                if (Build.VERSION.SDK_INT >= 29) phone.systemDialerPackage?.let(::add)
            }
            context.getSystemService(InputMethodManager::class.java)?.enabledInputMethodList?.forEach { add(it.packageName) }
        }
    }

    fun isGame(context: Context, name: String) = try {
        context.packageManager.getApplicationInfo(name, 0).category == ApplicationInfo.CATEGORY_GAME
    } catch (_: Exception) {
        false
    }

    fun label(context: Context, name: String): String = try {
        context.packageManager.run { getApplicationLabel(getApplicationInfo(name, 0)).toString() }
    } catch (_: Exception) {
        name
    }

    /** Every app someone can open, for choosing. */
    fun installed(context: Context, pictures: Boolean): JSONArray {
        val manager = context.packageManager
        val never = neverBlocked(context)
        val messages = Telephony.Sms.getDefaultSmsPackage(context)
        val arabic = Configuration(context.resources.configuration).apply { setLocale(Locale.forLanguageTag("ar")) }
        val found = manager.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
            .map { it.activityInfo.applicationInfo }.distinctBy { it.packageName }.filter { it.packageName !in never }
            .map { it to it.loadLabel(manager).toString() }.sortedBy { (_, label) -> label.lowercase() }
        return JSONArray(found.map { (info, label) ->
            val sms = info.packageName == messages
            JSONObject()
                .put("item", "app:${info.packageName}").put("name", label)
                .put("arabic", label(context, info, arabic)?.takeIf { it != label })
                .put("messages", sms)
                .put("game", !sms && info.category in listOf(ApplicationInfo.CATEGORY_GAME, ApplicationInfo.CATEGORY_SOCIAL, ApplicationInfo.CATEGORY_VIDEO))
                .put("icon", if (pictures) icon(context, info.packageName, 32) else "")
        })
    }

    private fun label(context: Context, info: ApplicationInfo, language: Configuration): String? = try {
        if (info.labelRes == 0) null
        else context.createPackageContext(info.packageName, 0).createConfigurationContext(language).getString(info.labelRes)
    } catch (_: Exception) {
        null
    }

    fun icon(context: Context, name: String, size: Int): String = try {
        val side = (size * context.resources.displayMetrics.density).toInt().coerceAtMost(size * 2)
        val image = Bitmap.createBitmap(side, side, Bitmap.Config.ARGB_8888)
        context.packageManager.getApplicationIcon(name).run { setBounds(0, 0, side, side); draw(Canvas(image)) }
        val bytes = ByteArrayOutputStream().also { image.compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()
        "data:image/png;base64,${Base64.encodeToString(bytes, Base64.NO_WRAP)}"
    } catch (_: Exception) {
        ""
    }
}
