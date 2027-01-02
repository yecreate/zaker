package io.github.yecreate.zaker

import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.PowerManager
import android.os.SystemClock

/** Runs during a session: it shows the time, keeps Tom on the screen, and sends blocked apps away. */
class GuardService : Service() {
    /** One blocked app that Tom deals with. */
    private class Deal(val app: String) {
        val since = SystemClock.elapsedRealtime()
        var sentAt = 0L
        var stayed = false
    }

    private lateinit var app: Zaker
    private lateinit var tom: FloatingTom
    private lateinit var watch: Watch
    private val thread = HandlerThread("watch").apply { start() }
    private val worker by lazy { Handler(thread.looper) }
    private var session: Session? = null
    private var deal: Deal? = null
    private var awake = true
    private var closed = false
    @Volatile private var rules = Rules.NONE
    @Volatile private var never = emptySet<String>()

    private val screen = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            awake = intent.action != Intent.ACTION_SCREEN_OFF
            if (!awake) decide(null)
            look()
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        app = zaker
        running = this
        tom = FloatingTom(this, onTap = ::sendHome)
        watch = Watch(this)
        awake = getSystemService(PowerManager::class.java).isInteractive
        registerReceiver(screen, IntentFilter(Intent.ACTION_SCREEN_ON).apply { addAction(Intent.ACTION_SCREEN_OFF) })
        if (app.local.getBoolean("guarding", false)) app.diary.note("started again after it was stopped")
        app.local.edit().putBoolean("guarding", true).apply()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val now = Sessions.running(this)
        // Android wants the notification within seconds, even when there is nothing left to do.
        val notice = Notices.session(this, now)
        try {
            if (Build.VERSION.SDK_INT >= 34) startForeground(Notices.SESSION, notice, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
            else startForeground(Notices.SESSION, notice)
        } catch (error: IllegalStateException) {
            // Android itself started this again, but doesn't allow it from the background. The next alarm tries again.
            refused += 1
            app.diary.note("could not go on: $error")
            closed = true
            stopSelf()
            app.main.post { Sessions.follow(app) } // plans that alarm
            return START_NOT_STICKY
        }
        refused = 0
        // Opening Tom's page takes a moment, and Android counts how long this takes.
        app.main.post { if (now == null) Sessions.follow(app) else follow(now) }
        return START_STICKY
    }

    /** What is saved has changed. */
    fun follow(next: Session?) {
        if (closed) return
        val before = session
        session = next
        if (before != null && before.id != next?.id && before.isOver(System.currentTimeMillis())) Sessions.announce(app, before)
        if (next == null && !app.local.getBoolean("always", false)) return finish()
        if (next != null && before?.id != next.id) {
            app.diary.note("${next.kind} session, ${(next.endsAt - System.currentTimeMillis()) / 60_000} min left")
            worker.post { watch.reset() }
        }
        Notices.update(this, next)
        worker.post {
            rules = Rules.read(app.storage[Zaker.RULES]) ?: Rules.NONE
            never = Apps.neverBlocked(this)
        }
        if (next?.isFocus != true) decide(null)
        look()
    }

    private fun finish() {
        app.diary.note("session over")
        closed = true
        app.local.edit().putBoolean("guarding", false).apply()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        closed = true
        unregisterReceiver(screen)
        worker.removeCallbacksAndMessages(null)
        thread.quitSafely()
        tom.close()
        running = null
        super.onDestroy()
        // When something else ended this while a session runs, the next alarm starts it again.
    }

    override fun onConfigurationChanged(config: Configuration) {
        super.onConfigurationChanged(config)
        look()
        tom.turned()
    }

    override fun onTaskRemoved(rootIntent: Intent?) = app.diary.note("swiped away from the recent apps")

    fun resize() = tom.resized()

    /** Show or hide Tom, and watch only when there is something to watch. */
    fun look() {
        if (closed) return
        val screen = resources.configuration
        val wide = screen.orientation == Configuration.ORIENTATION_LANDSCAPE && screen.smallestScreenWidthDp < 600 // a game or a video
        val hidden = app.local.getBoolean("hidden", false)
        tom.show(awake && (deal != null || !(app.open || hidden || wide)))
        worker.removeCallbacks(beat)
        if (awake && session?.isFocus == true) worker.post(beat)
    }

    private val beat = object : Runnable {
        override fun run() {
            worker.removeCallbacks(this)
            val found = try { watch.screens().lastOrNull(::blocked) } catch (_: SecurityException) { null }
            app.main.post { if (!closed && awake) decide(found) }
            worker.postDelayed(this, EVERY)
        }
    }

    private fun blocked(screen: Front.Screen) = screen.app !in never && rules.block(screen.app) && !Calls.now(this, screen)

    private fun decide(found: Front.Screen?) {
        val now = deal
        val time = SystemClock.elapsedRealtime()
        if (found == null || session?.isFocus != true) {
            if (now == null) return
            if (now.sentAt > 0 && !now.stayed) app.diary.note("sent home in ${time - now.since} ms")
            deal = null
            tom.uncover()
            look()
        } else if (now == null || now.app != found.app) {
            if (!Permissions.overlay(this)) return
            deal = Deal(found.app)
            app.diary.note("noticed after ${System.currentTimeMillis() - found.since} ms")
            tom.cover(found.app)
            look()
        } else if (now.sentAt == 0L) {
            if (time - now.since > LATE) {
                app.diary.note("Tom was too slow")
                sendHome()
            }
        } else if (!now.stayed && time - now.sentAt > SHOULD_BE_GONE) {
            now.stayed = true
            app.diary.note("the phone refused to go home")
            tom.stuck()
        }
    }

    /** His paw touched the button. */
    private fun sendHome() {
        val now = deal ?: return
        if (now.sentAt > 0) return
        now.sentAt = SystemClock.elapsedRealtime()
        try {
            startActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (error: Exception) {
            app.diary.note("going home failed: $error")
        }
    }

    companion object {
        private const val EVERY = 500L
        private const val LATE = 7000L // he needs about four seconds
        private const val SHOULD_BE_GONE = 2500L
        var running: GuardService? = null
            private set
        /** How often the phone has refused to start it since it last ran. */
        var refused = 0
            private set

        fun start(context: Context) {
            try {
                context.startForegroundService(Intent(context, GuardService::class.java))
            } catch (error: IllegalStateException) {
                // Not allowed from the background right now. The next alarm, or opening Zaker, tries again.
                refused += 1
                context.zaker.diary.note("could not start: $error")
            }
        }
    }
}
