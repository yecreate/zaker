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

    private val round = Session.read(text)!!.copy(
        id = "1a2b3c4d-0000-4000-8000-000000000000", round = 2, rounds = 4, rest = 300_000, subject = "Physics",
    )

    @Test fun aBreakFollowsByItself() {
        val rest = round.breakAfter(2_500_000)!!
        assertEquals(listOf("9a2b3c4d-0000-4000-8000-000000000000", "break", 2_500_000L, 2_800_000L), listOf(rest.id, rest.kind, rest.startedAt, rest.endsAt))
        assertEquals(2_740_000L, rest.warnsAt)
        assertEquals(rest, Session.read(rest.record(2_500_000)))
        assertTrue(!rest.isLongBreak && round.copy(round = 4).breakAfter(2_500_000)!!.isLongBreak)
        assertNull("it is over too", round.breakAfter(2_800_000))
        assertNull("without a set there is none", Session.read(text)!!.breakAfter(2_500_000))
        assertNull(rest.breakAfter(2_700_000))
        assertNull(round.warnsAt)
    }

    @Test fun theHistoryRemembersTheRound() {
        val entry = JSONObject(round.entry(9_000_000, zone)).getJSONObject("data")
        assertEquals(listOf<Any>(2, "Physics"), listOf(entry.get("round"), entry.get("subject")))
        assertTrue(!entry.has("rounds") && !entry(9_000_000).has("subject"))
        assertEquals(round, Session.read(round.record(1)))
        val quit = round.copy(id = "b", round = 3).entry(1_300_000, zone)
        assertEquals(3, Session.nextRound(listOf(round.entry(9_000_000, zone), quit, "nonsense", entry(9_000_000).toString()), 4, 3_000_000))
        assertEquals(1, Session.nextRound(listOf(round.copy(round = 4).entry(9_000_000, zone)), 4, 3_000_000))
        assertEquals("after hours away", 1, Session.nextRound(listOf(round.entry(9_000_000, zone)), 4, 20_000_000))
        assertEquals(1, Session.nextRound(emptyList(), 4, 1))
        assertEquals("from a clock that was far ahead", 1, Session.nextRound(listOf(round.copy(startedAt = 890_000_000, endsAt = 900_000_000).entry(900_000_000, zone)), 4, 3_000_000))
    }

    @Test fun aNewerFormatIsNotTouched() {
        assertNull(Session.read(text.replaceFirst(":1,", ":2,")))
        assertNull(Session.read("nonsense"))
        assertNull(Session.read(null))
    }
}
