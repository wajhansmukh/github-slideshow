package com.kinguard.core

import com.kinguard.core.model.TamperKind
import com.kinguard.core.model.TamperState
import com.kinguard.core.tamper.ClockFinding
import com.kinguard.core.tamper.ClockSample
import com.kinguard.core.tamper.ProtectionSnapshot
import com.kinguard.core.tamper.TamperMonitor
import com.kinguard.core.tamper.TrustedClock
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertTrue

class TamperTest {
    private val t0 = Instant.parse("2026-12-04T17:00:00Z").toEpochMilli()
    private val min = 60_000L

    @Test fun `trusted time follows monotonic clock, not wall clock changes`() {
        val c = TrustedClock()
        c.onServerTime(t0, ClockSample(t0, 1_000, 1))
        // Child moves wall clock back 3h, 10 minutes of real time pass.
        val s = ClockSample(t0 - 180 * min + 10 * min, 1_000 + 10 * min, 1)
        assertEquals(Instant.ofEpochMilli(t0 + 10 * min), c.trustedNow(s))
        val f = c.check(s)
        val jump = assertIs<ClockFinding.WallClockJumped>(f.single())
        assertEquals(-180 * 60L, jump.skew.seconds)
    }

    @Test fun `small NTP corrections are tolerated`() {
        val c = TrustedClock()
        c.onServerTime(t0, ClockSample(t0, 0, 1))
        assertTrue(c.check(ClockSample(t0 + 5 * min + 30_000, 5 * min, 1)).isEmpty())
    }

    @Test fun `drift from server is reported on sync`() {
        val c = TrustedClock()
        val f = c.onServerTime(t0, ClockSample(t0 + 60 * min, 0, 1))
        assertEquals(3600, assertIs<ClockFinding.DriftFromServer>(f.single()).drift.seconds)
        assertTrue(c.onServerTime(t0, ClockSample(t0 + 30_000, 0, 1)).isEmpty())
    }

    @Test fun `clock set back across reboot is detected and trusted time never goes backwards`() {
        val c = TrustedClock()
        c.onServerTime(t0, ClockSample(t0, 5_000, 1))
        c.check(ClockSample(t0 + 60 * min, 5_000 + 60 * min, 1))
        // Reboot (boot 2), wall clock set to yesterday.
        val after = ClockSample(t0 - 24 * 60 * min, 2_000, 2)
        assertEquals(Instant.ofEpochMilli(t0 + 60 * min), c.trustedNow(after))
        val f = c.check(after)
        assertIs<ClockFinding.WentBackwardsAcrossReboot>(f.single())
        // Anchor re-based on last trusted time, continues monotonically.
        assertEquals(Instant.ofEpochMilli(t0 + 61 * min), c.trustedNow(ClockSample(after.wallMillis + min, 2_000 + min, 2)))
        assertEquals(false, c.currentAnchor!!.serverVerified)
    }

    @Test fun `normal reboot is not tamper`() {
        val c = TrustedClock()
        c.onServerTime(t0, ClockSample(t0, 5_000, 1))
        assertTrue(c.check(ClockSample(t0 + 10 * min, 1_000, 2)).isEmpty())
    }

    @Test fun `first check without anchor is a baseline`() {
        val c = TrustedClock()
        assertTrue(c.check(ClockSample(t0, 0, 1)).isEmpty())
        assertEquals(Instant.ofEpochMilli(t0 + min), c.trustedNow(ClockSample(t0 + min, min, 1)))
    }

    private val healthy = ProtectionSnapshot(
        accessibilityEnabled = true, usageAccessGranted = true, notificationsEnabled = true, deviceAdminActive = true,
        ourVpnActive = true, foreignVpnActive = false, locationPermissionGranted = true,
    )

    @Test fun `protection diff produces contract tamper kinds`() {
        val m = TamperMonitor()
        assertTrue(m.diff(healthy, healthy).isEmpty())
        val revoked = m.diff(healthy, healthy.copy(accessibilityEnabled = false, usageAccessGranted = false))
        assertEquals(listOf("accessibility", "usage_access"), revoked.map { it.detail })
        assertTrue(revoked.all { it.kind == TamperKind.PERMISSION_REVOKED })
        assertEquals(TamperKind.ADMIN_REMOVED, m.diff(healthy, healthy.copy(deviceAdminActive = false)).single().kind)
        // Another VPN took over: report vpn_detected, not "our vpn stopped".
        val vpn = m.diff(healthy, healthy.copy(ourVpnActive = false, foreignVpnActive = true))
        assertEquals(listOf(TamperKind.VPN_DETECTED), vpn.map { it.kind })
        assertEquals(TamperKind.SAFE_MODE, m.diff(null, healthy.copy(safeMode = true)).single().kind)
        // Only transitions are reported.
        assertTrue(m.diff(healthy.copy(foreignVpnActive = true), healthy.copy(foreignVpnActive = true)).isEmpty())
    }

    @Test fun `location loss ignored when not required and state levels`() {
        val m = TamperMonitor(locationRequired = { false })
        assertTrue(m.diff(healthy, healthy.copy(locationPermissionGranted = false)).isEmpty())
        assertEquals(TamperState.OK, m.state(healthy.copy(locationPermissionGranted = false)))
        assertEquals(TamperState.WARNING, m.state(healthy.copy(notificationsEnabled = false)))
        assertEquals(TamperState.COMPROMISED, m.state(healthy.copy(accessibilityEnabled = false)))
    }

    @Test fun `clock findings map to clock_changed events`() {
        val ev = TamperMonitor().clockEvents(listOf(ClockFinding.WallClockJumped(java.time.Duration.ofHours(-3))))
        assertEquals(TamperKind.CLOCK_CHANGED, ev.single().kind)
        assertEquals("jump_seconds=-10800", ev.single().detail)
    }
}
