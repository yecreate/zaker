package io.github.yecreate.zaker

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager

/** Whether something rings or someone talks. Then nothing is blocked. It never listens. */
object Calls {
    private val RINGING = setOf(AudioAttributes.USAGE_NOTIFICATION_RINGTONE, AudioAttributes.USAGE_ALARM)
    private val TALKING = setOf(AudioAttributes.USAGE_VOICE_COMMUNICATION, AudioAttributes.USAGE_VOICE_COMMUNICATION_SIGNALLING)
    /** What apps call the screen of a call, because a video call can be silent for a moment. */
    private val SCREEN = Regex("voip|incall|incoming|callactivity|callscreen|rtccall|videocall|ringing", RegexOption.IGNORE_CASE)

    /** Players also talk to each other in games, so there only a ringing phone or a real phone call counts. */
    fun now(context: Context, screen: Front.Screen): Boolean {
        val audio = context.getSystemService(AudioManager::class.java)
        val usages = audio.activePlaybackConfigurations.map { it.audioAttributes.usage }
        if (audio.mode == AudioManager.MODE_IN_CALL || audio.mode == AudioManager.MODE_RINGTONE || usages.any(RINGING::contains)) return true
        if (Apps.isGame(context, screen.app)) return false
        return audio.mode != AudioManager.MODE_NORMAL || usages.any(TALKING::contains) || SCREEN.containsMatchIn(screen.name.substringAfterLast('.'))
    }
}
