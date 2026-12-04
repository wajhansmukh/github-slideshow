package com.kinguard.core

import com.kinguard.core.Fx.at
import com.kinguard.core.Fx.policy
import com.kinguard.core.Fx.rule
import com.kinguard.core.Fx.schedule
import com.kinguard.core.command.DeviceState
import com.kinguard.core.command.Grant
import com.kinguard.core.command.LocalLock
import com.kinguard.core.model.AppAction
import com.kinguard.core.model.Platform
import com.kinguard.core.model.Policy
import com.kinguard.core.model.RequestKind
import com.kinguard.core.model.ScheduleMode
import com.kinguard.core.policy.BlockReason
import com.kinguard.core.policy.Decision
import com.kinguard.core.policy.EngineConfig
import com.kinguard.core.policy.PolicyEngine
import com.kinguard.core.policy.UsageToday
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs

class PolicyEngineTest {
    private val engine = PolicyEngine(
        EngineConfig(
            platform = Platform.ANDROID,
            alwaysAllowedApps = setOf("com.kinguard.agent", "com.android.dialer"),
            uncountedApps = setOf("com.android.launcher3"),
        ),
    )
    private val game = "com.example.game"
    private val noUsage = UsageToday()

    private fun decide(now: Instant, p: Policy?, app: String? = game, usage: UsageToday = noUsage, state: DeviceState = DeviceState(policy = p)) =
        engine.decide(now, Fx.ZONE, app, usage, p, state)

    private fun assertBlocked(d: Decision, reason: BlockReason): Decision.Block {
        assertIs<Decision.Block>(d, "expected block $reason")
        assertEquals(reason, d.reason)
        return d
    }

    // ---- pause / lock ---------------------------------------------------------------------

    @Test fun `no policy fails open`() = assertIs<Decision.Allow>(decide(at("2026-12-04T12:00"), null)).let { }

    @Test fun `paused blocks everything except always-allowed`() {
        val p = policy(paused = true)
        assertBlocked(decide(at("2026-12-04T12:00"), p), BlockReason.PAUSED)
        assertBlocked(decide(at("2026-12-04T12:00"), p, app = null), BlockReason.PAUSED)
        assertIs<Decision.Allow>(decide(at("2026-12-04T12:00"), p, app = "com.android.dialer"))
        assertIs<Decision.Allow>(decide(at("2026-12-04T12:00"), p, app = "com.kinguard.agent"))
    }

    @Test fun `pausedUntil bounds the pause`() {
        val p = policy(paused = true, pausedUntil = "2026-12-04T18:00:00Z") // 13:00 New York
        val b = assertBlocked(decide(at("2026-12-04T12:59"), p), BlockReason.PAUSED)
        assertEquals(Instant.parse("2026-12-04T18:00:00Z"), b.until)
        assertIs<Decision.Allow>(decide(at("2026-12-04T13:00"), p))
    }

    @Test fun `pausedUntil without paused flag does nothing`() {
        assertIs<Decision.Allow>(decide(at("2026-12-04T12:00"), policy(paused = false, pausedUntil = "2026-12-05T00:00:00Z")))
    }

    @Test fun `unparseable pausedUntil fails closed`() {
        assertBlocked(decide(at("2026-12-04T12:00"), policy(paused = true, pausedUntil = "tomorrow")), BlockReason.PAUSED)
    }

    @Test fun `unlock override suppresses pause for that version only`() {
        val p = policy(version = 3, paused = true)
        assertIs<Decision.Allow>(decide(at("2026-12-04T12:00"), p, state = DeviceState(p, unlockOverrideVersion = 3)))
        val p4 = p.copy(version = 4)
        assertBlocked(decide(at("2026-12-04T12:00"), p4, state = DeviceState(p4, unlockOverrideVersion = 3)), BlockReason.PAUSED)
    }

    @Test fun `local lock from lock_now wins and expires`() {
        val p = policy()
        val st = DeviceState(p, localLock = LocalLock("2026-12-04T16:00:00Z", "2026-12-04T17:00:00Z"))
        assertBlocked(decide(at("2026-12-04T11:30"), p, state = st), BlockReason.LOCKED)
        assertIs<Decision.Allow>(decide(at("2026-12-04T12:00"), p, state = st))
        val forever = DeviceState(null, localLock = LocalLock("2026-12-04T16:00:00Z", null))
        assertBlocked(decide(at("2027-01-01T00:00"), null, state = forever), BlockReason.LOCKED)
    }

    // ---- schedules ------------------------------------------------------------------------

    @Test fun `daytime schedule window`() {
        val p = policy(schedules = listOf(schedule("08:00", "15:00", name = "School")))
        assertIs<Decision.Allow>(decide(at("2026-12-04T07:59"), p))
        val b = assertBlocked(decide(at("2026-12-04T08:00"), p), BlockReason.SCHEDULE_BLOCK_ALL)
        assertEquals("School", b.detail)
        assertEquals(at("2026-12-04T15:00"), b.until)
        assertIs<Decision.Allow>(decide(at("2026-12-04T15:00"), p), "end is exclusive")
    }

    @Test fun `overnight window 21 to 07 belongs to the start day`() {
        // Only Friday (5). Fri 21:00 -> Sat 07:00 blocked; Thu 23:00 not blocked; Sat 21:00 not blocked.
        val p = policy(schedules = listOf(schedule("21:00", "07:00", days = listOf(5))))
        assertIs<Decision.Allow>(decide(at("2026-12-04T20:59"), p))
        assertBlocked(decide(at("2026-12-04T21:00"), p), BlockReason.SCHEDULE_BLOCK_ALL)
        assertBlocked(decide(at("2026-12-04T23:59"), p), BlockReason.SCHEDULE_BLOCK_ALL)
        val sat = assertBlocked(decide(at("2026-12-05T06:59"), p), BlockReason.SCHEDULE_BLOCK_ALL)
        assertEquals(at("2026-12-05T07:00"), sat.until)
        assertIs<Decision.Allow>(decide(at("2026-12-05T07:00"), p))
        assertIs<Decision.Allow>(decide(at("2026-12-03T23:00"), p), "Thursday not in days")
        assertIs<Decision.Allow>(decide(at("2026-12-05T21:30"), p), "Saturday not in days")
        assertIs<Decision.Allow>(decide(at("2026-12-04T03:00"), p), "Fri early morning belongs to Thu window")
    }

    @Test fun `sunday is day 0`() {
        val p = policy(schedules = listOf(schedule("00:00", "23:59", days = listOf(0))))
        assertBlocked(decide(at("2026-12-06T12:00"), p), BlockReason.SCHEDULE_BLOCK_ALL) // Sunday
        assertIs<Decision.Allow>(decide(at("2026-12-07T12:00"), p)) // Monday
    }

    @Test fun `start equals end means whole day`() {
        val p = policy(schedules = listOf(schedule("00:00", "00:00", days = listOf(5))))
        assertBlocked(decide(at("2026-12-04T00:00"), p), BlockReason.SCHEDULE_BLOCK_ALL)
        assertBlocked(decide(at("2026-12-04T23:59"), p), BlockReason.SCHEDULE_BLOCK_ALL)
        assertIs<Decision.Allow>(decide(at("2026-12-05T00:00"), p))
    }

    @Test fun `malformed schedule times are skipped`() {
        val p = policy(schedules = listOf(schedule("9pm", "07:00"), schedule("25:00", "07:00", name = "x")))
        assertIs<Decision.Allow>(decide(at("2026-12-04T23:00"), p))
    }

    @Test fun `overnight window across DST end uses wall clock`() {
        // 2026-11-01 01:00-03:00 EST change (clocks back at 02:00). Window Sat 21:00 -> Sun 07:00.
        val p = policy(schedules = listOf(schedule("21:00", "07:00", days = listOf(6))))
        val b = assertBlocked(decide(at("2026-11-01T06:30"), p), BlockReason.SCHEDULE_BLOCK_ALL)
        assertEquals(at("2026-11-01T07:00"), b.until)
    }

    @Test fun `allow_list_only blocks apps not explicitly allowed`() {
        val p = policy(
            schedules = listOf(schedule("08:00", "15:00", mode = ScheduleMode.ALLOW_LIST_ONLY, name = "School")),
            rules = listOf(rule("org.khanacademy.android", AppAction.ALLOW), rule("com.example.limited", AppAction.LIMIT, 60)),
        )
        val now = at("2026-12-04T10:00")
        assertBlocked(decide(now, p), BlockReason.SCHEDULE_ALLOW_LIST)
        assertBlocked(decide(now, p, app = "com.example.limited"), BlockReason.SCHEDULE_ALLOW_LIST)
        assertIs<Decision.Allow>(decide(now, p, app = "org.khanacademy.android"))
        assertIs<Decision.Allow>(decide(now, p, app = "com.android.dialer"))
        assertIs<Decision.Allow>(decide(at("2026-12-04T16:00"), p))
    }

    @Test fun `block_all beats allow rule`() {
        val p = policy(schedules = listOf(schedule("21:00", "07:00")), rules = listOf(rule("org.khanacademy.android", AppAction.ALLOW)))
        assertBlocked(decide(at("2026-12-04T22:00"), p, app = "org.khanacademy.android"), BlockReason.SCHEDULE_BLOCK_ALL)
    }

    // ---- app rules ------------------------------------------------------------------------

    @Test fun `blocked app and fire-platform rule both apply on android`() {
        val p = policy(rules = listOf(rule(game, AppAction.BLOCK), rule("com.other", AppAction.BLOCK, platform = Platform.FIRE)))
        assertBlocked(decide(at("2026-12-04T12:00"), p), BlockReason.APP_BLOCKED)
        assertBlocked(decide(at("2026-12-04T12:00"), p, app = "com.other"), BlockReason.APP_BLOCKED)
    }

    @Test fun `rules for other platforms are ignored`() {
        val p = policy(rules = listOf(rule(game, AppAction.BLOCK, platform = Platform.WINDOWS)))
        assertIs<Decision.Allow>(decide(at("2026-12-04T12:00"), p))
    }

    @Test fun `requiresApproval blocks until unblock_app grant`() {
        val p = policy(rules = listOf(rule(game, AppAction.ALLOW, approval = true)))
        val now = at("2026-12-04T12:00")
        assertBlocked(decide(now, p), BlockReason.NEEDS_APPROVAL)
        val g = Grant(RequestKind.UNBLOCK_APP, game, null, "2026-12-04T16:00:00Z", "2026-12-05T05:00:00Z")
        assertIs<Decision.Allow>(decide(now, p, state = DeviceState(p, grants = listOf(g))))
    }

    @Test fun `unblock_app grant overrides block rule until expiry`() {
        val p = policy(rules = listOf(rule(game, AppAction.BLOCK)))
        val g = Grant(RequestKind.UNBLOCK_APP, game, 30, "2026-12-04T17:00:00Z", "2026-12-04T17:30:00Z")
        val st = DeviceState(p, grants = listOf(g))
        assertIs<Decision.Allow>(decide(at("2026-12-04T12:15"), p, state = st))
        assertBlocked(decide(at("2026-12-04T12:30"), p, state = st), BlockReason.APP_BLOCKED)
    }

    @Test fun `per-app limit with remaining minutes and targeted more_time`() {
        val p = policy(rules = listOf(rule(game, AppAction.LIMIT, limit = 30)))
        val now = at("2026-12-04T12:00")
        val a = assertIs<Decision.Allow>(decide(now, p, usage = UsageToday(mapOf(game to 20))))
        assertEquals(10, a.remainingAppMinutes)
        val b = assertBlocked(decide(now, p, usage = UsageToday(mapOf(game to 30))), BlockReason.APP_LIMIT_REACHED)
        assertEquals(at("2026-12-05T00:00"), b.until)
        val g = Grant(RequestKind.MORE_TIME, game, 15, "2026-12-04T16:00:00Z", "2026-12-05T05:00:00Z")
        val c = assertIs<Decision.Allow>(decide(now, p, usage = UsageToday(mapOf(game to 30)), state = DeviceState(p, grants = listOf(g))))
        assertEquals(15, c.remainingAppMinutes)
    }

    // ---- budget ---------------------------------------------------------------------------

    @Test fun `daily budget counts all apps except allowed, essential and uncounted`() {
        val p = policy(budget = 60, rules = listOf(rule("org.khanacademy.android", AppAction.ALLOW)))
        val usage = UsageToday(
            mapOf(game to 40, "com.video" to 15, "org.khanacademy.android" to 300, "com.android.dialer" to 50, "com.android.launcher3" to 30),
        )
        val now = at("2026-12-04T12:00")
        val a = assertIs<Decision.Allow>(decide(now, p, usage = usage))
        assertEquals(5, a.remainingBudgetMinutes)
        assertBlocked(decide(now, p, usage = UsageToday(usage.perAppMinutes + (game to 45))), BlockReason.DAILY_BUDGET_REACHED)
        // explicitly allowed app is still usable after budget is gone
        assertIs<Decision.Allow>(decide(now, p, app = "org.khanacademy.android", usage = UsageToday(mapOf(game to 999))))
        // launcher (uncounted) gets the overlay once budget is gone
        assertBlocked(decide(now, p, app = "com.android.launcher3", usage = UsageToday(mapOf(game to 999))), BlockReason.DAILY_BUDGET_REACHED)
        // device-level (no foreground app)
        assertBlocked(decide(now, p, app = null, usage = UsageToday(mapOf(game to 60))), BlockReason.DAILY_BUDGET_REACHED)
    }

    @Test fun `bonus minutes today extend budget only on the day issued`() {
        val usage = UsageToday(mapOf(game to 70))
        val today = policy(budget = 60, bonus = 15, updatedAt = "2026-12-04T15:00:00Z")
        assertIs<Decision.Allow>(decide(at("2026-12-04T12:00"), today, usage = usage))
        val stale = policy(budget = 60, bonus = 15, updatedAt = "2026-12-03T15:00:00Z")
        assertBlocked(decide(at("2026-12-04T12:00"), stale, usage = usage), BlockReason.DAILY_BUDGET_REACHED)
    }

    @Test fun `local more_time grant applies until a newer policy folds it in`() {
        val p = policy(budget = 60, updatedAt = "2026-12-04T15:00:00Z")
        val g = Grant(RequestKind.MORE_TIME, null, 20, "2026-12-04T16:00:00Z", "2026-12-05T05:00:00Z")
        val usage = UsageToday(mapOf(game to 70))
        val a = assertIs<Decision.Allow>(decide(at("2026-12-04T12:00"), p, usage = usage, state = DeviceState(p, grants = listOf(g))))
        assertEquals(10, a.remainingBudgetMinutes)
        // Server later sends policy updated after the grant with bonus 20: not double counted.
        val p2 = p.copy(version = 2, updatedAt = "2026-12-04T16:00:05Z", bonusMinutesToday = 20)
        val b = assertIs<Decision.Allow>(decide(at("2026-12-04T12:00"), p2, usage = usage, state = DeviceState(p2, grants = listOf(g))))
        assertEquals(10, b.remainingBudgetMinutes)
    }

    @Test fun `no budget means unlimited`() {
        val a = assertIs<Decision.Allow>(decide(at("2026-12-04T12:00"), policy(), usage = UsageToday(mapOf(game to 10_000))))
        assertEquals(null, a.remainingBudgetMinutes)
    }

    @Test fun `precedence - pause beats schedule beats rule beats budget`() {
        val all = policy(paused = true, budget = 1, schedules = listOf(schedule("00:00", "00:00")), rules = listOf(rule(game, AppAction.BLOCK)))
        val now = at("2026-12-04T12:00")
        val used = UsageToday(mapOf(game to 100))
        assertBlocked(decide(now, all, usage = used), BlockReason.PAUSED)
        assertBlocked(decide(now, all.copy(paused = false), usage = used), BlockReason.SCHEDULE_BLOCK_ALL)
        assertBlocked(decide(now, all.copy(paused = false, schedules = emptyList()), usage = used), BlockReason.APP_BLOCKED)
        assertBlocked(decide(now, all.copy(paused = false, schedules = emptyList(), appRules = emptyList()), usage = used), BlockReason.DAILY_BUDGET_REACHED)
    }
}
