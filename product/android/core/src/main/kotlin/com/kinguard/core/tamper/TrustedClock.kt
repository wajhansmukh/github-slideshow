package com.kinguard.core.tamper

import kotlinx.serialization.Serializable
import java.time.Duration
import java.time.Instant

/**
 * One reading of the device's two clocks:
 *  - [wallMillis]    System.currentTimeMillis()  (user-changeable)
 *  - [elapsedMillis] SystemClock.elapsedRealtime() (monotonic since boot, not user-changeable)
 *  - [bootCount]     Settings.Global.BOOT_COUNT (or any per-boot id) to detect reboots
 */
data class ClockSample(val wallMillis: Long, val elapsedMillis: Long, val bootCount: Int)

/** Persisted anchor: "at elapsed E on boot B the true (server) time was T". */
@Serializable
data class TimeAnchor(
    val trustedEpochMillis: Long,
    val elapsedMillis: Long,
    val bootCount: Int,
    /** True if T came from the server; false if it is only the device wall clock (unverified). */
    val serverVerified: Boolean,
    /** Last wall-clock reading we checked, to detect jumps between checks. */
    val lastWallMillis: Long,
    val lastElapsedMillis: Long,
)

sealed interface ClockFinding {
    /** Wall clock moved relative to monotonic time by [skew] between two checks on the same boot. */
    data class WallClockJumped(val skew: Duration) : ClockFinding
    /** After reboot the wall clock is earlier than the last trusted time (set back while off / in recovery). */
    data class WentBackwardsAcrossReboot(val by: Duration) : ClockFinding
    /** Server time sync shows the wall clock is off by [drift]. */
    data class DriftFromServer(val drift: Duration) : ClockFinding
}

/**
 * Tamper detection for the "change the clock to get more screen time" bypass.
 *
 * The policy engine must use [trustedNow] (server-anchored monotonic time), never the raw wall
 * clock; then changing the clock does not change enforcement, and this class reports it as a
 * `tamper { kind: "clock_changed" }` event.
 */
class TrustedClock(
    private var anchor: TimeAnchor? = null,
    /** Allowed disagreement before we call it tampering (NTP corrections, timezone is not a factor: epoch based). */
    private val tolerance: Duration = Duration.ofMinutes(2),
) {
    val currentAnchor: TimeAnchor? get() = anchor

    /** Best estimate of real time. Falls back to the wall clock only before any anchor exists. */
    fun trustedNow(sample: ClockSample): Instant {
        val a = anchor ?: return Instant.ofEpochMilli(sample.wallMillis)
        if (a.bootCount != sample.bootCount) {
            // Rebooted since the anchor; monotonic time restarted. Until the next server sync,
            // use the wall clock but never earlier than the last trusted time.
            return Instant.ofEpochMilli(maxOf(sample.wallMillis, lastTrusted(a)))
        }
        return Instant.ofEpochMilli(a.trustedEpochMillis + (sample.elapsedMillis - a.elapsedMillis))
    }

    /** Server time arrived (HTTP Date header, WS hello, or explicit time endpoint). */
    fun onServerTime(serverEpochMillis: Long, sample: ClockSample): List<ClockFinding> {
        val findings = mutableListOf<ClockFinding>()
        val drift = Duration.ofMillis(sample.wallMillis - serverEpochMillis)
        if (drift.abs() > tolerance) findings += ClockFinding.DriftFromServer(drift)
        anchor = TimeAnchor(
            trustedEpochMillis = serverEpochMillis,
            elapsedMillis = sample.elapsedMillis,
            bootCount = sample.bootCount,
            serverVerified = true,
            lastWallMillis = sample.wallMillis,
            lastElapsedMillis = sample.elapsedMillis,
        )
        return findings
    }

    /**
     * Periodic / event-driven check (call on ACTION_TIME_CHANGED, on boot and on a timer).
     * Compares wall-clock delta with monotonic delta since the last check.
     */
    fun check(sample: ClockSample): List<ClockFinding> {
        val a = anchor
        if (a == null) {
            anchor = TimeAnchor(sample.wallMillis, sample.elapsedMillis, sample.bootCount, false, sample.wallMillis, sample.elapsedMillis)
            return emptyList()
        }
        val findings = mutableListOf<ClockFinding>()
        if (a.bootCount == sample.bootCount) {
            val wallDelta = sample.wallMillis - a.lastWallMillis
            val monoDelta = sample.elapsedMillis - a.lastElapsedMillis
            val skew = Duration.ofMillis(wallDelta - monoDelta)
            if (skew.abs() > tolerance) findings += ClockFinding.WallClockJumped(skew)
            anchor = a.copy(lastWallMillis = sample.wallMillis, lastElapsedMillis = sample.elapsedMillis)
        } else {
            // Reboot: the last trusted time is a lower bound for "now".
            val trustedFloor = lastTrusted(a)
            val behind = trustedFloor - sample.wallMillis
            if (behind > tolerance.toMillis()) findings += ClockFinding.WentBackwardsAcrossReboot(Duration.ofMillis(behind))
            val base = maxOf(sample.wallMillis, trustedFloor)
            anchor = TimeAnchor(base, sample.elapsedMillis, sample.bootCount, false, sample.wallMillis, sample.elapsedMillis)
        }
        return findings
    }

    /** Latest instant we know was real: the anchor advanced to the last same-boot check. */
    private fun lastTrusted(a: TimeAnchor): Long = a.trustedEpochMillis + (a.lastElapsedMillis - a.elapsedMillis)
}
