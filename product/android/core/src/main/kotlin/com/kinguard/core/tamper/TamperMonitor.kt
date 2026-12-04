package com.kinguard.core.tamper

import com.kinguard.core.model.EventData
import com.kinguard.core.model.TamperKind
import com.kinguard.core.model.TamperState
import kotlinx.serialization.Serializable

/** Snapshot of the protections the agent depends on, read by the Android layer. */
@Serializable
data class ProtectionSnapshot(
    val accessibilityEnabled: Boolean,
    val usageAccessGranted: Boolean,
    val notificationsEnabled: Boolean,
    val deviceAdminActive: Boolean,
    val ourVpnActive: Boolean,
    /** A VPN is active that is not ours (another app took the VPN slot). */
    val foreignVpnActive: Boolean,
    val locationPermissionGranted: Boolean,
    val safeMode: Boolean = false,
    val overlayPermissionGranted: Boolean = true,
)

/**
 * Diffs consecutive [ProtectionSnapshot]s and clock findings into contract tamper events,
 * and derives the device `tamperState`.
 */
class TamperMonitor(
    /** Whether the policy needs location (permission loss only matters then). */
    private val locationRequired: () -> Boolean = { true },
    /** Whether the user expects the VPN filter on (web filtering configured). */
    private val vpnRequired: () -> Boolean = { true },
) {
    fun diff(previous: ProtectionSnapshot?, current: ProtectionSnapshot): List<EventData.Tamper> {
        val out = mutableListOf<EventData.Tamper>()
        fun lost(prev: Boolean?, cur: Boolean) = (prev ?: true) && !cur

        if (lost(previous?.accessibilityEnabled, current.accessibilityEnabled)) out += revoked("accessibility")
        if (lost(previous?.usageAccessGranted, current.usageAccessGranted)) out += revoked("usage_access")
        if (lost(previous?.notificationsEnabled, current.notificationsEnabled)) out += revoked("notifications")
        if (lost(previous?.overlayPermissionGranted, current.overlayPermissionGranted)) out += revoked("overlay")
        if (locationRequired() && lost(previous?.locationPermissionGranted, current.locationPermissionGranted)) out += revoked("location")
        if (lost(previous?.deviceAdminActive, current.deviceAdminActive)) out += EventData.Tamper(TamperKind.ADMIN_REMOVED)
        if (vpnRequired() && lost(previous?.ourVpnActive, current.ourVpnActive) && !current.foreignVpnActive) {
            out += revoked("vpn_filter_stopped")
        }
        if (current.foreignVpnActive && previous?.foreignVpnActive != true) out += EventData.Tamper(TamperKind.VPN_DETECTED)
        if (current.safeMode && previous?.safeMode != true) out += EventData.Tamper(TamperKind.SAFE_MODE)
        return out
    }

    fun clockEvents(findings: List<ClockFinding>): List<EventData.Tamper> = findings.map {
        when (it) {
            is ClockFinding.WallClockJumped -> EventData.Tamper(TamperKind.CLOCK_CHANGED, "jump_seconds=${it.skew.seconds}")
            is ClockFinding.WentBackwardsAcrossReboot -> EventData.Tamper(TamperKind.CLOCK_CHANGED, "backwards_after_reboot_seconds=${it.by.seconds}")
            is ClockFinding.DriftFromServer -> EventData.Tamper(TamperKind.CLOCK_CHANGED, "server_drift_seconds=${it.drift.seconds}")
        }
    }

    /** Local view of tamper state (the server keeps the authoritative one). */
    fun state(s: ProtectionSnapshot): TamperState = when {
        !s.accessibilityEnabled || !s.deviceAdminActive || s.foreignVpnActive || s.safeMode -> TamperState.COMPROMISED
        !s.usageAccessGranted || !s.notificationsEnabled || !s.overlayPermissionGranted ||
            (vpnRequired() && !s.ourVpnActive) || (locationRequired() && !s.locationPermissionGranted) -> TamperState.WARNING
        else -> TamperState.OK
    }

    private fun revoked(detail: String) = EventData.Tamper(TamperKind.PERMISSION_REVOKED, detail)
}

/**
 * Safe Mode disables third-party apps, so the agent cannot observe it directly (without Device
 * Owner's DISALLOW_SAFE_BOOT). It can notice afterwards that the boot counter advanced by more
 * than one since it last ran, i.e. the device booted at least once without the agent.
 */
object BootGapDetector {
    fun check(lastSeenBootCount: Int?, currentBootCount: Int): EventData.Tamper? {
        if (lastSeenBootCount == null || currentBootCount <= lastSeenBootCount + 1) return null
        return EventData.Tamper(
            TamperKind.SAFE_MODE,
            "booted_without_agent count=${currentBootCount - lastSeenBootCount - 1} (safe mode or agent disabled)",
        )
    }
}
