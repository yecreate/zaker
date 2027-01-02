package io.github.yecreate.zaker

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import android.util.Base64
import android.view.View
import android.view.WindowInsets
import android.view.WindowManager
import android.webkit.MimeTypeMap
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.widget.FrameLayout
import android.window.OnBackInvokedDispatcher
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import kotlin.concurrent.thread

/** Zaker's own screen: the timer, the cat maker, what is blocked, and setting up the phone. */
class MainActivity : Activity() {
    private lateinit var page: Page
    private lateinit var room: FrameLayout
    private val openedAt = SystemClock.elapsedRealtime()
    private var choosing: ValueCallback<Array<Uri>>? = null
    @Volatile private var invitation: String? = null // the code from an invite link, until the page asks for it
    private var keeping: ByteArray? = null // a file from another device, until it has a place

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val room = FrameLayout(this)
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
        page.isVerticalScrollBarEnabled = true
        page.webChromeClient = Chooser()
        room.addView(page)
        setContentView(room)
        this.room = room
        paint()
        if (Build.VERSION.SDK_INT >= 33) onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, ::back)
        zaker.local.edit().putBoolean("hidden", false).apply()
        if (state == null) invited(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        invited(intent)
        page.say("window.cameBack?.()")
    }

    /** The page checks the code, and someone still has to press Join. */
    private fun invited(intent: Intent) {
        if (intent.action == Intent.ACTION_VIEW) invitation = intent.data?.takeIf { it.scheme == "zaker" }?.lastPathSegment?.take(40)
    }

    /** The theme's own colour behind the page and the bars of the phone. The page says which one. */
    @Suppress("DEPRECATION") // newer phones let the page go under the bars, where this does nothing
    private fun paint() {
        val colour = zaker.local.getInt("colour", getColor(R.color.background))
        val dark = zaker.local.getBoolean("dark", false)
        for (view in listOf(room, page)) view.setBackgroundColor(colour)
        window.statusBarColor = colour
        window.navigationBarColor = colour
        val light = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or if (Build.VERSION.SDK_INT >= 27) View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR else 0
        room.systemUiVisibility = if (dark) 0 else light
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
        "paint" to { about ->
            val colour = Color.parseColor(about.getString("colour"))
            zaker.local.edit().putInt("colour", colour).putBoolean("dark", about.getBoolean("dark")).apply()
            runOnUiThread { paint() }
        },
        // While someone waits to quit, the screen stays on.
        "awake" to { about ->
            runOnUiThread { if (about.getBoolean("on")) window.addFlags(KEEP_ON) else window.clearFlags(KEEP_ON) }
        },
        "push" to { Push.address(zaker) },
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
        "keep_file" to { about ->
            val bytes = Base64.decode(about.getString("data"), Base64.DEFAULT)
            val name = about.getString("name")
            runOnUiThread { askWhere(name, bytes) }
        },
        "invited" to { invitation.also { invitation = null } },
        // The phone's own list of apps to send a text with.
        "share" to { about ->
            val text = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, about.getString("text"))
            runOnUiThread { startActivity(Intent.createChooser(text, null)) }
        },
        "copy" to { about ->
            runOnUiThread { getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Zaker", about.getString("text"))) }
        },
    )

    /** The phone's own window for saving needs no permission, and works the same since Android 8. */
    private fun askWhere(name: String, bytes: ByteArray) {
        val type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substringAfterLast('.', "").lowercase()) ?: "application/octet-stream"
        keeping = bytes
        try {
            @Suppress("DEPRECATION") // what replaces it needs a library
            startActivityForResult(
                Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type).putExtra(Intent.EXTRA_TITLE, name), KEEP,
            )
        } catch (_: ActivityNotFoundException) {
            kept(null)
        }
    }

    /** Tells the page the name it got, or null if it isn't saved. Then it stays in the account. */
    private fun kept(name: String?) {
        keeping = null
        page.say("window.fileSaved?.(${name?.let(JSONObject::quote)})")
    }

    private fun keep(place: Uri?) {
        val bytes = keeping
        if (place == null) return kept(null)
        thread {
            val name = try {
                // The phone can stop Zaker while someone chooses. Then there is nothing left to write.
                contentResolver.openOutputStream(place)!!.use { it.write(bytes ?: throw IOException("nothing to save")) }
                contentResolver.query(place, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null } ?: "✓"
            } catch (_: Exception) {
                try { DocumentsContract.deleteDocument(contentResolver, place) } catch (_: Exception) { }
                null
            }
            runOnUiThread { kept(name) }
        }
    }

    /** A photo for the cat maker, or a file for another device. Only the page sees it. */
    private inner class Chooser : WebChromeClient() {
        override fun onShowFileChooser(view: WebView, done: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
            choosing?.onReceiveValue(null)
            choosing = done
            val type = params.acceptTypes.firstOrNull { '/' in it } ?: "*/*"
            return try {
                @Suppress("DEPRECATION") // what replaces it needs a library
                startActivityForResult(Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type), CHOSEN)
                true
            } catch (_: ActivityNotFoundException) {
                choosing = null
                false
            }
        }
    }

    @Deprecated("What replaces it needs a library")
    override fun onActivityResult(code: Int, result: Int, data: Intent?) {
        val place = data?.data?.takeIf { result == RESULT_OK }
        if (code == KEEP) keep(place)
        if (code != CHOSEN) return
        choosing?.onReceiveValue(place?.let { arrayOf(it) })
        choosing = null
    }

    private companion object {
        const val CHOSEN = 1
        const val KEEP = 2
        const val KEEP_ON = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
    }
}
