package io.github.yecreate.zaker

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AppOpsManager
import android.app.NotificationManager
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.os.Process
import android.provider.Settings
import org.json.JSONObject

/** What Zaker needs from the phone, whether it has it, and the screen where it is given. */
object Permissions {
    fun overlay(context: Context) = Settings.canDrawOverlays(context)

    fun usage(context: Context): Boolean {
        val ops = context.getSystemService(AppOpsManager::class.java)
        @Suppress("DEPRECATION") // the newer name does the same, but only from Android 10
        return ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName) == AppOpsManager.MODE_ALLOWED
    }

    /** true, false, or nothing when the phone doesn't tell. */
    fun all(context: Context): JSONObject = JSONObject()
        .put("notifications", context.getSystemService(NotificationManager::class.java).areNotificationsEnabled())
        .put("overlay", overlay(context))
        .put("usage", usage(context))
        .put("battery", context.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(context.packageName))
        .apply {
            if (!Xiaomi.here) return@apply
            put("background", Xiaomi.allows(context, Xiaomi.BACKGROUND_WINDOWS) ?: JSONObject.NULL)
            put("autostart", Xiaomi.allows(context, Xiaomi.AUTOSTART) ?: JSONObject.NULL)
        }

    /** Android 13 and later hide some switches for apps that didn't come from a store. */
    val hidesSwitches = Build.VERSION.SDK_INT >= 33

    @SuppressLint("BatteryLife")
    fun open(activity: Activity, name: String) {
        val self = Uri.fromParts("package", activity.packageName, null)
        val details = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, self)
        val screens = when (name) {
            "notifications" -> {
                val asked = activity.zaker.local.getBoolean("askedNotifications", false)
                if (Build.VERSION.SDK_INT >= 33 && !asked) {
                    activity.zaker.local.edit().putBoolean("askedNotifications", true).apply()
                    return activity.requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
                }
                listOf(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, activity.packageName))
            }
            "overlay" -> listOf(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, self), Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION))
            "usage" -> listOf(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS, self), Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
            "battery" -> listOf(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, self), Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
            "background" -> Xiaomi.permissionScreens(activity)
            "autostart" -> Xiaomi.autostartScreens()
            else -> emptyList()
        }
        for (screen in screens + details) {
            try {
                return activity.startActivity(screen)
            } catch (_: ActivityNotFoundException) {
                continue
            } catch (_: SecurityException) {
                continue
            }
        }
    }
}

/** Xiaomi, Redmi and POCO phones have two switches of their own, without any documentation. */
object Xiaomi {
    const val AUTOSTART = 10008
    const val BACKGROUND_WINDOWS = 10021
    private const val SECURITY = "com.miui.securitycenter"

    val here = Build.MANUFACTURER.lowercase() in listOf("xiaomi", "redmi", "poco")
    val version: String? by lazy {
        if (!here) null else listOf("ro.mi.os.version.name", "ro.miui.ui.version.name").firstNotNullOfOrNull(::property)
    }

    @SuppressLint("PrivateApi")
    private fun property(name: String): String? = try {
        (Class.forName("android.os.SystemProperties").getMethod("get", String::class.java).invoke(null, name) as String).ifEmpty { null }
    } catch (_: Exception) {
        null
    }

    fun allows(context: Context, switch: Int): Boolean? = try {
        val whole = Int::class.javaPrimitiveType
        AppOpsManager::class.java.getMethod("checkOpNoThrow", whole, whole, String::class.java)
            .invoke(context.getSystemService(AppOpsManager::class.java), switch, Process.myUid(), context.packageName) == AppOpsManager.MODE_ALLOWED
    } catch (_: Exception) {
        null
    }

    fun permissionScreens(context: Context) = listOf("PermissionsEditorActivity", "AppPermissionsEditorActivity").map {
        Intent("miui.intent.action.APP_PERM_EDITOR").setClassName(SECURITY, "com.miui.permcenter.permissions.$it").putExtra("extra_pkgname", context.packageName)
    } + Intent("miui.intent.action.APP_PERM_EDITOR").setPackage(SECURITY).putExtra("extra_pkgname", context.packageName)

    fun autostartScreens() = listOf(
        Intent().setComponent(ComponentName(SECURITY, "com.miui.permcenter.autostart.AutoStartManagementActivity")),
        Intent("miui.intent.action.OP_AUTO_START").addCategory(Intent.CATEGORY_DEFAULT),
    )
}
