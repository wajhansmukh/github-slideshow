package com.kinguard.agent

import android.util.Log
import androidx.core.content.ContextCompat
import com.kinguard.agent.admin.DeviceOwnerPolicies
import com.kinguard.agent.service.AgentService
import com.kinguard.agent.service.Notifications
import com.kinguard.agent.vpn.DnsVpnService
import com.kinguard.core.command.Effect
import com.kinguard.core.model.ChildZone
import com.kinguard.core.model.Command
import com.kinguard.core.model.Event
import com.kinguard.core.model.EventData
import com.kinguard.core.model.PairResponse
import com.kinguard.core.model.Policy
import com.kinguard.core.model.RequestKind
import com.kinguard.agent.net.ApiResult
import com.kinguard.core.tamper.BootGapDetector
import kotlinx.coroutines.launch
import java.time.ZoneId
import java.util.UUID

/**
 * The agent's controller: routes commands through the core state machine, performs effects,
 * creates events, and owns pairing / unpairing transitions.
 */
class Agent(private val g: AppGraph) {

    /** Zone for "today": Child.timeZone (policy, then pairing), default Asia/Dubai. */
    fun childZone(): ZoneId = ChildZone.resolve(g.stateRepo.state.value.policy?.timeZone, g.prefs.childTimeZone)

    fun onProcessStart() {
        if (g.prefs.isPaired && g.prefs.onboardingComplete) startAgentService()
    }

    fun startAgentService() {
        ContextCompat.startForegroundService(g.context, AgentService.intent(g.context))
    }

    // ---- events ---------------------------------------------------------------------------

    fun emit(data: EventData): Event? {
        val deviceId = g.prefs.deviceId ?: return null
        val e = Event.of(UUID.randomUUID().toString(), deviceId, g.clock.now().toString(), data)
        g.queue.enqueue(e)
        g.uploader.kick()
        return e
    }

    /** Child asks for more time / an app / a site. Shown to the parent; never auto-approved. */
    fun sendRequest(kind: RequestKind, target: String? = null, minutes: Int? = null, message: String? = null) {
        val req = EventData.Request(kind, target, minutes, message)
        val e = emit(req) ?: return
        g.stateRepo.update { g.processor.recordRequest(it, e.id, req, g.clock.now()) }
    }

    // ---- commands -------------------------------------------------------------------------

    fun onCommand(cmd: Command) {
        val now = g.clock.now()
        var effects: List<Effect> = emptyList()
        g.stateRepo.update { s ->
            val t = g.processor.handle(s, cmd, now, childZone())
            effects = t.effects
            t.state
        }
        perform(effects)
    }

    fun applyPolicy(policy: Policy) {
        var effects: List<Effect> = emptyList()
        g.stateRepo.update { s -> g.processor.applyPolicy(s, policy).also { effects = it.effects }.state }
        perform(effects)
    }

    private fun perform(effects: List<Effect>) {
        for (e in effects) when (e) {
            is Effect.ApplyPolicy -> {
                DnsVpnService.refresh(g.context)
                g.flavor.location.onPolicy(e.policy.location)
            }
            is Effect.Emit -> emit(e.data)
            is Effect.Ack -> if (!g.socket.sendAck(e.commandId)) Log.w(TAG, "ack not sent (socket down): ${e.commandId}")
            Effect.Reevaluate -> g.enforcer.evaluate()
            Effect.RequestLocation -> g.flavor.location.locateNow()
            is Effect.RequestAnswered -> Notifications.requestAnswered(g.context, e.approved)
            is Effect.Log -> Log.i(TAG, e.message)
        }
    }

    // ---- connectivity / time --------------------------------------------------------------

    fun onSocketConnected() {
        g.uploader.kick()
        // Catch up on anything missed while offline (server also re-sends on connect).
        g.scope.launch {
            when (val r = g.api.getPolicy()) {
                is ApiResult.Ok -> applyPolicy(r.value)
                ApiResult.Unauthorized -> onUnauthorized()
                else -> Unit
            }
        }
    }

    fun onServerTime(serverMillis: Long) {
        val findings = g.clock.onServerTime(serverMillis)
        g.tamperMonitor.clockEvents(findings).forEach { emit(it) }
    }

    fun checkClock() {
        g.tamperMonitor.clockEvents(g.clock.check()).forEach { emit(it) }
        g.enforcer.evaluate()
    }

    fun onBoot() {
        val current = g.clock.bootCount()
        BootGapDetector.check(g.prefs.lastSeenBootCount, current)?.let { emit(it) }
        g.prefs.lastSeenBootCount = current
        checkClock()
    }

    // ---- pairing --------------------------------------------------------------------------

    fun onPaired(r: PairResponse) {
        g.vault.deviceToken = r.deviceToken
        g.prefs.deviceId = r.deviceId
        g.prefs.childId = r.childId
        g.prefs.childDisplayName = r.childDisplayName
        g.prefs.childTimeZone = r.childTimeZone
        g.prefs.lastSeenBootCount = g.clock.bootCount()
        applyPolicy(r.policy)
    }

    /**
     * 401 / WS close 4001: the parent removed this device or the token was revoked. The server is
     * the source of truth, so the agent stops enforcing and tells the child (it never silently
     * keeps restricting an unmanaged device). Device Owner, if set, is released too.
     */
    fun onUnauthorized() {
        if (!g.prefs.isPaired) return
        Log.w(TAG, "device token rejected: unpairing")
        g.vault.deviceToken = null
        g.prefs.clearPairing()
        g.stateRepo.clear()
        g.socket.stop()
        g.uploader.stop()
        DnsVpnService.stop(g.context)
        DeviceOwnerPolicies.release(g.context)
        g.enforcer.evaluate()
        Notifications.unpaired(g.context)
        g.context.stopService(AgentService.intent(g.context))
    }

    private companion object { const val TAG = "Agent" }
}
