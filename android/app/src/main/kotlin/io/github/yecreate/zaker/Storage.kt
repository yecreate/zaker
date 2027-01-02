package io.github.yecreate.zaker

import android.util.AtomicFile
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.Executors

/**
 * What Zaker remembers, in one file on this phone, and the sign-in to an account, with its code for notes, in another.
 * The pages decide what the records mean.
 * The names and texts are the same as on the website and in the desktop app.
 */
class Storage(folder: File) {
    fun interface Listener { fun changed(name: String, text: String?, by: Any?) }

    private val progress = AtomicFile(File(folder, "zaker.json"))
    private val account = AtomicFile(File(folder, "account.json")) // never copied to another phone
    private val records = sortedMapOf<String, String>()
    private val writer = Executors.newSingleThreadExecutor()
    val listeners = CopyOnWriteArraySet<Listener>()

    init {
        read(progress)
        read(account)
    }

    private fun read(file: AtomicFile) {
        try {
            val saved = JSONObject(String(file.readFully()))
            for (name in saved.keys()) records[name] = saved.getString(name)
        } catch (_: JSONException) {
            file.baseFile.renameTo(File(file.baseFile.path + ".damaged")) // kept for later
        } catch (_: IOException) {
            // Nothing was saved yet.
        }
    }

    @Synchronized operator fun get(name: String): String? = records[name]

    /** Every record of a list, such as the history. */
    @Synchronized fun list(start: String): List<String> = records.filterKeys { it.startsWith(start) }.values.toList()

    @Synchronized fun all(): JSONObject = JSONObject(records as Map<*, *>)

    /** Save a record, or remove it, and tell everyone. by is the page that did it, so it isn't told again. */
    fun set(name: String, text: String?, by: Any? = null) {
        synchronized(this) { if (text == null) records.remove(name) else records[name] = text }
        writer.execute { if (name in ACCOUNT) write(account) { it in ACCOUNT } else write(progress) { it !in ACCOUNT } }
        for (listener in listeners) listener.changed(name, text, by)
    }

    /** Tell everyone about a record again, although it is the same. */
    fun repeat(name: String) {
        val text = get(name)
        for (listener in listeners) listener.changed(name, text, null)
    }

    private fun write(file: AtomicFile, belongs: (String) -> Boolean) {
        val bytes = synchronized(this) { JSONObject(records.filterKeys(belongs) as Map<*, *>) }.toString().toByteArray()
        val stream = try { file.startWrite() } catch (_: IOException) { return }
        try {
            stream.write(bytes)
            file.finishWrite(stream)
        } catch (_: IOException) {
            file.failWrite(stream)
        }
    }

    private companion object { val ACCOUNT = setOf("zaker:login", "zaker:account", "zaker:lock", "zaker:synced") }
}
