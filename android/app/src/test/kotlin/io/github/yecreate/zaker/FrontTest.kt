package io.github.yecreate.zaker

import org.junit.Assert.assertEquals
import org.junit.Test

class FrontTest {
    private val front = Front()
    private fun apps() = front.screens().map { it.app }

    @Test fun theOpenAppIsInFront() {
        front.opened("home", "H", 1, alone = true)
        front.left("home", "H")
        assertEquals(listOf("home"), apps()) // while the next one opens
        front.opened("video", "V", 2)
        assertEquals(listOf("video"), apps())
    }

    @Test fun twoAppsCanShareTheScreen() {
        front.opened("video", "V", 1)
        front.opened("notes", "N", 2)
        assertEquals(listOf("video", "notes"), apps())
        front.left("video", "V")
        assertEquals(listOf("notes"), apps())
    }

    @Test fun nothingIsBesideTheHomeScreen() {
        front.opened("video", "V", 1)
        front.opened("home", "H", 2, alone = true)
        assertEquals(listOf("home"), apps())
    }

    @Test fun movingInsideAnAppDoesNotStartItAgain() {
        front.opened("video", "V", 1)
        front.left("video", "V")
        front.opened("video", "W", 5)
        assertEquals(1, front.screens().single().since)
    }
}
