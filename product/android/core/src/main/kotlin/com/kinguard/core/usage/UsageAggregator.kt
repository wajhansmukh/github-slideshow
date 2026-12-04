package com.kinguard.core.usage

import com.kinguard.core.policy.UsageToday

/**
 * Platform-neutral view of android.app.usage.UsageEvents.Event. The Android layer maps
 * ACTIVITY_RESUMED -> FOREGROUND, ACTIVITY_PAUSED/STOPPED -> BACKGROUND,
 * SCREEN_NON_INTERACTIVE / KEYGUARD_SHOWN / DEVICE_SHUTDOWN -> SCREEN_OFF.
 */
data class UsageSample(val timeMillis: Long, val packageName: String?, val kind: Kind) {
    enum class Kind { FOREGROUND, BACKGROUND, SCREEN_OFF }
}

/**
 * Turns a time-ordered event stream for [fromMillis, toMillis) into per-app foreground minutes.
 * Handles: app already in foreground at window start (first event is BACKGROUND), app still in
 * foreground at window end, overlapping activities of the same app, screen-off without pause
 * events, and switching apps without an explicit pause (only one app is foreground at a time).
 */
object UsageAggregator {
    fun aggregateMillis(samples: List<UsageSample>, fromMillis: Long, toMillis: Long): Map<String, Long> {
        val totals = HashMap<String, Long>()
        var current: String? = null
        var since = fromMillis
        var first = true

        fun close(at: Long) {
            val app = current ?: return
            val end = at.coerceIn(fromMillis, toMillis)
            val start = since.coerceIn(fromMillis, toMillis)
            if (end > start) totals.merge(app, end - start, Long::plus)
            current = null
        }

        for (s in samples.sortedBy { it.timeMillis }) {
            if (s.timeMillis >= toMillis) break
            when (s.kind) {
                UsageSample.Kind.FOREGROUND -> {
                    if (current != s.packageName) {
                        close(s.timeMillis)
                        current = s.packageName
                        since = s.timeMillis
                    }
                }
                UsageSample.Kind.BACKGROUND -> {
                    if (first && current == null && s.packageName != null) {
                        // Was already foreground when the window opened.
                        current = s.packageName
                        since = fromMillis
                    }
                    if (current == s.packageName) close(s.timeMillis)
                }
                UsageSample.Kind.SCREEN_OFF -> close(s.timeMillis)
            }
            first = false
        }
        close(toMillis)
        return totals
    }

    /** Whole minutes, rounded down per app (consistent with "minutes used"). */
    fun usageToday(samples: List<UsageSample>, fromMillis: Long, toMillis: Long): UsageToday =
        UsageToday(aggregateMillis(samples, fromMillis, toMillis).mapValues { (it.value / 60_000L).toInt() }.filterValues { it > 0 })
}
