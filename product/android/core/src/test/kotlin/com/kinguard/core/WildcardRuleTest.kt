package com.kinguard.core

import com.kinguard.core.Fx.at
import com.kinguard.core.Fx.policy
import com.kinguard.core.Fx.rule
import com.kinguard.core.command.CommandProcessor
import com.kinguard.core.command.DeviceState
import com.kinguard.core.model.AppAction
import com.kinguard.core.model.Command
import com.kinguard.core.model.EventData
import com.kinguard.core.model.RequestKind
import com.kinguard.core.policy.BlockReason
import com.kinguard.core.policy.Decision
import com.kinguard.core.policy.EngineConfig
import com.kinguard.core.policy.PolicyEngine
import com.kinguard.core.policy.UsageToday
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs

/** v1.4: AppRule { appId: "*", action: "block", requiresApproval: true }. */
class WildcardRuleTest {
    private val engine = PolicyEngine(
        EngineConfig(
            alwaysAllowedApps = setOf("com.kinguard.agent", "com.android.dialer"),
            uncountedApps = setOf("com.android.launcher3", "com.android.systemui"),
            wildcardExemptApps = setOf("com.android.settings"),
        ),
    )
    private val now = at("2026-12-04T12:00")
    private val star = rule("*", AppAction.BLOCK, approval = true)

    private fun decide(app: String, p: com.kinguard.core.model.Policy, state: DeviceState = DeviceState(p)) =
        engine.decide(now, Fx.ZONE, app, UsageToday(), p, state)

    @Test fun `unknown apps need approval`() {
        val d = assertIs<Decision.Block>(decide("com.new.game", policy(rules = listOf(star))))
        assertEquals(BlockReason.NEEDS_APPROVAL, d.reason)
        // Plain block wildcard without requiresApproval reports APP_BLOCKED.
        assertEquals(BlockReason.APP_BLOCKED, assertIs<Decision.Block>(decide("x", policy(rules = listOf(rule("*", AppAction.BLOCK))))).reason)
    }

    @Test fun `specific rules always win over the wildcard, in any order`() {
        val p = policy(rules = listOf(rule("org.khanacademy.android", AppAction.ALLOW), star, rule("com.limited", AppAction.LIMIT, limit = 30)))
        assertIs<Decision.Allow>(decide("org.khanacademy.android", p))
        val limited = assertIs<Decision.Allow>(engine.decide(now, Fx.ZONE, "com.limited", UsageToday(mapOf("com.limited" to 10)), p))
        assertEquals(20, limited.remainingAppMinutes)
        val p2 = policy(rules = listOf(star, rule("com.blocked", AppAction.BLOCK)))
        assertEquals(BlockReason.APP_BLOCKED, assertIs<Decision.Block>(decide("com.blocked", p2)).reason)
    }

    @Test fun `system essentials are never caught by the wildcard`() {
        val p = policy(rules = listOf(star))
        for (app in listOf("com.kinguard.agent", "com.android.dialer", "com.android.launcher3", "com.android.systemui", "com.android.settings")) {
            assertIs<Decision.Allow>(decide(app, p), app)
        }
        // ...but a specific rule on an exempt app still applies.
        val p2 = policy(rules = listOf(star, rule("com.android.settings", AppAction.BLOCK)))
        assertIs<Decision.Block>(decide("com.android.settings", p2))
    }

    @Test fun `approval flow - request, unblock_app grant, then explicit allow rule from server`() {
        val proc = CommandProcessor()
        val p = policy(rules = listOf(star))
        var s = proc.recordRequest(DeviceState(p), "evt-1", EventData.Request(RequestKind.UNBLOCK_APP, target = "com.new.game"), now)
        s = proc.handle(
            s,
            Command("c1", "request_answer", now.toString(), buildJsonObject { put("requestId", "r1"); put("approved", true); put("eventId", "evt-1") }),
            now, Fx.ZONE,
        ).state
        assertIs<Decision.Allow>(decide("com.new.game", p, s), "temporary grant applies immediately")
        assertIs<Decision.Block>(decide("com.other.game", p, s), "other apps still need approval")
        // Server folds the approval into an explicit allow rule (v1.4).
        val p2 = p.copy(version = 2, appRules = listOf(star, rule("com.new.game", AppAction.ALLOW)))
        assertIs<Decision.Allow>(decide("com.new.game", p2, DeviceState(p2)))
    }

    @Test fun `wildcard does not change the device-level budget evaluation`() {
        val p = policy(budget = 60, rules = listOf(star))
        assertIs<Decision.Allow>(engine.decide(now, Fx.ZONE, null, UsageToday(mapOf("a" to 10)), p))
    }
}
