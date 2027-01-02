package io.github.yecreate.zaker

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.ZoneId

class SessionTest {
    private val text = """{"version":1,"updatedAt":5,"data":{"id":"a","kind":"focus","demo":false,
        "startedAt":1000000,"endsAt":2500000,"seenAt":1200000,"stepIns":3}}"""
    private val zone = ZoneId.of("Africa/Cairo")
    private fun entry(now: Long) = JSONObject(Session.read(text)!!.entry(now, zone)).getJSONObject("data")

    @Test fun leavingEarlyIsAnEmergency() {
        val entry = entry(1_300_000)
        assertEquals("emergency", entry.getString("outcome"))
        assertEquals(1_300_000, entry.getLong("endedAt"))
        assertEquals("1970-01-01", entry.getString("day"))
    }

    @Test fun aSessionThatWasOverIsFinished() {
        val entry = entry(9_000_000)
        assertEquals("finished", entry.getString("outcome"))
        assertEquals(2_500_000, entry.getLong("endedAt"))
        assertEquals(3, entry.getInt("stepIns"))
    }

    @Test fun itMovesWhenTheClockIsSetBack() {
        val session = Session.read(text)!!.followClock(1_100_000)
        assertEquals(900_000, session.startedAt)
        assertEquals(2_400_000, session.endsAt)
    }

    @Test fun itReadsWhatItWrites() {
        val session = Session.start("focus", 25, 1_000)
        assertEquals(session, Session.read(session.record(1_000)))
        assertEquals("zaker:history:${session.id}", session.saved)
        assertTrue(session.isOver(1_501_000) && !session.isOver(1_500_999))
    }

    @Test fun aNewerFormatIsNotTouched() {
        assertNull(Session.read(text.replaceFirst(":1,", ":2,")))
        assertNull(Session.read("nonsense"))
        assertNull(Session.read(null))
    }
}
