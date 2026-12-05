package com.kinguard.core.policy

import com.kinguard.core.command.DeviceState
import com.kinguard.core.model.AppAction
import com.kinguard.core.model.AppRule
import com.kinguard.core.model.Platform
import com.kinguard.core.model.Policy
import com.kinguard.core.model.RequestKind
import com.kinguard.core.model.Schedule
import com.kinguard.core.model.ScheduleMode
import com.kinguard.core.util.TimeUtil
import java.time.Instant
import java.time.ZoneId
import java.time.ZonedDateTime

/** Foreground minutes used today (device-local day), per package. */
data class UsageToday(val perAppMinutes: Map<String, Int> = emptyMap()) {
    fun minutesFor(appId: String): Int = perAppMinutes[appId] ?: 0
}

enum class BlockReason {
    /** `lock_now` command from a parent. */
    LOCKED,
    /** Policy `paused` (optionally bounded by `pausedUntil`). */
    PAUSED,
    /** Inside a `block_all` schedule window. */
    SCHEDULE_BLOCK_ALL,
    /** Inside an `allow_list_only` schedule window and app is not explicitly allowed. */
    SCHEDULE_ALLOW_LIST,
    /** App rule action = block. */
    APP_BLOCKED,
    /** App rule requiresApproval = true and no approval granted yet. */
    NEEDS_APPROVAL,
    /** Per-app daily limit used up. */
    APP_LIMIT_REACHED,
    /** Total daily budget (+ bonus) used up. */
    DAILY_BUDGET_REACHED,
}

sealed interface Decision {
    data class Allow(
        /** Minutes left on the daily budget, null if no budget applies to this app. */
        val remainingBudgetMinutes: Int? = null,
        /** Minutes left on this app's own limit, null if none. */
        val remainingAppMinutes: Int? = null,
    ) : Decision

    data class Block(
        val reason: BlockReason,
        /** Human-readable context (schedule name etc.) for the overlay. */
        val detail: String? = null,
        /** When the block is expected to lift, if known. */
        val until: Instant? = null,
    ) : Decision
}

data class EngineConfig(
    /** Platform this agent runs on; rules for ANDROID and FIRE both apply (same package names). */
    val platform: Platform = Platform.ANDROID,
    /**
     * Never blocked and never counted: our own agent, phone/dialer, emergency info, SOS.
     * Keeping these reachable is a safety requirement, not a convenience.
     */
    val alwaysAllowedApps: Set<String> = emptySet(),
    /** Not counted toward the budget but still subject to locks (e.g. the launcher, keyboard). */
    val uncountedApps: Set<String> = emptySet(),
    /**
     * Never matched by the v1.4 wildcard rule `appId:"*"`: core system components the device
     * needs (launcher, system UI, keyboard, Settings for emergency/accessibility). Specific rules
     * still apply to them. [alwaysAllowedApps] and [uncountedApps] are implicitly exempt too.
     */
    val wildcardExemptApps: Set<String> = emptySet(),
)

/** Result of evaluating schedules at an instant. */
data class ActiveSchedule(val schedule: Schedule, val endsAt: Instant)

/**
 * Pure decision function: (now, foregroundApp, usageToday, policy + local state) -> Allow | Block.
 * No I/O; the Android layer calls this on every foreground change and on a periodic tick.
 *
 * Evaluation order (first match wins):
 *  1. always-allowed apps          -> Allow
 *  2. local lock (lock_now)        -> LOCKED
 *  3. policy paused/pausedUntil    -> PAUSED   (unless an `unlock` override exists for this version)
 *  4. block_all schedule           -> SCHEDULE_BLOCK_ALL
 *  5. requiresApproval             -> NEEDS_APPROVAL   (unblock_app grant overrides)
 *  6. app rule block               -> APP_BLOCKED      (unblock_app grant overrides)
 *     Rules: a specific appId wins; otherwise the v1.4 wildcard "*" (system essentials exempt).
 *  7. allow_list_only schedule     -> SCHEDULE_ALLOW_LIST unless rule=allow or grant
 *  8. per-app limit                -> APP_LIMIT_REACHED (more_time grant w/ target extends)
 *  9. rule=allow                   -> Allow, exempt from budget
 * 10. daily budget + bonus         -> DAILY_BUDGET_REACHED
 */
class PolicyEngine(private val config: EngineConfig = EngineConfig()) {

    fun decide(
        now: Instant,
        zone: ZoneId,
        foregroundApp: String?,
        usage: UsageToday,
        policy: Policy?,
        state: DeviceState = DeviceState(policy = policy),
    ): Decision {
        if (foregroundApp != null && foregroundApp in config.alwaysAllowedApps) return Decision.Allow()

        // Local lock applies even before the first policy arrives.
        state.localLock?.takeIf { it.isActive(now) }?.let {
            return Decision.Block(BlockReason.LOCKED, until = TimeUtil.parseInstant(it.until))
        }

        // No policy yet (fresh install, never synced): fail open, but the agent shows "not set up".
        if (policy == null) return Decision.Allow()

        pauseBlock(now, policy, state)?.let { return it }

        val active = activeSchedules(now, zone, policy.schedules)
        active.filter { it.schedule.mode == ScheduleMode.BLOCK_ALL }
            .maxByOrNull { it.endsAt }
            ?.let { return Decision.Block(BlockReason.SCHEDULE_BLOCK_ALL, it.schedule.name, it.endsAt) }

        // Device-level evaluation (no foreground app, e.g. screen just turned on).
        if (foregroundApp == null) return budgetDecision(now, zone, usage, policy, state, null)

        val rule = ruleFor(policy, foregroundApp)
        val grants = state.activeGrants(now)
        val unblockGrant = grants.firstOrNull { it.kind == RequestKind.UNBLOCK_APP && it.target == foregroundApp }

        if (rule?.requiresApproval == true && unblockGrant == null) {
            return Decision.Block(BlockReason.NEEDS_APPROVAL, foregroundApp)
        }
        if (rule?.action == AppAction.BLOCK && unblockGrant == null) {
            return Decision.Block(BlockReason.APP_BLOCKED, foregroundApp)
        }
        active.firstOrNull { it.schedule.mode == ScheduleMode.ALLOW_LIST_ONLY }?.let { s ->
            if (rule?.action != AppAction.ALLOW && unblockGrant == null) {
                return Decision.Block(BlockReason.SCHEDULE_ALLOW_LIST, s.schedule.name, s.endsAt)
            }
        }

        var remainingApp: Int? = null
        if (rule?.action == AppAction.LIMIT && rule.dailyLimitMinutes != null) {
            val extra = grants.filter { it.kind == RequestKind.MORE_TIME && it.target == foregroundApp }
                .sumOf { it.minutes ?: 0 }
            val left = rule.dailyLimitMinutes + extra - usage.minutesFor(foregroundApp)
            if (left <= 0) {
                return Decision.Block(BlockReason.APP_LIMIT_REACHED, foregroundApp, TimeUtil.startOfNextDay(now, zone))
            }
            remainingApp = left
        }

        // Explicitly allowed apps are exempt from the total budget. Uncounted apps (launcher)
        // fall through: they do not consume budget, but are blocked once it is exhausted so the
        // child sees the overlay on the home screen too.
        if (rule?.action == AppAction.ALLOW) return Decision.Allow(null, remainingApp)

        return when (val d = budgetDecision(now, zone, usage, policy, state, foregroundApp)) {
            is Decision.Allow -> d.copy(remainingAppMinutes = remainingApp)
            is Decision.Block -> d
        }
    }

    /** Minutes counted toward the daily budget: excludes always-allowed, uncounted and rule=allow apps. */
    fun countedMinutes(usage: UsageToday, policy: Policy): Int {
        val allowed = policy.appRules.filter { appliesHere(it) && it.action == AppAction.ALLOW }.map { it.appId }.toSet()
        return usage.perAppMinutes.entries
            .filter { (app, _) -> app !in config.alwaysAllowedApps && app !in config.uncountedApps && app !in allowed }
            .sumOf { it.value }
    }

    /** Effective bonus = policy.bonusMinutesToday (if issued today) + local more_time grants newer than the policy. */
    fun effectiveBonusMinutes(now: Instant, zone: ZoneId, policy: Policy, state: DeviceState): Int {
        val today = TimeUtil.localDate(now, zone)
        val policyUpdated = TimeUtil.parseInstant(policy.updatedAt)
        val policyBonus = if (policyUpdated != null && TimeUtil.localDate(policyUpdated, zone) == today) {
            policy.bonusMinutesToday
        } else 0
        val localBonus = state.activeGrants(now)
            .filter { it.kind == RequestKind.MORE_TIME && it.target == null }
            .filter { g ->
                val at = TimeUtil.parseInstant(g.grantedAt)
                // Grants older than the policy are assumed to be folded into bonusMinutesToday by the server.
                at != null && (policyUpdated == null || at > policyUpdated) && TimeUtil.localDate(at, zone) == today
            }
            .sumOf { it.minutes ?: 0 }
        return policyBonus + localBonus
    }

    fun activeSchedules(now: Instant, zone: ZoneId, schedules: List<Schedule>): List<ActiveSchedule> {
        val today = TimeUtil.localDate(now, zone)
        val out = mutableListOf<ActiveSchedule>()
        for (s in schedules) {
            val start = TimeUtil.parseHhMm(s.start) ?: continue
            val end = TimeUtil.parseHhMm(s.end) ?: continue
            // A window belongs to the day it starts on; check yesterday too for overnight windows.
            for (offset in longArrayOf(-1, 0)) {
                val day = today.plusDays(offset)
                if (TimeUtil.contractDay(day.dayOfWeek) !in s.days) continue
                val startAt: ZonedDateTime = day.atTime(start).atZone(zone)
                val endAt: ZonedDateTime = when {
                    end == java.time.LocalTime.MAX -> day.plusDays(1).atStartOfDay(zone)
                    end > start -> day.atTime(end).atZone(zone)
                    else -> day.plusDays(1).atTime(end).atZone(zone) // overnight, or start == end => 24h
                }
                val st = startAt.toInstant()
                val en = endAt.toInstant()
                if (now >= st && now < en) out += ActiveSchedule(s, en)
            }
        }
        return out
    }

    /**
     * The rule governing [appId]: a specific rule always wins; otherwise the v1.4 wildcard
     * `appId:"*"` (e.g. block + requiresApproval = "every other app needs approval"), unless
     * the app is an exempt system component.
     */
    fun ruleFor(policy: Policy, appId: String): AppRule? =
        policy.appRules.lastOrNull { it.appId == appId && appliesHere(it) }
            ?: policy.appRules.lastOrNull { it.appId == WILDCARD && appliesHere(it) }
                ?.takeIf { appId !in config.wildcardExemptApps && appId !in config.uncountedApps && appId !in config.alwaysAllowedApps }

    companion object {
        /** v1.4: AppRule.appId matching every app without a specific rule. */
        const val WILDCARD = "*"
    }

    private fun appliesHere(rule: AppRule): Boolean = when (config.platform) {
        Platform.ANDROID, Platform.FIRE -> rule.platform == Platform.ANDROID || rule.platform == Platform.FIRE
        else -> rule.platform == config.platform
    }

    private fun pauseBlock(now: Instant, policy: Policy, state: DeviceState): Decision.Block? {
        if (!policy.paused) return null
        if (state.unlockOverrideVersion == policy.version) return null
        val until = TimeUtil.parseInstant(policy.pausedUntil)
        if (policy.pausedUntil != null && until == null) {
            // Unparseable pausedUntil: fail closed (stay paused) - safer than silently unlocking.
            return Decision.Block(BlockReason.PAUSED)
        }
        if (until != null && now >= until) return null
        return Decision.Block(BlockReason.PAUSED, until = until)
    }

    private fun budgetDecision(
        now: Instant, zone: ZoneId, usage: UsageToday, policy: Policy, state: DeviceState, app: String?,
    ): Decision {
        val budget = policy.dailyBudgetMinutes ?: return Decision.Allow()
        val total = budget + effectiveBonusMinutes(now, zone, policy, state)
        val left = total - countedMinutes(usage, policy)
        if (left <= 0) {
            return Decision.Block(BlockReason.DAILY_BUDGET_REACHED, app, TimeUtil.startOfNextDay(now, zone))
        }
        return Decision.Allow(remainingBudgetMinutes = left)
    }
}
