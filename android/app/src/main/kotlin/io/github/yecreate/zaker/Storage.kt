package io.github.yecreate.zaker

import android.util.AtomicFile
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.Executors

/**
 * What Zaker remembers, in one file on this phone. The pages decide what the records mean.
 * The names and texts are the same as on the website and in the desktop app.
 */
class Storage(file: File) {
    fun interface Listener { fun changed(name: String, text: String?, by: Any?) }

    private val file = AtomicFile(file)
    private val records = sortedMapOf<String, String>()
    private val writer = Executors.newSingleThreadExecutor()
    val listeners = CopyOnWriteArraySet<Listener>()

    init {
        try {
            val saved = JSONObject(String(this.file.readFully()))
            for (name in saved.keys()) records[name] = saved.getString(name)
        } catch (_: JSONException) {
            file.renameTo(File(file.path + ".damaged")) // kept for later
        } catch (_: IOException) {
            // Nothing was saved yet.
        }
    }

    @Synchronized operator fun get(name: String): String? = records[name]

    @Synchronized fun all(): JSONObject = JSONObject(records as Map<*, *>)

    /** Save a record, or remove it, and tell everyone. by is the page that did it, so it isn't told again. */
    fun set(name: String, text: String?, by: Any? = null) {
        synchronized(this) { if (text == null) records.remove(name) else records[name] = text }
        writer.execute(::write)
        for (listener in listeners) listener.changed(name, text, by)
    }

    private fun write() {
        val bytes = all().toString().toByteArray()
        val stream = try { file.startWrite() } catch (_: IOException) { return }
        try {
            stream.write(bytes)
            file.finishWrite(stream)
        } catch (_: IOException) {
            file.failWrite(stream)
        }
    }
}
