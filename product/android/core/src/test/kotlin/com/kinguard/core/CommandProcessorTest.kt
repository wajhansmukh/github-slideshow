package com.kinguard.core

import com.kinguard.core.Fx.at
import com.kinguard.core.Fx.policy
import com.kinguard.core.command.CommandProcessor
import com.kinguard.core.command.DeviceState
import com.kinguard.core.command.Effect
import com.kinguard.core.command.LocalLock
import com.kinguard.core.model.Command
import com.kinguard.core.model.EventData
import com.kinguard.core.model.KinJson
import com.kinguard.core.model.Policy
import com.kinguard.core.model.RequestKind
import com.kinguard.core.policy.BlockReason
import com.kinguard.core.policy.Decision
import com.kinguard.core.policy.PolicyEngine
import com.kinguard.core.policy.UsageToday
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

class CommandProcessorTest {
    private val proc = CommandProcessor()
    private val now = at("2026-12-04T12:00")
    private var n = 0

    private fun cmd(type: String, data: JsonObject = JsonObject(emptyMap()), id: String = "c${n++}") =
        Command(id, type, now.toString(), data)

    private fun policyUpdate(p: Policy, id: String = "c${n++}") =
        cmd("policy_update", buildJsonObject { put("policy", KinJson.encodeToJsonElement(Policy.serializer(), p)) }, id)

    private fun handle(s: DeviceState, c: Command, at: Instant = now) = proc.handle(s, c, at, Fx.ZONE)

    @Test fun `policy_update applies newer version and replies policy_applied`() {
        val t = handle(DeviceState(), policyUpdate(policy(version = 5)))
        assertEquals(5, t.state.appliedPolicyVersion)
        assertEquals(
            listOf(Effect.ApplyPolicy(policy(version = 5)), Effect.Emit(EventData.PolicyApplied(5)), Effect.Reevaluate),
            t.effects,
        )
    }

    @Test fun `older or equal versions are not applied but current version is reported`() {
        val s = DeviceState(policy(version = 5, budget = 60))
        val t = handle(s, policyUpdate(policy(version = 4, budget = 999)))
        assertEquals(60, t.state.policy!!.dailyBudgetMinutes)
        assertEquals(listOf<Effect>(Effect.Emit(EventData.PolicyApplied(5))), t.effects)
        assertEquals(listOf<Effect>(Effect.Emit(EventData.PolicyApplied(5))), handle(s, policyUpdate(policy(version = 5))).effects)
    }

    @Test fun `policy for another child is rejected with an ack`() {
        val s = DeviceState(policy(version = 1))
        val t = handle(s, policyUpdate(policy(version = 9).copy(childId = "other"), id = "x"))
        assertEquals(1, t.state.appliedPolicyVersion)
        assertTrue(Effect.Ack("x") in t.effects)
    }

    @Test fun `duplicate command ids are idempotent`() {
        val s1 = handle(DeviceState(policy()), cmd("lock_now", id = "dup")).state
        val t = handle(s1.copy(localLock = null), cmd("lock_now", id = "dup"))
        assertNull(t.state.localLock, "not re-applied")
        assertEquals(Effect.Ack("dup"), t.effects.first())
    }

    @Test fun `lock_now with and without until, unlock clears`() {
        val p = policy()
        val locked = handle(DeviceState(p), cmd("lock_now", buildJsonObject { put("until", "2026-12-04T18:00:00Z") }, "l1"))
        assertEquals(listOf(Effect.Ack("l1"), Effect.Reevaluate), locked.effects)
        assertEquals("2026-12-04T18:00:00Z", locked.state.localLock!!.until)
        val engine = PolicyEngine()
        assertIs<Decision.Block>(engine.decide(now, Fx.ZONE, "app", UsageToday(), p, locked.state))

        val past = handle(DeviceState(p), cmd("lock_now", buildJsonObject { put("until", "2026-12-01T00:00:00Z") }))
        assertNull(past.state.localLock)

        val indefinite = handle(DeviceState(p), cmd("lock_now")).state
        assertEquals(LocalLock(now.toString(), null), indefinite.localLock)
        val unlocked = handle(indefinite, cmd("unlock", id = "u1"))
        assertNull(unlocked.state.localLock)
        assertEquals(listOf(Effect.Ack("u1"), Effect.Reevaluate), unlocked.effects)
    }

    @Test fun `unlock while policy paused overrides pause until next policy version`() {
        val p = policy(version = 3, paused = true)
        val engine = PolicyEngine()
        val s = handle(DeviceState(p), cmd("unlock")).state
        assertEquals(3, s.unlockOverrideVersion)
        assertIs<Decision.Allow>(engine.decide(now, Fx.ZONE, "app", UsageToday(), s.policy, s))
        val s2 = handle(s, policyUpdate(policy(version = 4, paused = true))).state
        assertNull(s2.unlockOverrideVersion)
        val d = engine.decide(now, Fx.ZONE, "app", UsageToday(), s2.policy, s2)
        assertEquals(BlockReason.PAUSED, assertIs<Decision.Block>(d).reason)
    }

    @Test fun `locate_now requests location`() {
        assertEquals(listOf(Effect.Ack("loc"), Effect.RequestLocation), handle(DeviceState(), cmd("locate_now", id = "loc")).effects)
    }

    @Test fun `request_answer approved more_time creates grant for today`() {
        var s = DeviceState(policy(budget = 60, updatedAt = "2026-12-04T15:00:00Z"))
        s = proc.recordRequest(s, "req-1", EventData.Request(RequestKind.MORE_TIME, minutes = 30), now.minusSeconds(60))
        val t = handle(s, cmd("request_answer", buildJsonObject { put("requestId", "req-1"); put("approved", true); put("minutes", 20) }, "a1"))
        assertTrue(t.state.pendingRequests.isEmpty())
        val g = t.state.grants.single()
        assertEquals(RequestKind.MORE_TIME, g.kind)
        assertEquals(20, g.minutes, "parent's minutes override requested minutes")
        assertEquals(at("2026-12-05T00:00").toString(), g.expiresAt)
        assertEquals(listOf(Effect.Ack("a1"), Effect.Reevaluate, Effect.RequestAnswered(RequestKind.MORE_TIME, null, true, 20)), t.effects)
        val d = PolicyEngine().decide(now, Fx.ZONE, "app", UsageToday(mapOf("app" to 70)), t.state.policy, t.state)
        assertEquals(10, assertIs<Decision.Allow>(d).remainingBudgetMinutes)
    }

    @Test fun `request_answer more_time without minutes uses requested then default`() {
        var s = proc.recordRequest(DeviceState(policy()), "r1", EventData.Request(RequestKind.MORE_TIME, minutes = 25), now)
        s = proc.recordRequest(s, "r2", EventData.Request(RequestKind.MORE_TIME), now)
        s = handle(s, cmd("request_answer", buildJsonObject { put("requestId", "r1"); put("approved", true) })).state
        s = handle(s, cmd("request_answer", buildJsonObject { put("requestId", "r2"); put("approved", true) })).state
        assertEquals(listOf(25, 15), s.grants.map { it.minutes })
    }

    @Test fun `request_answer unblock_site and unblock_app`() {
        var s = proc.recordRequest(DeviceState(policy()), "site", EventData.Request(RequestKind.UNBLOCK_SITE, target = "wikipedia.org"), now)
        s = proc.recordRequest(s, "app", EventData.Request(RequestKind.UNBLOCK_APP, target = "com.game"), now)
        s = handle(s, cmd("request_answer", buildJsonObject { put("requestId", "site"); put("approved", true); put("minutes", 30) })).state
        s = handle(s, cmd("request_answer", buildJsonObject { put("requestId", "app"); put("approved", true) })).state
        assertEquals(listOf("wikipedia.org"), proc.grantedSites(s, now))
        assertEquals(emptyList(), proc.grantedSites(s, now.plusSeconds(31 * 60)))
        val appGrant = s.grants.single { it.kind == RequestKind.UNBLOCK_APP }
        assertEquals(at("2026-12-05T00:00").toString(), appGrant.expiresAt)
    }

    @Test fun `request_answer denied and unknown request`() {
        val s = proc.recordRequest(DeviceState(policy()), "r", EventData.Request(RequestKind.UNBLOCK_APP, target = "com.game"), now)
        val denied = handle(s, cmd("request_answer", buildJsonObject { put("requestId", "r"); put("approved", false) }, "d"))
        assertTrue(denied.state.grants.isEmpty())
        assertTrue(denied.state.pendingRequests.isEmpty())
        assertEquals(listOf(Effect.Ack("d"), Effect.RequestAnswered(RequestKind.UNBLOCK_APP, "com.game", false, null)), denied.effects)
        val unknown = handle(DeviceState(), cmd("request_answer", buildJsonObject { put("requestId", "nope"); put("approved", true) }, "u"))
        assertEquals(Effect.Ack("u"), unknown.effects.first())
    }

    @Test fun `unknown and malformed commands are acked, state unchanged`() {
        val s = DeviceState(policy())
        val u = handle(s, cmd("future_thing", id = "f"))
        assertEquals(Effect.Ack("f"), u.effects.first())
        assertEquals(s.policy, u.state.policy)
        val m = handle(s, cmd("policy_update", buildJsonObject { put("policy", "garbage") }, "m"))
        assertEquals(Effect.Ack("m"), m.effects.first())
        assertEquals(s.policy, m.state.policy)
    }

    @Test fun `expired grants and locks are pruned on transitions and recent ids are bounded`() {
        val small = CommandProcessor(maxRecentCommandIds = 3)
        var s = DeviceState(policy(), localLock = LocalLock("2026-12-04T10:00:00Z", "2026-12-04T11:00:00Z"))
        repeat(5) { s = small.handle(s, cmd("locate_now"), now, Fx.ZONE).state }
        assertNull(s.localLock)
        assertEquals(3, s.recentCommandIds.size)
    }

    @Test fun `device state round trips through json`() {
        var s = proc.recordRequest(DeviceState(policy()), "r", EventData.Request(RequestKind.MORE_TIME, minutes = 5), now)
        s = handle(s, cmd("lock_now")).state
        val json = KinJson.encodeToString(DeviceState.serializer(), s)
        assertEquals(s, KinJson.decodeFromString(DeviceState.serializer(), json))
    }
}

class RequestMatchingTest {
    private val proc = CommandProcessor()
    private val now = Fx.at("2026-12-04T12:00")

    private fun answer(requestId: String, eventId: String? = null) = Command(
        "cmd-$requestId", "request_answer", now.toString(),
        buildJsonObject { put("requestId", requestId); put("approved", true); put("minutes", 10); if (eventId != null) put("eventId", eventId) },
    )

    @Test fun `v1_3 eventId matches even with server-generated requestId`() {
        val s = proc.recordRequest(DeviceState(policy()), "evt-1", EventData.Request(RequestKind.MORE_TIME, minutes = 30), now)
        val t = proc.handle(s, answer("server-uuid", eventId = "evt-1"), now, Fx.ZONE)
        assertEquals(10, t.state.grants.single().minutes)
        assertTrue(t.state.pendingRequests.isEmpty())
    }

    @Test fun `eventId picks the right one of several pending requests, unmatched answers are ignored`() {
        var s = proc.recordRequest(DeviceState(policy()), "evt-1", EventData.Request(RequestKind.MORE_TIME, minutes = 30), now)
        s = proc.recordRequest(s, "evt-2", EventData.Request(RequestKind.UNBLOCK_SITE, target = "a.com"), now)
        val t = proc.handle(s, answer("server-uuid-2", eventId = "evt-2"), now, Fx.ZONE)
        assertEquals(RequestKind.UNBLOCK_SITE, t.state.grants.single().kind)
        assertEquals(setOf("evt-1"), t.state.pendingRequests.keys)
        // No eventId and unknown requestId: no guessing, even with a single pending request.
        val single = proc.recordRequest(DeviceState(policy()), "evt-9", EventData.Request(RequestKind.MORE_TIME), now)
        val u = proc.handle(single, answer("server-uuid-3"), now, Fx.ZONE)
        assertTrue(u.state.grants.isEmpty())
        assertEquals(Effect.Ack("cmd-server-uuid-3"), u.effects.first())
    }

    @Test fun `release acks first, then releases, and wipes local state`() {
        var s = proc.recordRequest(DeviceState(policy(paused = true)), "evt-1", EventData.Request(RequestKind.MORE_TIME), now)
        s = s.copy(localLock = com.kinguard.core.command.LocalLock(now.toString(), null))
        val t = proc.handle(s, Command("rel-1", "release", now.toString()), now, Fx.ZONE)
        assertEquals(listOf(Effect.Ack("rel-1"), Effect.Release), t.effects)
        assertNull(t.state.policy)
        assertNull(t.state.localLock)
        assertTrue(t.state.pendingRequests.isEmpty())
        // After release nothing is enforced.
        assertIs<Decision.Allow>(PolicyEngine().decide(now, Fx.ZONE, "app", UsageToday(), t.state.policy, t.state))
        // Re-delivery is idempotent (ack only, no second teardown).
        assertEquals(listOf<Effect>(Effect.Ack("rel-1")), proc.handle(t.state, Command("rel-1", "release", now.toString()), now, Fx.ZONE).effects.take(1))
    }

    @Test fun `stale pending requests are pruned after a day`() {
        val s = proc.recordRequest(DeviceState(policy()), "old", EventData.Request(RequestKind.MORE_TIME), now.minusSeconds(90_000))
        val t = proc.handle(s, Command("x", "locate_now", now.toString()), now, Fx.ZONE)
        assertTrue(t.state.pendingRequests.isEmpty())
    }
}
