package com.kinguard.core.command

import com.kinguard.core.model.Command
import com.kinguard.core.model.EventData
import com.kinguard.core.model.ParsedCommand
import com.kinguard.core.model.Policy
import com.kinguard.core.model.RequestKind
import com.kinguard.core.util.TimeUtil
import java.time.Duration
import java.time.Instant
import java.time.ZoneId

/** Side effects the Android layer must perform after a transition, in order. */
sealed interface Effect {
    /** Reconfigure enforcement (VPN rules, geofences, schedules alarms) for this policy. */
    data class ApplyPolicy(val policy: Policy) : Effect
    /** Queue/send this event (e.g. policy_applied). */
    data class Emit(val data: EventData) : Effect
    /** Send `{ "commandId": ... }` over the socket. */
    data class Ack(val commandId: String) : Effect
    /** Re-run the policy engine now (lock state or grants changed). */
    data object Reevaluate : Effect
    /** Take a fresh location fix and emit a `location` event. */
    data object RequestLocation : Effect
    /** Tell the child the outcome of their request (visible notification). */
    data class RequestAnswered(val kind: RequestKind, val target: String?, val approved: Boolean, val minutes: Int?) : Effect
    /**
     * v1.3 parent-authorised removal. Performed AFTER the preceding Ack has been sent: clear
     * Device Owner restrictions, stop always-on VPN and the service, notify the child, then
     * clearDeviceOwnerApp. Local state has already been wiped.
     */
    data object Release : Effect
    /** Something was wrong with the command; logged, never shown to the child. */
    data class Log(val message: String) : Effect
}

data class Transition(val state: DeviceState, val effects: List<Effect>)

/**
 * Command handling state machine: (DeviceState, Command) -> (DeviceState', Effects).
 * Pure and deterministic; persistence and I/O happen in the caller.
 *
 * Guarantees:
 *  - Idempotent per command id (re-delivery after reconnect only re-acks).
 *  - Policy versions are monotonic: older/equal versions are never applied; the device answers
 *    with policy_applied(currentVersion) so the server learns what is actually enforced.
 *  - Every command gets exactly one reply: policy_applied for policy_update, ack otherwise.
 */
class CommandProcessor(
    private val maxRecentCommandIds: Int = 200,
    /** Applied when a more_time approval carries no minutes at all. */
    private val defaultMoreTimeMinutes: Int = 15,
) {
    fun handle(state: DeviceState, command: Command, now: Instant, zone: ZoneId): Transition {
        val parsed = ParsedCommand.parse(command)
        if (command.id in state.recentCommandIds) {
            val reply = if (parsed is ParsedCommand.PolicyUpdate) {
                state.appliedPolicyVersion?.let { Effect.Emit(EventData.PolicyApplied(it)) } ?: Effect.Ack(command.id)
            } else Effect.Ack(command.id)
            return Transition(state, listOf(reply, Effect.Log("duplicate command ${command.id}")))
        }
        val base = state.prune(now).copy(recentCommandIds = (state.recentCommandIds + command.id).takeLast(maxRecentCommandIds))

        return when (parsed) {
            is ParsedCommand.PolicyUpdate -> {
                val t = applyPolicy(base, parsed.policy)
                // Rejected (wrong child): no policy_applied was produced, so ack to keep "exactly one reply".
                if (t.effects.none { it is Effect.Emit }) t.copy(effects = t.effects + Effect.Ack(command.id)) else t
            }

            is ParsedCommand.LockNow -> {
                val until = TimeUtil.parseInstant(parsed.until)
                when {
                    parsed.until != null && until == null ->
                        Transition(base.copy(localLock = LocalLock(now.toString(), null)),
                            listOf(Effect.Ack(command.id), Effect.Reevaluate, Effect.Log("lock_now: bad until '${parsed.until}', locking indefinitely")))
                    until != null && until <= now ->
                        Transition(base, listOf(Effect.Ack(command.id), Effect.Log("lock_now: until already passed")))
                    else ->
                        Transition(base.copy(localLock = LocalLock(now.toString(), parsed.until)), listOf(Effect.Ack(command.id), Effect.Reevaluate))
                }
            }

            is ParsedCommand.Unlock -> {
                val p = base.policy
                val override = if (p != null && p.paused) p.version else base.unlockOverrideVersion
                Transition(base.copy(localLock = null, unlockOverrideVersion = override), listOf(Effect.Ack(command.id), Effect.Reevaluate))
            }

            is ParsedCommand.LocateNow -> Transition(base, listOf(Effect.Ack(command.id), Effect.RequestLocation))

            // Ack first: the server revokes the token after the ack, and teardown closes the socket.
            is ParsedCommand.Release -> Transition(DeviceState(recentCommandIds = base.recentCommandIds), listOf(Effect.Ack(command.id), Effect.Release))

            is ParsedCommand.RequestAnswer -> {
                val ans = parsed.data
                // v1.3: match on eventId (id of our request event); requestId kept for servers
                // that reuse the event id. Unmatched answers are acked; the backend also folds
                // approvals into the next policy_update.
                val key = listOfNotNull(ans.eventId, ans.requestId).firstOrNull { it in base.pendingRequests }
                    ?: return Transition(base, listOf(Effect.Ack(command.id), Effect.Log("request_answer for unknown request ${ans.requestId}")))
                val pending = base.pendingRequests.getValue(key)
                val remaining = base.copy(pendingRequests = base.pendingRequests - key)
                val effects = mutableListOf<Effect>(Effect.Ack(command.id))
                val minutes = ans.minutes ?: pending.minutes
                var next = remaining
                if (ans.approved) {
                    val grantMinutes = if (pending.kind == RequestKind.MORE_TIME) minutes ?: defaultMoreTimeMinutes else minutes
                    val expires = when {
                        pending.kind == RequestKind.MORE_TIME -> TimeUtil.startOfNextDay(now, zone)
                        grantMinutes != null -> now.plus(Duration.ofMinutes(grantMinutes.toLong()))
                        else -> TimeUtil.startOfNextDay(now, zone)
                    }
                    next = remaining.copy(grants = remaining.grants + Grant(pending.kind, pending.target, grantMinutes, now.toString(), expires.toString()))
                    effects += Effect.Reevaluate
                    effects += Effect.RequestAnswered(pending.kind, pending.target, true, grantMinutes)
                } else {
                    effects += Effect.RequestAnswered(pending.kind, pending.target, false, null)
                }
                Transition(next, effects)
            }

            is ParsedCommand.Unknown -> Transition(base, listOf(Effect.Ack(command.id), Effect.Log("unknown command type ${parsed.type}")))
            is ParsedCommand.Malformed -> Transition(base, listOf(Effect.Ack(command.id), Effect.Log("malformed ${parsed.type}: ${parsed.error}")))
        }
    }

    /**
     * Applies a policy from any source (policy_update command, pairing response, GET /v1/devices/policy).
     * Emits policy_applied with the version actually in force.
     */
    fun applyPolicy(state: DeviceState, incoming: Policy): Transition {
        val current = state.policy
        if (current != null && current.childId != incoming.childId) {
            return Transition(state, listOf(Effect.Log("policy for other child ${incoming.childId} ignored")))
        }
        if (current != null && incoming.version <= current.version) {
            return Transition(state, listOf(Effect.Emit(EventData.PolicyApplied(current.version))))
        }
        val next = state.copy(policy = incoming, unlockOverrideVersion = null)
        return Transition(next, listOf(Effect.ApplyPolicy(incoming), Effect.Emit(EventData.PolicyApplied(incoming.version)), Effect.Reevaluate))
    }

    /** Record a child request we just queued, keyed by its Event id. */
    fun recordRequest(state: DeviceState, eventId: String, request: EventData.Request, now: Instant): DeviceState =
        state.copy(pendingRequests = state.pendingRequests + (eventId to PendingRequest(request.kind, request.target, request.minutes, now.toString())))

    /** Domains temporarily allowed via approved unblock_site requests (merged into the web filter). */
    fun grantedSites(state: DeviceState, now: Instant): List<String> =
        state.activeGrants(now).filter { it.kind == RequestKind.UNBLOCK_SITE }.mapNotNull { it.target }
}
