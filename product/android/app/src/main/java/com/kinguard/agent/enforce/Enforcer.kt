package com.kinguard.agent.enforce

import com.kinguard.agent.AppGraph
import com.kinguard.agent.Config
import com.kinguard.agent.systemService
import com.kinguard.agent.admin.DeviceOwnerPolicies
import com.kinguard.agent.service.Notifications
import com.kinguard.core.model.EventData
import com.kinguard.core.model.KinJson
import com.kinguard.core.policy.BlockReason
import com.kinguard.core.policy.Decision
import com.kinguard.core.policy.UsageToday
import com.kinguard.core.tamper.ProtectionSnapshot
import com.kinguard.core.util.TimeUtil
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import java.time.LocalDate

/**
 * Runs the core PolicyEngine against the live device state and drives the block overlay.
 * All work is serialized on one background lane; UI changes are posted to the main thread
 * by [KinAccessibilityService].
 */
@OptIn(ExperimentalCoroutinesApi::class)
class Enforcer(private val g: AppGraph) {
    private val lane = Dispatchers.Default.limitedParallelism(1)
    private val ignored by lazy { g.systemApps.ignoredForForeground() }
    private val alwaysAllowed by lazy { g.systemApps.alwaysAllowed() }

    @Volatile var foreground: String? = null
        private set
    private var usage = UsageToday()
    private var usageAtMillis = 0L
    private var usageDay: LocalDate? = null
    private var warnedDay: LocalDate? = null
    private var lastLocked: Boolean? = null
    private val reported = HashMap<String, Int>()

    private val _decision = MutableStateFlow<Decision>(Decision.Allow())
    val decision: StateFlow<Decision> = _decision

    /** From the accessibility service: the app whose window just came to front. */
    fun onForeground(pkg: String?, className: String?) {
        if (pkg == null || pkg in ignored) return
        // Our own windows: only real activities count (not the overlay we draw).
        if (pkg == g.context.packageName && className?.startsWith("com.kinguard.agent.ui.") != true) return
        if (pkg == foreground) return
        foreground = pkg
        evaluate()
    }

    fun evaluate(refreshUsage: Boolean = false) {
        g.scope.launch(lane) { evaluateNow(refreshUsage) }
    }

    private fun evaluateNow(refreshUsage: Boolean) {
        if (!g.prefs.isPaired) {
            KinAccessibilityService.hideBlock()
            _decision.value = Decision.Allow()
            return
        }
        val now = g.clock.now()
        val zone = g.agent.childZone()
        val today = TimeUtil.localDate(now, zone)
        if (refreshUsage || usageDay != today || System.currentTimeMillis() - usageAtMillis > Config.USAGE_REFRESH.toMillis()) {
            usage = UsageCollector.today(g.context, now, zone, g.clock.wallMinusTrustedMillis())
            usageAtMillis = System.currentTimeMillis()
            if (usageDay != today) reported.clear()
            usageDay = today
        }
        val state = g.stateRepo.state.value
        val fg = foreground
        val d = g.engine.decide(now, zone, fg, usage, state.policy, state)
        _decision.value = d
        // Device Owner: hard-suspend blocked apps (no-op when not owner or unchanged).
        DeviceOwnerPolicies.syncSuspended(g.context, state, now, alwaysAllowed)

        when (d) {
            is Decision.Block -> KinAccessibilityService.showBlock(d, fg, zone)
            is Decision.Allow -> {
                KinAccessibilityService.hideBlock()
                val left = d.remainingBudgetMinutes
                if (left != null && left <= Config.MINUTES_LEFT_WARNING && warnedDay != today) {
                    warnedDay = today
                    Notifications.minutesLeft(g.context, left)
                }
            }
        }
        val locked = d is Decision.Block && d.reason in setOf(BlockReason.LOCKED, BlockReason.PAUSED, BlockReason.SCHEDULE_BLOCK_ALL)
        if (locked != lastLocked) {
            lastLocked = locked
            g.context.systemService<android.app.NotificationManager>()
                .notify(Notifications.ID_STATUS, Notifications.status(g.context, locked))
        }
    }

    /** Emits cumulative app_usage for apps whose minutes changed since the last report. */
    fun reportUsage() {
        g.scope.launch(lane) {
            val date = usageDay?.toString() ?: return@launch
            for ((app, minutes) in usage.perAppMinutes) {
                if (reported[app] != minutes) {
                    reported[app] = minutes
                    g.agent.emit(EventData.AppUsage(app, minutes, date))
                }
            }
        }
    }

    /** Diffs protections (accessibility, usage access, VPN, admin...) into tamper events. */
    fun checkProtections() {
        g.scope.launch(lane) {
            val current = ProtectionChecker.snapshot(g.context)
            val prev = g.prefs.lastProtectionJson?.let { runCatching { KinJson.decodeFromString(ProtectionSnapshot.serializer(), it) }.getOrNull() }
            g.tamperMonitor.diff(prev, current).forEach { g.agent.emit(it) }
            g.prefs.lastProtectionJson = KinJson.encodeToString(ProtectionSnapshot.serializer(), current)
        }
    }
}
