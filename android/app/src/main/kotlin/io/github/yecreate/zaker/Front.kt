package io.github.yecreate.zaker

/** Works out which apps are in front from what Android reports about every screen that comes and goes. */
class Front {
    data class Screen(val app: String, val name: String, val since: Long)

    private val resumed = LinkedHashMap<Pair<String, String>, Screen>()
    private var latest: Screen? = null

    /** All that are in front, the latest last. Two apps can share the screen. */
    fun screens(): List<Screen> = resumed.values.toList().ifEmpty { listOfNotNull(latest) }

    /** alone is for the home screen: nothing is beside it, even when a phone forgot to say that an app left. */
    fun opened(app: String, name: String, at: Long, alone: Boolean = false) {
        if (alone) resumed.clear()
        val screen = Screen(app, name, if (latest?.app == app) latest!!.since else at)
        resumed.remove(app to name)
        resumed[app to name] = screen
        latest = screen
    }

    fun left(app: String, name: String) {
        resumed.remove(app to name)
    }

    fun clear() {
        resumed.clear()
        latest = null
    }
}
