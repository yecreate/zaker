package io.github.yecreate.zaker

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.PixelFormat
import android.graphics.Point
import android.graphics.Rect
import android.os.Build
import android.util.Log
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.view.WindowManager.LayoutParams
import android.widget.FrameLayout
import org.json.JSONObject
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import kotlin.math.roundToInt

/**
 * Tom over the other apps. His window is only as large as he is, because nothing behind it can
 * be touched. When he deals with a blocked app, it grows over the whole screen for a moment.
 */
class FloatingTom(private val context: Context, private val onTap: () -> Unit) {
    private val app = context.zaker
    private val windows = context.getSystemService(WindowManager::class.java)
    private val density get() = context.resources.displayMetrics.density
    private var room: Room? = null
    private var page: Page? = null
    private var ready = false
    private var covering: String? = null
    private var wanted = false
    private var lost = 0 // how often the phone took his page away
    private val params = LayoutParams(
        0, 0, LayoutParams.TYPE_APPLICATION_OVERLAY,
        LayoutParams.FLAG_NOT_FOCUSABLE or LayoutParams.FLAG_LAYOUT_IN_SCREEN or LayoutParams.FLAG_LAYOUT_NO_LIMITS or LayoutParams.FLAG_HARDWARE_ACCELERATED,
        PixelFormat.TRANSLUCENT,
    ).apply {
        @SuppressLint("RtlHardcoded") // a place on the screen
        gravity = Gravity.TOP or Gravity.LEFT
        title = "Tom"
        if (Build.VERSION.SDK_INT >= 30) {
            fitInsetsTypes = 0
            layoutInDisplayCutoutMode = LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
        } else if (Build.VERSION.SDK_INT >= 28) layoutInDisplayCutoutMode = LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
    }

    private fun screen(): Rect {
        if (Build.VERSION.SDK_INT >= 30) return windows.maximumWindowMetrics.bounds
        val corner = Point()
        @Suppress("DEPRECATION") // what replaces it is above
        windows.defaultDisplay.getRealSize(corner)
        return Rect(0, 0, corner.x, corner.y)
    }

    /* ---------- Showing him ---------- */

    fun show(show: Boolean) {
        wanted = show
        // Even while he is out of sight, so he is ready the moment he is needed.
        if (room == null && lost < MOST_LOST && Permissions.overlay(context)) open()
        room?.visibility = if (show) View.VISIBLE else View.GONE
        if (ready) page?.say("window.setShown($show)")
    }

    private fun open() {
        val size = app.local.getInt("size", SIZE)
        val page = try {
            Page(context, "tom.html?size=$size", commands, ::gone)
        } catch (error: RuntimeException) { // while the phone updates its WebView
            Log.w("Zaker", error)
            return
        }
        page.setBackgroundColor(0)
        page.isHapticFeedbackEnabled = false
        page.setOnLongClickListener { true }
        this.page = page
        val room = Room().apply { addView(page) }
        this.room = room
        place()
        try {
            windows.addView(room, params)
        } catch (error: RuntimeException) { // the permission was taken away this very moment
            app.diary.note("Tom has no window: ${error.javaClass.simpleName}")
            close()
        }
    }

    fun close() {
        room?.let { if (it.isAttachedToWindow) windows.removeViewImmediate(it) }
        room?.removeAllViews()
        page?.close()
        room = null
        page = null
        ready = false
    }

    private fun gone() {
        val blocked = covering
        close()
        lost += 1
        show(wanted)
        // Blocking doesn't wait for him.
        if (blocked != null) onTap()
    }

    /* ---------- His place ---------- */

    /** In his own small window, where he was left. */
    private fun place() {
        val size = app.local.getInt("size", SIZE) * density
        val screen = screen()
        params.width = (size * WIDTH).roundToInt()
        params.height = (size * HEIGHT).roundToInt()
        val portrait = screen.width() < screen.height()
        val x = app.local.getFloat(if (portrait) "x" else "wideX", 1f)
        val y = app.local.getFloat(if (portrait) "y" else "wideY", 0.72f)
        params.x = (x * (screen.width() - params.width)).roundToInt()
        params.y = (y * (screen.height() - params.height)).roundToInt()
    }

    private fun cover() {
        params.x = 0
        params.y = 0
        params.width = LayoutParams.MATCH_PARENT
        params.height = LayoutParams.MATCH_PARENT
    }

    private fun update() {
        room?.let { if (it.isAttachedToWindow) windows.updateViewLayout(it, params) }
    }

    /** The phone was turned, or another size was chosen. */
    fun turned() {
        if (covering != null) return
        place()
        update()
    }

    fun resized() {
        if (covering != null) return
        close()
        show(wanted)
    }

    /* ---------- Blocking ---------- */

    fun cover(name: String) {
        covering = name
        if (ready) tellCover()
    }

    private fun tellCover() {
        val name = covering ?: return
        val about = JSONObject().put("name", Apps.label(context, name)).put("icon", Apps.icon(context, name, 48))
        page?.say("window.cover($about)")
    }

    fun uncover() {
        if (covering == null) return
        covering = null
        if (ready) page?.say("window.uncover()")
    }

    /** The phone didn't let him go home, so the cover stays until the user goes there. */
    fun stuck() { page?.say("window.stuck()") }

    private val commands: Commands = mapOf(
        "ready" to { onMain { ready = true; show(wanted); tellCover() } },
        // His window changes its size. The answer says where the old one was inside the new one.
        "room" to { about ->
            val whole = about.getBoolean("whole")
            val done = CompletableFuture<JSONObject>()
            onMain {
                val room = room ?: return@onMain done.complete(null)
                val old = IntArray(2).also(room::getLocationOnScreen)
                if (whole) cover() else place()
                room.addOnLayoutChangeListener(object : View.OnLayoutChangeListener {
                    override fun onLayoutChange(view: View, l: Int, t: Int, r: Int, b: Int, ol: Int, ot: Int, or: Int, ob: Int) {
                        view.removeOnLayoutChangeListener(this)
                        view.post {
                            val new = IntArray(2).also(view::getLocationOnScreen)
                            done.complete(
                                JSONObject().put("x", (old[0] - new[0]) / density).put("y", (old[1] - new[1]) / density)
                                    .put("width", (r - l) / density).put("height", (b - t) / density),
                            )
                        }
                    }
                })
                update()
                room.requestLayout()
            }
            done.get(3, TimeUnit.SECONDS)
        },
        "tap" to { onMain { if (covering != null) onTap() } },
    )

    private fun onMain(action: () -> Any?) { app.main.post { action() } }

    /* ---------- Carrying him ---------- */

    /** Rubbing him is petting. When the finger leaves him while it holds him, he comes along. */
    private inner class Room : FrameLayout(context) {
        private var from: FloatArray? = null // the finger and the window when he was touched
        private var carried = false

        override fun dispatchTouchEvent(event: MotionEvent): Boolean {
            if (covering != null) return true // nothing behind the cover can be touched
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    from = floatArrayOf(event.rawX, event.rawY, params.x.toFloat(), params.y.toFloat())
                    carried = false
                }
                MotionEvent.ACTION_MOVE -> {
                    val edge = 8 * density
                    val outside = event.x < edge || event.y < edge || event.x > width - edge || event.y > height - edge
                    if (!carried && outside && event.pointerCount == 1) {
                        carried = true
                        val cancel = MotionEvent.obtain(event).apply { action = MotionEvent.ACTION_CANCEL }
                        super.dispatchTouchEvent(cancel)
                        cancel.recycle()
                    }
                    if (carried) carry(event)
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> if (carried) {
                    remember()
                    from = null
                    carried = false
                    return true
                }
            }
            return carried || super.dispatchTouchEvent(event)
        }

        private fun carry(event: MotionEvent) {
            val (x, y, left, top) = from ?: return
            val screen = screen()
            params.x = (left + event.rawX - x).roundToInt().coerceIn(0, maxOf(0, screen.width() - params.width))
            params.y = (top + event.rawY - y).roundToInt().coerceIn(0, maxOf(0, screen.height() - params.height))
            update()
        }

        private fun remember() {
            val screen = screen()
            val portrait = screen.width() < screen.height()
            app.local.edit()
                .putFloat(if (portrait) "x" else "wideX", params.x / maxOf(1f, (screen.width() - params.width).toFloat()))
                .putFloat(if (portrait) "y" else "wideY", params.y / maxOf(1f, (screen.height() - params.height).toFloat()))
                .apply()
        }
    }

    companion object {
        private const val MOST_LOST = 5 // then blocking goes on without him
        const val SIZE = 150 // dp, how tall he is
        // The room he needs around him, as in page/tom.css.
        private const val WIDTH = 1.3f
        private const val HEIGHT = 1.3f
    }
}
