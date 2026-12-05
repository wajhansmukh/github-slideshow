package com.kinguard.core

import com.kinguard.core.model.Event
import com.kinguard.core.model.EventData
import com.kinguard.core.model.EventTypes
import com.kinguard.core.model.RequestKind
import com.kinguard.core.model.TamperKind
import com.kinguard.core.queue.EventQueue
import com.kinguard.core.queue.ExponentialBackoff
import com.kinguard.core.queue.InMemoryEventStore
import com.kinguard.core.util.TimeSource
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonPrimitive
import java.time.Duration
import java.time.Instant
import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class EventQueueTest {
    private class FakeTime(var now: Instant = Instant.parse("2026-12-04T17:00:00Z")) : TimeSource {
        override fun now() = now
    }

    private var n = 0
    private fun ev(data: EventData) = Event.of("e${n++}", "dev", "2026-12-04T17:00:00Z", data)
    private fun usage(app: String, min: Int, date: String = "2026-12-04") = ev(EventData.AppUsage(app, min, date))
    private fun hb() = ev(EventData.Heartbeat(80, 1))
    private fun tamper() = ev(EventData.Tamper(TamperKind.SAFE_MODE))

    @Test fun `persists and reloads, dedupes by id`() {
        val store = InMemoryEventStore()
        val q = EventQueue(store, FakeTime())
        val e = tamper()
        q.enqueue(e); q.enqueue(e)
        assertEquals(1, store.saved.size)
        val reloaded = EventQueue(store, FakeTime())
        assertEquals(listOf(e.id), reloaded.snapshot().map { it.id })
    }

    @Test fun `coalesces app usage per app and date, keeps latest heartbeat`() {
        val q = EventQueue(InMemoryEventStore(), FakeTime())
        q.enqueue(usage("a", 5)); q.enqueue(usage("b", 1)); q.enqueue(usage("a", 9)); q.enqueue(usage("a", 2, "2026-12-03"))
        q.enqueue(hb()); q.enqueue(hb())
        val s = q.snapshot()
        assertEquals(1, s.count { it.type == EventTypes.HEARTBEAT })
        val aToday = s.filter { it.type == EventTypes.APP_USAGE && it.data["appId"]!!.jsonPrimitive.content == "a" && it.data["date"]!!.jsonPrimitive.content == "2026-12-04" }
        assertEquals(9, aToday.single().data["minutes"]!!.jsonPrimitive.int)
        assertEquals(4, s.size)
    }

    @Test fun `does not coalesce into in-flight events`() {
        val q = EventQueue(InMemoryEventStore(), FakeTime())
        q.enqueue(usage("a", 5))
        val batch = q.nextBatch()
        q.enqueue(usage("a", 7))
        assertEquals(2, q.size)
        q.ack(batch)
        assertEquals(7, q.snapshot().single().data["minutes"]!!.jsonPrimitive.int)
    }

    @Test fun `batch is priority ordered then FIFO and excludes in-flight`() {
        val q = EventQueue(InMemoryEventStore(), FakeTime())
        val u = usage("a", 1); val h = hb(); val t = tamper(); val r = ev(EventData.Request(RequestKind.MORE_TIME, minutes = 10))
        listOf(u, h, t, r).forEach(q::enqueue)
        assertEquals(listOf(t.id, r.id), q.nextBatch(2).map { it.id })
        assertEquals(listOf(u.id, h.id), q.nextBatch(10).map { it.id })
        assertTrue(q.nextBatch().isEmpty())
    }

    @Test fun `nack backs off, ack resets`() {
        val time = FakeTime()
        val q = EventQueue(InMemoryEventStore(), time, backoff = ExponentialBackoff(Duration.ofSeconds(10), Duration.ofMinutes(5), random = Random(1)))
        q.enqueue(tamper())
        assertTrue(q.isReady())
        val b = q.nextBatch()
        assertFalse(q.isReady(), "everything in flight")
        q.nack(b)
        assertFalse(q.isReady(), "backing off")
        val wait = Duration.between(time.now, q.readyAt())
        assertTrue(wait >= Duration.ofSeconds(5) && wait <= Duration.ofSeconds(10), "first delay in [5s,10s], was $wait")
        time.now = q.readyAt()
        assertTrue(q.isReady())
        q.ack(q.nextBatch())
        assertEquals(0, q.size)
        assertEquals(Instant.EPOCH, q.readyAt())
    }

    @Test fun `clear empties queue and storage`() {
        val store = InMemoryEventStore()
        val q = EventQueue(store, FakeTime())
        q.enqueue(tamper()); q.enqueue(usage("a", 1)); q.nextBatch()
        q.clear()
        assertEquals(0, q.size)
        assertTrue(store.saved.isEmpty())
        assertTrue(q.nextBatch().isEmpty())
    }

    @Test fun `reject drops permanently`() {
        val q = EventQueue(InMemoryEventStore(), FakeTime())
        q.enqueue(usage("a", 1))
        q.reject(q.nextBatch())
        assertEquals(0, q.size)
    }

    @Test fun `overflow drops low value events first and never tamper while others exist`() {
        val q = EventQueue(InMemoryEventStore(), FakeTime(), capacity = 3)
        val t1 = tamper(); val t2 = tamper()
        q.enqueue(t1); q.enqueue(ev(EventData.Location(1.0, 2.0, 5.0))); q.enqueue(t2)
        q.enqueue(ev(EventData.WebVisit("x.com", null, false))) // location (rank 8) dropped
        assertEquals(listOf(EventTypes.TAMPER, EventTypes.TAMPER, EventTypes.WEB_VISIT), q.snapshot().map { it.type })
        val t3 = tamper()
        q.enqueue(t3) // web_visit dropped
        assertEquals(listOf(t1.id, t2.id, t3.id), q.snapshot().map { it.id })
        val t4 = tamper()
        q.enqueue(t4) // only tamper left: the oldest is dropped as a last resort
        assertEquals(listOf(t2.id, t3.id, t4.id), q.snapshot().map { it.id })
    }

    @Test fun `backoff grows exponentially with cap and jitter bounds`() {
        val b = ExponentialBackoff(Duration.ofSeconds(1), Duration.ofSeconds(30), random = Random(42))
        val delays = (0 until 8).map { b.nextDelay().toMillis() }
        val caps = listOf(1000L, 2000, 4000, 8000, 16000, 30000, 30000, 30000)
        delays.zip(caps).forEach { (d, cap) -> assertTrue(d in cap / 2..cap, "delay $d not in [${cap / 2}, $cap]") }
        b.reset()
        assertTrue(b.nextDelay().toMillis() <= 1000)
    }
}
