package io.github.yecreate.zaker

import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class RulesTest {
    private fun rules(mode: String) =
        Rules.read("""{"version":1,"updatedAt":1,"data":{"mode":"$mode","blocked":["app:a"],"allowed":["app:b"]}}""")!!

    @Test fun rulesAreLikeInThePage() {
        assertTrue(rules("default").block("a"))
        assertFalse(rules("default").block("c"))
        assertTrue(rules("strict").block("a") && rules("strict").block("c"))
        assertFalse(rules("strict").block("b"))
    }

    @Test fun nothingIsBlockedWithoutRules() {
        assertNull(Rules.read("nonsense"))
        assertFalse(Rules.NONE.block("a"))
    }
}
