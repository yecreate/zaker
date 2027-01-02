package io.github.yecreate.zaker

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.os.Build
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import org.json.JSONException
import org.json.JSONObject
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * Waking this phone while Zaker is closed: when a session starts or ends on another device, or
 * something is new in a group. Google can only reach phones with an account, and cloud/relay/ sends it.
 */
object Push {
    private const val CHATS = "zaker:chats"
    private const val ADDRESS = "push"
    private const val TOPICS = "pushTopics"
    private var asked = false

    private fun data(app: Zaker, name: String): JSONObject? = try {
        app.storage[name]?.let { JSONObject(it).getJSONObject("data") }
    } catch (_: JSONException) {
        null
    }

    /** The account this phone is in, or nothing. */
    private fun account(app: Zaker) = data(app, Zaker.ACCOUNT)?.takeUnless { it.isNull("device") }

    /** The groups of this account, each with its id and name, as the pages save them. */
    private fun groups(app: Zaker): Map<String, String> {
        val list = data(app, Zaker.PLANNED)?.optJSONArray("groups") ?: return emptyMap()
        return (0 until list.length()).mapNotNull(list::optJSONObject).associate { it.optString("id") to it.optString("name").ifEmpty { "Zaker" } }
    }

    /** Where the relay can reach this phone. A page tells the account. */
    fun address(app: Zaker): String? = app.local.getString(ADDRESS, null)

    /** Make everything fit the account and groups that are saved now. Only on the main thread. */
    fun follow(app: Zaker) {
        if (FirebaseApp.getApps(app).isEmpty()) return // this build has no App ID
        val messaging = FirebaseMessaging.getInstance()
        if (account(app) == null) {
            asked = false
            if (address(app) == null) return
            app.local.edit().remove(ADDRESS).remove(TOPICS).apply()
            messaging.unregister()
            return
        }
        if (!asked) {
            asked = true // once for each start of the app, also because Google may have a new address
            messaging.register().addOnFailureListener {
                asked = false
                app.diary.note("no push: ${it.message}")
            }
        }
        if (address(app) == null) return
        val before = app.local.getStringSet(TOPICS, emptySet())!!
        val now = groups(app).keys.filter { it.matches(Regex("[0-9a-f-]{36}")) }.toSet()
        if (before == now) return
        app.local.edit().putStringSet(TOPICS, now).apply() // the library itself tries again without internet
        (now - before).forEach { messaging.subscribeToTopic("group-$it") }
        (before - now).forEach { messaging.unsubscribeFromTopic("group-$it") }
    }

    fun registered(app: Zaker, address: String) {
        if (account(app) == null || address == address(app)) return
        app.local.edit().putString(ADDRESS, address).apply()
        app.diary.note("push is ready")
        follow(app)
        app.storage.repeat(Zaker.SETTINGS) // so a page looks, and tells the account
    }

    /**
     * Something ended here while Zaker is closed. Tom's page goes away together with the service, before it
     * could tell the account, and the other devices would go on blocking. So another page does it.
     */
    fun tell(app: Zaker) {
        if (account(app) != null) app.main.postDelayed({ LookJob.start(app) }, 1000) // after the service is gone
    }

    fun arrived(app: Zaker, about: Map<String, String>) {
        val account = account(app) ?: return
        val uid = account.optString("uid")
        if (about["uid"] == uid) {
            val news = News.read(about["session"], account.optLong("offset"), System.currentTimeMillis()) ?: return
            app.diary.note("woken after ${System.currentTimeMillis() - (about["sent"]?.toLongOrNull() ?: 0)} ms")
            return Sessions.arrived(app, news)
        }
        val name = groups(app)[about["group"] ?: return] ?: return
        if (about["by"] == uid) return
        if (about["what"] != "chat") return LookJob.start(app)
        val muted = data(app, CHATS)?.optJSONObject(about.getValue("group"))?.optBoolean("muted") == true
        if (!app.open && !muted && Sessions.running(app)?.isFocus != true) Notices.groupMessage(app, about.getValue("group"), name)
    }
}

/** Google's side of it. The app is started for this if it has to be. */
class PushService : FirebaseMessagingService() {
    private fun onMain(action: () -> Unit) {
        val done = CountDownLatch(1)
        zaker.main.post { try { action() } finally { done.countDown() } }
        done.await(8, TimeUnit.SECONDS) // the phone only keeps the app awake while this waits
    }

    override fun onRegistered(installationId: String) = onMain { Push.registered(zaker, installationId) }

    override fun onMessageReceived(message: RemoteMessage) {
        if (message.priority != RemoteMessage.PRIORITY_HIGH) zaker.diary.note("the phone made a push less urgent")
        onMain { Push.arrived(zaker, message.data) }
    }
}

/** Looks at the account for a moment while Zaker is closed, with a page that nobody sees. */
class LookJob : JobService() {
    private var page: Page? = null

    override fun onStartJob(about: JobParameters): Boolean {
        // Tom's page or Zaker's own screen looks already.
        if (zaker.open || GuardService.running != null) return false
        val end = { if (page != null) { close(); jobFinished(about, false) } }
        page = try {
            Page(this, "sync.html", mapOf("push" to { Push.address(zaker) }), end)
        } catch (_: RuntimeException) { // while the phone updates its WebView
            return false
        }
        zaker.main.postDelayed(end, LASTS)
        return true
    }

    private fun close() {
        page?.close()
        page = null
    }

    override fun onStopJob(about: JobParameters): Boolean {
        close()
        return false
    }

    companion object {
        private const val LASTS = 25_000L

        fun start(context: Context) {
            val job = JobInfo.Builder(1, ComponentName(context, LookJob::class.java)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
            if (Build.VERSION.SDK_INT >= 31) job.setExpedited(true)
            context.getSystemService(JobScheduler::class.java).schedule(job.build())
        }
    }
}
