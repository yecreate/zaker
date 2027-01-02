package io.github.yecreate.zaker

import android.annotation.SuppressLint
import android.content.Context
import android.net.Uri
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.Executors

/** What a page can ask for: each name with what it does, away from the main thread. */
typealias Commands = Map<String, (JSONObject) -> Any?>

/**
 * One of Zaker's pages. Its files are inside the app, and its own address is only a name, because
 * modules need one. The only places it can reach are the three that accounts need and the relay that wakes other phones, and the page
 * only does that for someone who signs in or sends a report about a problem.
 */
@SuppressLint("SetJavaScriptEnabled", "ViewConstructor")
class Page(context: Context, file: String, private val commands: Commands, private val onGone: () -> Unit) : WebView(context), Storage.Listener {
    private val app = context.zaker
    private val work = Executors.newSingleThreadExecutor()
    private var closed = false

    init {
        settings.javaScriptEnabled = true
        settings.allowFileAccess = false
        settings.domStorageEnabled = true // only for web/js/early.js: the last opening and theme
        settings.textZoom = 100
        isVerticalScrollBarEnabled = false
        overScrollMode = OVER_SCROLL_NEVER
        addJavascriptInterface(Bridge(), "ZakerPhone")
        webViewClient = Client()
        app.storage.listeners += this
        loadUrl("$HOME$file")
    }

    override fun changed(name: String, text: String?, by: Any?) {
        if (by !== this) say("window.storageChanged?.(...${JSONArray().put(name).put(text ?: JSONObject.NULL)})")
    }

    /** Run something in the page, if it is still there. */
    fun say(script: String) {
        post { if (!closed) evaluateJavascript(script, null) }
    }

    fun close() {
        if (closed) return
        closed = true
        app.storage.listeners -= this
        work.shutdown()
        (parent as? ViewGroup)?.removeView(this)
        destroy()
    }

    private inner class Bridge {
        @JavascriptInterface
        fun call(id: Int, name: String, about: String) {
            work.execute {
                val (ok, result) = try {
                    true to answer(name, JSONObject(about))
                } catch (error: Exception) {
                    false to "$name: $error"
                }
                val value = if (result == null || result is Unit) JSONObject.NULL else result
                say("window.answered(...${JSONArray().put(id).put(ok).put(value)})")
            }
        }
    }

    private fun answer(name: String, about: JSONObject): Any? = when (name) {
        "saved" -> app.storage.all()
        "save" -> {
            val record = about.getString("name")
            require(record.startsWith("zaker:")) { "not a record" }
            app.storage.set(record, if (about.isNull("text")) null else about.getString("text"), this)
        }
        else -> commands.getValue(name)(about)
    }

    private inner class Client : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true

        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
            if (request.url.scheme == "https" && (request.url.host in ACCOUNTS || request.url.host == RELAY)) return null // from the network
            val address = request.url.toString()
            val path = address.removePrefix(HOME).substringBefore('?')
            val stream = try {
                if (address.startsWith(HOME) && ".." !in path) context.assets.open("page/$path") else null
            } catch (_: IOException) {
                null
            }
            val type = TYPES[path.substringAfterLast('.')] ?: "application/octet-stream"
            return if (stream == null) WebResourceResponse("text/plain", "utf-8", 404, "Not found", emptyMap(), null)
            else WebResourceResponse(type, if (type.startsWith("font")) null else "utf-8", 200, "OK", mapOf("Content-Security-Policy" to POLICY), stream)
        }

        /** The phone can stop a page to save memory. Without this, the whole app would stop too. */
        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            app.diary.note(if (detail.didCrash()) "a page crashed" else "the phone stopped a page")
            onGone()
            return true
        }
    }

    private companion object {
        const val HOME = "https://zaker.invalid/"
        val ACCOUNTS = setOf("identitytoolkit.googleapis.com", "securetoken.googleapis.com", "firestore.googleapis.com")
        val RELAY: String? = Uri.parse(BuildConfig.RELAY).host
        val POLICY = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' blob: data:; " +
            "connect-src ${(ACCOUNTS + listOfNotNull(RELAY)).joinToString(" ") { "https://$it" }}; base-uri 'none'; form-action 'none'"
        val TYPES = mapOf("html" to "text/html", "css" to "text/css", "js" to "text/javascript", "woff2" to "font/woff2")
    }
}
