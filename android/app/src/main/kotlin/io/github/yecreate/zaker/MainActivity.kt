package io.github.yecreate.zaker

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.view.WindowInsets
import android.view.WindowManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.widget.FrameLayout
import android.window.OnBackInvokedDispatcher
import org.json.JSONArray
import org.json.JSONObject

/** Zaker's own screen: the timer, the cat maker, what is blocked, and setting up the phone. */
class MainActivity : Activity() {
    private lateinit var page: Page
    private val openedAt = SystemClock.elapsedRealtime()
    private var choosing: ValueCallback<Array<Uri>>? = null

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val room = FrameLayout(this)
        room.setBackgroundColor(getColor(R.color.background))
        room.setOnApplyWindowInsetsListener { view, insets ->
            if (Build.VERSION.SDK_INT >= 30) {
                val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
                WindowInsets.CONSUMED
            } else {
                @Suppress("DEPRECATION")
                insets.run { view.setPadding(systemWindowInsetLeft, systemWindowInsetTop, systemWindowInsetRight, systemWindowInsetBottom); consumeSystemWindowInsets() }
            }
        }
        page = Page(this, "home.html", commands) { gone() }
        page.setBackgroundColor(getColor(R.color.background))
        page.isVerticalScrollBarEnabled = true
        page.webChromeClient = Chooser()
        room.addView(page)
        setContentView(room)
        if (Build.VERSION.SDK_INT >= 33) onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, ::back)
        zaker.local.edit().putBoolean("hidden", false).apply()
    }

    override fun onStart() {
        super.onStart()
        zaker.open = true
        page.onResume()
        page.say("window.cameBack?.()")
        Sessions.follow(this)
    }

    override fun onStop() {
        super.onStop()
        zaker.open = false
        page.onPause()
    }

    override fun onDestroy() {
        page.close()
        super.onDestroy()
    }

    @SuppressLint("GestureBackNavigation") // newer phones use what is registered in onCreate
    @Deprecated("Only called before Android 13")
    override fun onBackPressed() = back()

    /** Something open inside the page closes first. The page is kept, so it is there at once next time. */
    private fun back() {
        page.evaluateJavascript("window.goBack?.() === true") { if (it != "true") moveTaskToBack(true) }
    }

    override fun onRequestPermissionsResult(code: Int, names: Array<String>, results: IntArray) = page.say("window.cameBack?.()")

    /** Open the page again, but don't keep trying when it crashes at once. */
    private fun gone() {
        val quickly = SystemClock.elapsedRealtime() - openedAt < 60_000
        if (quickly) finish() else recreate()
    }

    private val google by lazy { Google(this, zaker.diary) }
    private val commands: Commands = mapOf(
        "installed_apps" to { about -> Apps.installed(this, about.optBoolean("pictures")) },
        "open_apps" to { JSONArray() }, // a phone shows one app, and that is Zaker while someone chooses
        "phone" to {
            JSONObject().put("permissions", Permissions.all(this)).put("xiaomi", Xiaomi.here).put("hidesSwitches", Permissions.hidesSwitches)
                .put("always", zaker.local.getBoolean("always", false)).put("size", zaker.local.getInt("size", FloatingTom.SIZE))
                .put("done", JSONArray(zaker.local.getStringSet("done", emptySet())))
        },
        "open_setting" to { about -> runOnUiThread { Permissions.open(this, about.getString("name")) } },
        // Some switches can't be read, so the user says that it is done.
        "done" to { about ->
            val done = zaker.local.getStringSet("done", emptySet())!!.toMutableSet()
            if (about.getBoolean("on")) done += about.getString("name") else done -= about.getString("name")
            zaker.local.edit().putStringSet("done", done).apply()
        },
        "always" to { about ->
            zaker.local.edit().putBoolean("always", about.getBoolean("on")).apply()
            runOnUiThread { Sessions.follow(this) }
        },
        "size" to { about ->
            zaker.local.edit().putInt("size", about.getInt("size").coerceIn(100, 240)).apply()
            runOnUiThread { GuardService.running?.resize() }
        },
        // While someone waits to quit, the screen stays on.
        "awake" to { about ->
            runOnUiThread { if (about.getBoolean("on")) window.addFlags(KEEP_ON) else window.clearFlags(KEEP_ON) }
        },
        "report" to { zaker.diary.report() },
        "google" to { about ->
            runOnUiThread {
                google.ask(about.getString("client"), about.getString("nonce")) { token, problem ->
                    page.say("window.googleAnswered?.(...${JSONArray().put(token ?: JSONObject.NULL).put(problem ?: JSONObject.NULL)})")
                }
            }
        },
        // The Instagram app if there is one, otherwise the browser.
        "open_instagram" to { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://www.instagram.com/yousseffnoby/"))) },
        "copy" to { about ->
            runOnUiThread { getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Zaker", about.getString("text"))) }
        },
    )

    /** The photo for the cat maker. Only the page sees it. */
    private inner class Chooser : WebChromeClient() {
        override fun onShowFileChooser(view: WebView, done: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
            choosing?.onReceiveValue(null)
            choosing = done
            return try {
                @Suppress("DEPRECATION") // what replaces it needs a library
                startActivityForResult(Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*"), PHOTO)
                true
            } catch (_: ActivityNotFoundException) {
                choosing = null
                false
            }
        }
    }

    @Deprecated("What replaces it needs a library")
    override fun onActivityResult(code: Int, result: Int, data: Intent?) {
        if (code != PHOTO) return
        choosing?.onReceiveValue(data?.data?.takeIf { result == RESULT_OK }?.let { arrayOf(it) })
        choosing = null
    }

    private companion object {
        const val PHOTO = 1
        const val KEEP_ON = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
    }
}
