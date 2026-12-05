package com.kinguard.core.queue

import com.kinguard.core.model.Event
import com.kinguard.core.model.EventTypes
import com.kinguard.core.util.TimeSource
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import java.time.Instant

/** Durable storage for the queue (file/Room on Android, in-memory in tests). */
interface EventStore {
    fun load(): List<Event>
    fun save(events: List<Event>)
}

class InMemoryEventStore(initial: List<Event> = emptyList()) : EventStore {
    var saved: List<Event> = initial
        private set
    override fun load(): List<Event> = saved
    override fun save(events: List<Event>) {
        saved = events.toList()
    }
}

/**
 * Offline-first outbound event queue.
 *
 *  - Persisted after every mutation, so events survive process death and reboots.
 *  - Idempotent: duplicate event ids are ignored (server also dedupes by id).
 *  - Coalescing: a newer `app_usage` for the same (appId, date) replaces the queued one
 *    (minutes are cumulative), and only the latest `heartbeat` is kept.
 *  - Bounded: on overflow, low-value events are dropped first (heartbeat, location, web_visit,
 *    app_usage, ...); tamper / request / policy_applied are dropped only as a last resort.
 *  - Batches put high-priority events first, then FIFO.
 *  - Retry: failed uploads back off exponentially; [readyAt] tells the scheduler when to try.
 */
class EventQueue(
    private val store: EventStore,
    private val time: TimeSource,
    private val capacity: Int = 5_000,
    private val backoff: ExponentialBackoff = ExponentialBackoff(),
) {
    private val events: MutableList<Event> = store.load().distinctBy { it.id }.toMutableList()
    private val inFlight = mutableSetOf<String>()
    private var nextAttemptAt: Instant = Instant.EPOCH

    val size: Int get() = synchronized(this) { events.size }
    fun snapshot(): List<Event> = synchronized(this) { events.toList() }

    @Synchronized
    fun enqueue(event: Event) {
        if (events.any { it.id == event.id }) return
        when (event.type) {
            EventTypes.APP_USAGE -> {
                val key = usageKey(event)
                val idx = events.indexOfFirst { it.type == EventTypes.APP_USAGE && it.id !in inFlight && usageKey(it) == key }
                if (idx >= 0) events.removeAt(idx)
            }
            EventTypes.HEARTBEAT -> events.removeAll { it.type == EventTypes.HEARTBEAT && it.id !in inFlight }
        }
        events += event
        while (events.size > capacity) dropOne()
        persist()
    }

    /** True if an upload may be attempted now. */
    @Synchronized
    fun isReady(): Boolean = time.now() >= nextAttemptAt && events.any { it.id !in inFlight }

    @Synchronized
    fun readyAt(): Instant = nextAttemptAt

    /** Takes up to [max] events not already in flight and marks them in flight. */
    @Synchronized
    fun nextBatch(max: Int = 100): List<Event> {
        val batch = events.asSequence()
            .filter { it.id !in inFlight }
            .sortedBy { priority(it.type) } // stable: FIFO within a priority
            .take(max)
            .toList()
        batch.forEach { inFlight += it.id }
        return batch
    }

    /** Device released / unpaired: drop everything (nothing may be sent for an unmanaged device). */
    @Synchronized
    fun clear() {
        events.clear()
        inFlight.clear()
        backoff.reset()
        nextAttemptAt = Instant.EPOCH
        persist()
    }

    /** Server accepted the batch (HTTP 2xx from POST /v1/devices/events or WS write ok). */
    @Synchronized
    fun ack(batch: List<Event>) {
        val ids = batch.map { it.id }.toSet()
        events.removeAll { it.id in ids }
        inFlight.removeAll(ids)
        backoff.reset()
        nextAttemptAt = Instant.EPOCH
        persist()
    }

    /** Upload failed (network / 5xx). Events stay queued; next attempt is delayed. */
    @Synchronized
    fun nack(batch: List<Event>) {
        inFlight.removeAll(batch.map { it.id }.toSet())
        nextAttemptAt = time.now().plus(backoff.nextDelay())
    }

    /** Server rejected specific events permanently (HTTP 4xx other than 401/408/429): drop them. */
    @Synchronized
    fun reject(batch: List<Event>) {
        val ids = batch.map { it.id }.toSet()
        events.removeAll { it.id in ids }
        inFlight.removeAll(ids)
        persist()
    }

    private fun dropOne() {
        val candidate = events.withIndex()
            .filter { it.value.id !in inFlight }
            .maxWithOrNull(compareBy<IndexedValue<Event>> { dropRank(it.value.type) }.thenByDescending { it.index })
            ?: events.withIndex().first()
        events.removeAt(candidate.index)
    }

    private fun persist() = store.save(events)

    private fun usageKey(e: Event): String? {
        val app = e.data["appId"]?.jsonPrimitive?.contentOrNull ?: return null
        val date = e.data["date"]?.jsonPrimitive?.contentOrNull ?: return null
        return "$app|$date"
    }

    companion object {
        /** Lower = sent first. */
        fun priority(type: String): Int = when (type) {
            EventTypes.TAMPER -> 0
            EventTypes.REQUEST -> 1
            EventTypes.POLICY_APPLIED -> 2
            EventTypes.GEOFENCE -> 3
            EventTypes.APP_INSTALLED -> 4
            EventTypes.LOCATION -> 5
            EventTypes.WEB_VISIT -> 6
            EventTypes.APP_USAGE -> 7
            else -> 8 // heartbeat and unknown
        }

        /** Higher = dropped first on overflow. */
        fun dropRank(type: String): Int = when (type) {
            EventTypes.HEARTBEAT -> 9
            EventTypes.LOCATION -> 8
            EventTypes.WEB_VISIT -> 7
            EventTypes.APP_USAGE -> 6
            EventTypes.APP_INSTALLED -> 5
            EventTypes.GEOFENCE -> 4
            EventTypes.POLICY_APPLIED -> 2
            EventTypes.REQUEST -> 1
            EventTypes.TAMPER -> 0
            else -> 9
        }
    }
}
