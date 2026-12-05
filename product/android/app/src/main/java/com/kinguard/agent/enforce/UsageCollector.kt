package com.kinguard.agent.enforce

import com.kinguard.agent.systemService
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.os.Build
import com.kinguard.core.policy.UsageToday
import com.kinguard.core.usage.UsageAggregator
import com.kinguard.core.usage.UsageSample
import java.time.Instant
import java.time.ZoneId

/** Reads today's foreground events from UsageStatsManager and aggregates them in core. */
object UsageCollector {
    /**
     * @param now trusted now; "today" starts at local midnight in [zone] (Child.timeZone).
     * @param wallOffsetMillis wall clock minus trusted clock. UsageStats timestamps are wall-clock,
     *        so a child who moves the clock does not shift the query window.
     */
    fun today(ctx: Context, now: Instant, zone: ZoneId, wallOffsetMillis: Long): UsageToday {
        val usm = ctx.systemService<UsageStatsManager>() ?: return UsageToday()
        val startTrusted = now.atZone(zone).toLocalDate().atStartOfDay(zone).toInstant().toEpochMilli()
        val from = startTrusted + wallOffsetMillis
        val to = now.toEpochMilli() + wallOffsetMillis
        val samples = ArrayList<UsageSample>(512)
        val events = runCatching { usm.queryEvents(from, to) }.getOrNull() ?: return UsageToday()
        val e = UsageEvents.Event()
        while (events.hasNextEvent()) {
            events.getNextEvent(e)
            val kind = when (e.eventType) {
                UsageEvents.Event.ACTIVITY_RESUMED -> UsageSample.Kind.FOREGROUND
                UsageEvents.Event.ACTIVITY_PAUSED -> UsageSample.Kind.BACKGROUND
                UsageEvents.Event.SCREEN_NON_INTERACTIVE, UsageEvents.Event.KEYGUARD_SHOWN -> UsageSample.Kind.SCREEN_OFF
                else -> if (Build.VERSION.SDK_INT >= 29 && e.eventType == UsageEvents.Event.ACTIVITY_STOPPED) UsageSample.Kind.BACKGROUND
                else if (e.eventType == UsageEvents.Event.DEVICE_SHUTDOWN) UsageSample.Kind.SCREEN_OFF
                else null
            } ?: continue
            samples += UsageSample(e.timeStamp, e.packageName, kind)
        }
        return UsageAggregator.usageToday(samples, from, to)
    }
}
