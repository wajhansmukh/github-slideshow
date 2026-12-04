package com.kinguard.core

import com.kinguard.core.location.GeofenceEvaluator
import com.kinguard.core.model.Geofence
import com.kinguard.core.model.GeofenceTransition
import com.kinguard.core.model.TamperKind
import com.kinguard.core.tamper.BootGapDetector
import com.kinguard.core.usage.UsageAggregator
import com.kinguard.core.usage.UsageSample
import com.kinguard.core.usage.UsageSample.Kind.BACKGROUND
import com.kinguard.core.usage.UsageSample.Kind.FOREGROUND
import com.kinguard.core.usage.UsageSample.Kind.SCREEN_OFF
import com.kinguard.core.web.VisitReporter
import com.kinguard.core.web.WebBlockReason
import com.kinguard.core.web.WebDecision
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class SupportLogicTest {
    private val m = 60_000L

    @Test fun `usage aggregation handles carry-in, switches, screen off and open end`() {
        val s = listOf(
            UsageSample(5 * m, "a", BACKGROUND), // a was foreground since window start (0)
            UsageSample(6 * m, "b", FOREGROUND),
            UsageSample(16 * m, "c", FOREGROUND), // switch without b pausing
            UsageSample(20 * m, null, SCREEN_OFF),
            UsageSample(30 * m, "c", FOREGROUND),
            UsageSample(31 * m, "c", FOREGROUND), // second activity, same app
            UsageSample(40 * m, "c", BACKGROUND),
            UsageSample(50 * m, "b", FOREGROUND), // still open at window end (60)
            UsageSample(70 * m, "b", BACKGROUND), // after window
        )
        val u = UsageAggregator.usageToday(s, 0, 60 * m).perAppMinutes
        assertEquals(mapOf("a" to 5, "b" to 20, "c" to 14), u)
    }

    @Test fun `usage ignores background events for other apps`() {
        val s = listOf(UsageSample(0, "a", FOREGROUND), UsageSample(5 * m, "x", BACKGROUND), UsageSample(10 * m, "a", BACKGROUND))
        assertEquals(mapOf("a" to 10), UsageAggregator.usageToday(s, 0, 60 * m).perAppMinutes)
    }

    private val home = Geofence("home", "Home", 40.7128, -74.0060, 100.0, listOf(GeofenceTransition.ENTER, GeofenceTransition.EXIT))

    @Test fun `haversine distance is sane`() {
        val d = GeofenceEvaluator.distanceMeters(40.7128, -74.0060, 40.7128 + 0.001, -74.0060)
        assertTrue(d in 110.0..112.5, "~111m per 0.001 deg lat, was $d")
    }

    @Test fun `geofence enter, jitter hysteresis, exit, accuracy gate`() {
        val g = GeofenceEvaluator(hysteresisMeters = 25.0, maxAccuracyMeters = 200.0)
        val (e1, in1) = g.evaluate(listOf(home), emptySet(), 40.7128, -74.0060, 10.0)
        assertEquals(GeofenceTransition.ENTER, e1.single().transition)
        // 110 m away: outside radius but within hysteresis -> still inside, no event
        val (e2, in2) = g.evaluate(listOf(home), in1, 40.7138, -74.0060, 10.0)
        assertTrue(e2.isEmpty()); assertEquals(setOf("home"), in2)
        // 300 m away -> exit
        val (e3, in3) = g.evaluate(listOf(home), in2, 40.7155, -74.0060, 10.0)
        assertEquals(GeofenceTransition.EXIT, e3.single().transition); assertTrue(in3.isEmpty())
        // inaccurate fix at center -> ignored
        val (e4, in4) = g.evaluate(listOf(home), in3, 40.7128, -74.0060, 500.0)
        assertTrue(e4.isEmpty()); assertTrue(in4.isEmpty())
    }

    @Test fun `geofence notifyOn filters events but state still tracks`() {
        val onlyExit = home.copy(notifyOn = listOf(GeofenceTransition.EXIT))
        val (e, inside) = GeofenceEvaluator().evaluate(listOf(onlyExit), emptySet(), 40.7128, -74.0060, 5.0)
        assertTrue(e.isEmpty()); assertEquals(setOf("home"), inside)
    }

    @Test fun `visit reporter dedupes and reduces allowed hosts to site`() {
        val r = VisitReporter()
        val t = Instant.parse("2026-12-04T17:00:00Z")
        val a = assertNotNull(r.onLookup("i.ytimg.com", WebDecision.Allow("streaming"), t))
        assertEquals("ytimg.com", a.domain); assertEquals(false, a.blocked)
        assertNull(r.onLookup("s.ytimg.com", WebDecision.Allow(), t.plusSeconds(60)))
        assertNotNull(r.onLookup("x.ytimg.com", WebDecision.Allow(), t.plusSeconds(31 * 60)))
        val b = assertNotNull(r.onLookup("www.bad.example", WebDecision.Block(WebBlockReason.CATEGORY, "adult"), t))
        assertEquals("www.bad.example", b.domain); assertEquals("adult", b.category)
        assertNull(r.onLookup("www.bad.example", WebDecision.Block(WebBlockReason.CATEGORY, "adult"), t.plusSeconds(30)))
        assertEquals("bbc.co.uk", VisitReporter.siteOf("www.news.bbc.co.uk"))
    }

    @Test fun `boot gap detection`() {
        assertNull(BootGapDetector.check(null, 5))
        assertNull(BootGapDetector.check(5, 6))
        assertNull(BootGapDetector.check(5, 5))
        assertEquals(TamperKind.SAFE_MODE, BootGapDetector.check(5, 7)!!.kind)
    }
}
