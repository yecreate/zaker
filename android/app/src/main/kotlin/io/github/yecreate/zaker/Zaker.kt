package io.github.yecreate.zaker

import android.app.Application
import android.content.Context
import android.content.SharedPreferences
import android.os.Handler
import android.os.Looper

/** What the whole app shares. */
class Zaker : Application() {
    lateinit var storage: Storage private set
    lateinit var local: SharedPreferences private set // only about this phone, such as where Tom sits
    lateinit var diary: Diary private set
    val main = Handler(Looper.getMainLooper())
    /** Zaker's own screen is open, so Tom sits there. */
    var open = false
        set(value) { field = value; GuardService.running?.look() }

    override fun onCreate() {
        super.onCreate()
        storage = Storage(filesDir)
        local = getSharedPreferences("phone", MODE_PRIVATE)
        diary = Diary(this)
        // Before the other listener, so a phone that leaves its account is never woken for it.
        storage.listeners += Storage.Listener { name, _, _ -> if (name == ACCOUNT || name == PLANNED) main.post { Push.follow(this) } }
        main.post { Push.follow(this) }
        storage.listeners += Storage.Listener { name, _, _ ->
            if (name == REMINDERS || name == PLANNED) main.post { Reminders.follow(this) }
            if (name == SESSION || name == SETTINGS || name == RULES || name.startsWith(HISTORY)) main.post { Sessions.follow(this) }
        }
    }

    companion object {
        const val SESSION = "zaker:session"
        const val HISTORY = "zaker:history:"
        const val SETTINGS = "zaker:settings"
        const val RULES = "zaker:rules"
        const val TASKS = "zaker:tasks"
        const val CAT = "zaker:cat"
        const val REMINDERS = "zaker:reminders"
        const val PLANNED = "zaker:planned"
        const val ACCOUNT = "zaker:account"
    }
}

val Context.zaker get() = applicationContext as Zaker
