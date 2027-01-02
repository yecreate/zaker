package io.github.yecreate.zaker

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class NewsTest {
    private val id = "22222222-2222-4222-8222-222222222222"
    private fun text(more: JSONObject.() -> Unit = {}) = JSONObject()
        .put("id", id).put("kind", "focus").put("startedAt", 1_000_000).put("endsAt", 2_500_000).put("over", JSONObject.NULL)
        .put("round", 2).put("rounds", 4).put("rest", 300_000).put("subject", "Maths").apply(more).toString()

    @Test fun aSessionFromTheAccountBecomesOneHere() {
        val news = News.read(text(), 0, 1_100_000)!!
        assertNull(news.over)
        val again = Session.read(news.session.record(1_100_000))!!
        assertEquals(news.session, again)
        assertEquals(listOf(id, "focus", 2, 4, 300_000L, "Maths"), again.run { listOf(id, kind, round, rounds, rest, subject) })
    }

    @Test fun timesFollowTheClockOfThisPhone() {
        val session = News.read(text(), 60_000, 1_100_000)!!.session
        assertEquals(940_000, session.startedAt)
        assertEquals(2_440_000, session.endsAt)
    }

    @Test fun whatMakesNoSenseIsRefused() {
        assertNull(News.read(null, 0, 0))
        assertNull(News.read("{}", 0, 0))
        assertNull(News.read(text { put("id", "../x") }, 0, 0))
        assertNull(News.read(text { put("kind", "nap") }, 0, 0))
        assertNull(News.read(text { put("endsAt", 1_000_000) }, 0, 0))
        assertNull(News.read(text { put("endsAt", 1_000_000 + 13 * 60 * 60_000L) }, 0, 0))
    }

    @Test fun itEndsHereTheWayItEndedThere() {
        val over = JSONObject().put("endedAt", 1_200_000).put("outcome", "quit").put("day", "2027-01-02").put("stepIns", 1)
        val news = News.read(text { put("over", over) }, 0, 1_300_000)!!
        val entry = JSONObject(news.session.endedElsewhere(news.over!!, 1_300_000)!!).getJSONObject("data")
        assertEquals(listOf(id, 1_000_000L, 1_200_000L, "quit", 1), entry.run { listOf(getString("id"), getLong("startedAt"), getLong("endedAt"), getString("outcome"), getInt("stepIns")) })
        assertNotNull(News.read(text { put("over", JSONObject()) }, 0, 0)!!.over)
        assertNull(news.session.endedElsewhere(JSONObject(), 1_300_000))
    }
}
