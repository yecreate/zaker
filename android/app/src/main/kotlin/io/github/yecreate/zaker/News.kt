package io.github.yecreate.zaker

import org.json.JSONException
import org.json.JSONObject

private const val LONGEST = 12 * 60 * 60_000L // as in web/js/core/session.js

/** A session in a push, as the relay found it in the account. over says how it ended, if it did. */
class News(val session: Session, val over: JSONObject?) {
    companion object {
        private val ID = Regex("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}")

        /** offset is the account's clock minus this phone's. */
        fun read(text: String?, offset: Long, now: Long): News? = try {
            val data = JSONObject(text ?: return null)
            val session = Session(
                data.getString("id"), data.getString("kind"), false, data.getLong("startedAt") - offset, data.getLong("endsAt") - offset, now,
                round = data.optInt("round"), rounds = data.optInt("rounds"), rest = data.optLong("rest"), subject = data.optString("subject"),
            )
            News(session, data.optJSONObject("over"))
                .takeIf { ID.matches(session.id) && session.kind in listOf("focus", "break") && session.endsAt - session.startedAt in 1..LONGEST }
        } catch (_: JSONException) {
            null
        }
    }
}
