package io.github.yecreate.zaker

import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/** What is blocked, as web/js/core/blocker.js saves it. Apps are written as "app:" and their package. */
data class Rules(val strict: Boolean, val blocked: Set<String>, val allowed: Set<String>) {
    fun block(name: String) = "app:$name".let { if (strict) it !in allowed else it in blocked }

    companion object {
        val NONE = Rules(false, emptySet(), emptySet())

        fun read(text: String?): Rules? = try {
            val data = JSONObject(text ?: return null).getJSONObject("data")
            Rules(data.optString("mode") == "strict", list(data.optJSONArray("blocked")), list(data.optJSONArray("allowed")))
        } catch (_: JSONException) {
            null
        }

        private fun list(items: JSONArray?) = buildSet { for (i in 0 until (items?.length() ?: 0)) add(items!!.getString(i)) }
    }
}
