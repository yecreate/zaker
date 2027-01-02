package io.github.yecreate.zaker

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.LocalDateTime
import java.time.ZoneId

class ReminderTest {
    private val cairo = ZoneId.of("Africa/Cairo")
    private fun time(text: String) = LocalDateTime.parse(text).atZone(cairo).toInstant().toEpochMilli()
    private fun every(every: String) = Reminder("a", "Math", time("2027-04-28T20:00"), every)

    @Test fun onceComesOnce() {
        assertEquals(time("2027-04-28T20:00"), every("once").next(time("2027-04-28T19:59"), cairo))
        assertNull(every("once").next(time("2027-04-28T20:00"), cairo))
    }

    @Test fun staysAtTheSameTimeWhenTheClocksChange() {
        assertEquals(time("2027-05-01T20:00"), every("day").next(time("2027-05-01T12:00"), cairo))
        assertEquals(time("2027-05-05T20:00"), every("week").next(time("2027-04-28T20:00"), cairo))
        assertEquals(time("2037-04-28T20:00"), every("day").next(time("2037-04-28T19:00"), cairo))
    }

    @Test fun readsMyOwnAndTheOnesOfGroups() {
        val one = """{"id":"a","text":"Math","at":5,"every":"day"}"""
        val all = Reminder.read("""{"version":1,"data":{"list":[$one,{"id":"b"}]}}""", """{"version":1,"data":{"groups":[{"id":"g","name":"Exams","list":[$one]},{"id":"h"}]}}""")
        assertEquals(listOf("", "Exams"), all.map { it.group })
        assertEquals(emptyList<Reminder>(), Reminder.read(null, "damaged"))
    }
}
