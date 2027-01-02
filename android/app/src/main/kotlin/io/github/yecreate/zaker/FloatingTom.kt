package io.github.yecreate.zaker

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.PixelFormat
import android.graphics.Point
import android.graphics.Rect
import android.os.Build
import android.util.Log
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.view.WindowManager.LayoutParams
import android.view.inputmethod.InputMethodManager
import android.widget.FrameLayout
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import org.json.JSONObject
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import kotlin.math.hypot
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
    private var whole = false // his window covers the screen
    private var strip = false // the notes lie under him
    private var open = false // as a notepad
    private val params = LayoutParams(
        0, 0, LayoutParams.TYPE_APPLICATION_OVERLAY,
        LayoutParams.FLAG_NOT_FOCUSABLE or LayoutParams.FLAG_LAYOUT_IN_SCREEN or LayoutParams.FLAG_LAYOUT_NO_LIMITS or LayoutParams.FLAG_HARDWARE_ACCELERATED,
        PixelFormat.TRANSLUCENT,
    ).apply {
        @SuppressLint("RtlHardcoded") // a place on the screen
        gravity = Gravity.TOP or Gravity.LEFT
        title = "Tom"
        softInputMode = LayoutParams.SOFT_INPUT_ADJUST_NOTHING // place() already stays clear of the keyboard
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
        whole = false
        open = false
        letThrough(false)
        writing(false)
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
        if (!open) return
        // The notepad grows out of the strip, as wide as it needs, and stays above the keyboard.
        params.width = maxOf(params.width, (PAD_WIDTH * density).roundToInt()).coerceAtMost(screen.width())
        params.height = (edge() + PAD * density).roundToInt()
        params.x = params.x.coerceAtMost(screen.width() - params.width)
        // On a phone on its side there is no room for both, so he makes way for the strip, which closes it.
        params.y = params.y.coerceAtMost((screen.height() * ABOVE_KEYBOARD).roundToInt() - params.height).coerceAtLeast(-edge().roundToInt())
    }

    /** From the top of his window to where he sits. */
    private fun edge() = app.local.getInt("size", SIZE) * density * EDGE

    /** Whether his window gets the keyboard. Without it, the app behind him keeps it, and the back button too. */
    private fun writing(write: Boolean) {
        val old = params.flags
        params.flags = if (write) old and LayoutParams.FLAG_NOT_FOCUSABLE.inv() or BESIDE else old and BESIDE.inv() or LayoutParams.FLAG_NOT_FOCUSABLE
        if (params.flags != old) update()
    }

    private fun showKeyboard() {
        val page = page ?: return
        page.requestFocus()
        page.say("window.writeNotes()")
        page.postDelayed({
            if (open) context.getSystemService(InputMethodManager::class.java).showSoftInput(page, InputMethodManager.SHOW_IMPLICIT)
        }, 150)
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
        letThrough(false)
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
        if (!whole) return page?.say("window.uncover()") ?: Unit
        // His page needs a moment to put his paw away. Until then nobody has to wait, for example to answer a call.
        letThrough(true)
        page?.say("window.uncover()")
        app.main.removeCallbacks(startAgain)
        app.main.postDelayed(startAgain, TOO_LONG)
    }

    /** His page never made the window small again, so he gets a new one. */
    private val startAgain = Runnable {
        if (covering != null || !whole) return@Runnable
        app.diary.note("Tom kept the whole screen")
        close()
        show(wanted)
    }

    /** Whether touches go through his window while it covers the screen. Android only allows that when it isn't quite opaque. */
    private fun letThrough(through: Boolean) {
        params.flags = if (through) params.flags or LayoutParams.FLAG_NOT_TOUCHABLE else params.flags and LayoutParams.FLAG_NOT_TOUCHABLE.inv()
        params.alpha = if (through) 0.75f else 1f
        update()
    }

    /** The phone didn't let him go home, so the cover stays until the user goes there. */
    fun stuck() { page?.say("window.stuck()") }

    private val commands: Commands = mapOf(
        "ready" to { onMain { ready = true; show(wanted); tellCover() } },
        // What lies under him. His window grows before the notepad opens, and shrinks after it closed.
        "notes" to { about ->
            val grown = CompletableFuture<Unit>()
            onMain {
                strip = about.getBoolean("shown")
                val before = open
                open = about.getBoolean("open") && !whole
                if (open == before || whole) return@onMain grown.complete(Unit)
                place()
                if (open) laidOut { grown.complete(Unit) } else grown.complete(Unit)
                writing(open)
                update()
                room?.requestLayout() ?: grown.complete(Unit)
            }
            grown.get(3, TimeUnit.SECONDS)
        },
        // His window changes its size. The answer says where the old one was inside the new one.
        "room" to { about ->
            val grow = about.getBoolean("whole")
            val done = CompletableFuture<JSONObject>()
            onMain {
                val room = room ?: return@onMain done.complete(null)
                val old = IntArray(2).also(room::getLocationOnScreen)
                whole = grow
                if (whole) cover() else place()
                letThrough(whole && covering == null) // what he should cover can be gone by now
                laidOut { view ->
                    val new = IntArray(2).also(view::getLocationOnScreen)
                    done.complete(
                        JSONObject().put("x", (old[0] - new[0]) / density).put("y", (old[1] - new[1]) / density)
                            .put("width", view.width / density).put("height", view.height / density),
                    )
                }
                update()
                room.requestLayout()
                // While the screen is off or he is hidden, his window only gets its new size later.
                if (!room.isShown) done.complete(null)
            }
            done.get(3, TimeUnit.SECONDS)
        },
        "push" to { Push.address(app) },
        "tap" to { onMain { if (covering != null) onTap() } },
    )

    /** Do something once his window has its next size. */
    private fun laidOut(action: (View) -> Unit) {
        room?.addOnLayoutChangeListener(object : View.OnLayoutChangeListener {
            override fun onLayoutChange(view: View, l: Int, t: Int, r: Int, b: Int, ol: Int, ot: Int, or: Int, ob: Int) {
                view.removeOnLayoutChangeListener(this)
                view.post { action(view) }
            }
        })
    }

    private fun onMain(action: () -> Any?) { app.main.post { action() } }

    /* ---------- Carrying him ---------- */

    /**
     * Rubbing him is petting. When the finger leaves him while it holds him, he comes along. The strip
     * under him is a handle: pulling that moves him at once. In the notepad a finger only writes and scrolls.
     */
    private inner class Room : FrameLayout(context) {
        private var from: FloatArray? = null // the finger and the window when he was touched
        private var carried = false
        private var back: OnBackInvokedCallback? = null

        override fun onWindowFocusChanged(has: Boolean) {
            super.onWindowFocusChanged(has)
            if (has && open) showKeyboard()
            if (Build.VERSION.SDK_INT >= 33) {
                back?.let { findOnBackInvokedDispatcher()?.unregisterOnBackInvokedCallback(it) }
                back = if (has && open) OnBackInvokedCallback { page?.say("window.closeNotes()") } else null
                back?.let { findOnBackInvokedDispatcher()?.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, it) }
            }
        }

        override fun dispatchKeyEvent(event: KeyEvent): Boolean {
            if (event.keyCode != KeyEvent.KEYCODE_BACK || !open) return super.dispatchKeyEvent(event)
            if (event.action == KeyEvent.ACTION_UP) page?.say("window.closeNotes()")
            return true
        }

        override fun dispatchTouchEvent(event: MotionEvent): Boolean {
            if (covering != null) return true // nothing behind the cover can be touched
            when (event.actionMasked) {
                // The app behind him was touched, so it gets the keyboard back. The notepad stays open beside it.
                MotionEvent.ACTION_OUTSIDE -> {
                    writing(false)
                    return true
                }
                MotionEvent.ACTION_DOWN -> {
                    from = floatArrayOf(event.rawX, event.rawY, params.x.toFloat(), params.y.toFloat())
                    if (inPad()) writing(true)
                    carried = false
                }
                MotionEvent.ACTION_MOVE -> {
                    val edge = 8 * density
                    val outside = event.x < edge || event.y < edge || event.x > width - edge || event.y > height - edge
                    if (!carried && event.pointerCount == 1 && (if (onStrip()) pulled(event) else outside && !inPad())) {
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

        private fun touched() = from?.let { (_, y, _, top) -> y - top } ?: 0f // from the top of his window
        private fun onStrip() = strip && touched() - edge() in 0f..STRIP * density
        private fun inPad() = open && touched() > edge() + STRIP * density
        private fun pulled(event: MotionEvent): Boolean {
            val (x, y) = from ?: return false
            return hypot(event.rawX - x, event.rawY - y) > 10 * density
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
            // His place is always the one of the small window, also while the notepad is open.
            val size = app.local.getInt("size", SIZE) * density
            val (right, bottom) = screen.width() - size * WIDTH to screen.height() - size * HEIGHT
            app.local.edit()
                .putFloat(if (portrait) "x" else "wideX", (params.x / maxOf(1f, right)).coerceIn(0f, 1f))
                .putFloat(if (portrait) "y" else "wideY", (params.y / maxOf(1f, bottom)).coerceIn(0f, 1f))
                .apply()
        }
    }

    companion object {
        private const val MOST_LOST = 5 // then blocking goes on without him
        private const val TOO_LONG = 5000L // he needs at most about four seconds
        const val SIZE = 150 // dp, how tall he is
        // The room he needs around him, as in page/tom.css.
        private const val WIDTH = 1.3f
        private const val HEIGHT = 1.3f
        private const val EDGE = 0.941f // where he sits
        // dp
        private const val STRIP = 34
        private const val PAD = 221 // with its edge
        private const val PAD_WIDTH = 290
        private const val ABOVE_KEYBOARD = 0.5f // the part of the screen that a keyboard leaves free
        /** Touches beside his window go to the app behind, even while he has the keyboard. */
        private const val BESIDE = LayoutParams.FLAG_NOT_TOUCH_MODAL or LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH
    }
}
