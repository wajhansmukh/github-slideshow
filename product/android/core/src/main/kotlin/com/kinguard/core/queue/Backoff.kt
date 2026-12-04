package com.kinguard.core.queue

import java.time.Duration
import kotlin.math.min
import kotlin.math.pow
import kotlin.random.Random

/**
 * Exponential backoff with "equal jitter": delay = d/2 + rand(0..d/2), d = min(max, initial * 2^attempt).
 * Used for WebSocket reconnects and event upload retries.
 */
class ExponentialBackoff(
    private val initial: Duration = Duration.ofSeconds(1),
    private val max: Duration = Duration.ofMinutes(5),
    private val multiplier: Double = 2.0,
    private val random: Random = Random.Default,
) {
    var attempt: Int = 0
        private set

    fun nextDelay(): Duration {
        val raw = initial.toMillis() * multiplier.pow(min(attempt, 30).toDouble())
        val capped = min(raw, max.toMillis().toDouble()).toLong()
        attempt++
        val half = capped / 2
        return Duration.ofMillis(half + if (half > 0) random.nextLong(half + 1) else 0)
    }

    fun reset() {
        attempt = 0
    }
}
