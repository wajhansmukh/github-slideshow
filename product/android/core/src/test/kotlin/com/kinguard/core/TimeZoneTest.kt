package com.kinguard.core

import com.kinguard.core.Fx.policy
import com.kinguard.core.Fx.rule
import com.kinguard.core.Fx.schedule
import com.kinguard.core.model.AppAction
import com.kinguard.core.model.ChildZone
import com.kinguard.core.model.KinJson
import com.kinguard.core.model.PairResponse
import com.kinguard.core.policy.BlockReason
import com.kinguard.core.policy.Decision
import com.kinguard.core.policy.PolicyEngine
import com.kinguard.core.policy.UsageToday
import java.time.Instant
import java.time.ZoneId
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs

/** Contract v1.1/v1.2: "today" is evaluated in Child.timeZone, default Asia/Dubai. */
class TimeZoneTest {
    private val dubai = ZoneId.of("Asia/Dubai")
    private val engine = PolicyEngine()

    @Test fun `zone resolution order and fallbacks`() {
        assertEquals(dubai, ChildZone.resolve(null, null))
        assertEquals(ZoneId.of("Europe/London"), ChildZone.resolve("Europe/London", "Asia/Dubai"))
        assertEquals(ZoneId.of("Asia/Riyadh"), ChildZone.resolve(null, "Asia/Riyadh"))
        assertEquals(dubai, ChildZone.resolve("Not/AZone", null))
    }

    @Test fun `policy and pair response accept timeZone fields additively`() {
        val p = KinJson.decodeFromString<com.kinguard.core.model.Policy>(
            """{"childId":"c","version":1,"updatedAt":"2026-12-04T00:00:00Z","timeZone":"Asia/Dubai"}""",
        )
        assertEquals("Asia/Dubai", p.timeZone)
        val r = KinJson.decodeFromString<PairResponse>(
            """{"deviceId":"d","deviceToken":"t","childId":"c","childDisplayName":"Sara","policy":{"childId":"c","version":1,"updatedAt":"2026-12-04T00:00:00Z"}}""",
        )
        assertEquals("Sara", r.childDisplayName)
    }

    @Test fun `bedtime is evaluated in Dubai regardless of UTC`() {
        // Sun-Thu bedtime 21:00-06:00 Dubai (UTC+4, no DST). Thursday 2026-12-03 21:30 Dubai = 17:30Z.
        val p = policy(schedules = listOf(schedule("21:00", "06:00", days = listOf(0, 1, 2, 3, 4))))
        val thuNight = Instant.parse("2026-12-03T17:30:00Z")
        val b = assertIs<Decision.Block>(engine.decide(thuNight, dubai, "app", UsageToday(), p))
        assertEquals(BlockReason.SCHEDULE_BLOCK_ALL, b.reason)
        assertEquals(Instant.parse("2026-12-04T02:00:00Z"), b.until) // Fri 06:00 Dubai
        // Friday 21:30 Dubai: weekend night, not in days.
        assertIs<Decision.Allow>(engine.decide(Instant.parse("2026-12-04T17:30:00Z"), dubai, "app", UsageToday(), p))
        // The same instant in UTC would be 17:30 Thursday: allowed. Shows the zone matters.
        assertIs<Decision.Allow>(engine.decide(thuNight, ZoneId.of("UTC"), "app", UsageToday(), p))
    }

    @Test fun `budget day boundary is Dubai midnight`() {
        val p = policy(budget = 60, rules = listOf(rule("x", AppAction.ALLOW)))
        val b = assertIs<Decision.Block>(engine.decide(Instant.parse("2026-12-04T10:00:00Z"), dubai, "app", UsageToday(mapOf("app" to 60)), p))
        assertEquals(Instant.parse("2026-12-04T20:00:00Z"), b.until) // 2026-12-05 00:00 Dubai
    }

    @Test fun `bonus issued yesterday in Dubai does not count today even if same UTC date`() {
        // updatedAt 2026-12-04T19:30Z = Dec 4 23:30 Dubai; now 2026-12-04T20:30Z = Dec 5 00:30 Dubai.
        val p = policy(budget = 30, bonus = 30, updatedAt = "2026-12-04T19:30:00Z")
        val now = Instant.parse("2026-12-04T20:30:00Z")
        assertEquals(0, engine.effectiveBonusMinutes(now, dubai, p, com.kinguard.core.command.DeviceState(p)))
        assertEquals(30, engine.effectiveBonusMinutes(now, ZoneId.of("UTC"), p, com.kinguard.core.command.DeviceState(p)))
    }
}
