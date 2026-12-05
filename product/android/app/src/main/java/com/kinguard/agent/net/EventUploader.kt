package com.kinguard.agent.net

import android.util.Log
import com.kinguard.agent.AppGraph
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import java.time.Duration

/**
 * Drains the offline queue via `POST /v1/devices/events` (batched, with an `accepted` count,
 * which gives at-least-once delivery that a fire-and-forget WS send cannot).
 * Kicked on every enqueue (debounced) and polled every 60 s as a safety net.
 */
class EventUploader(private val g: AppGraph) {
    private val kicks = Channel<Unit>(Channel.CONFLATED)
    private var job: Job? = null

    fun kick() { kicks.trySend(Unit) }

    @Synchronized
    fun start() {
        if (job?.isActive == true) return
        job = g.scope.launch {
            while (isActive) {
                withTimeoutOrNull(60_000) { kicks.receive() }
                delay(300) // coalesce bursts (e.g. policy_applied + tamper)
                drain()
            }
        }
    }

    @Synchronized
    fun stop() { job?.cancel(); job = null }

    private suspend fun drain() {
        while (true) {
            val now = g.clock.now()
            if (!g.queue.isReady()) {
                val wait = Duration.between(now, g.queue.readyAt())
                if (!wait.isNegative && g.queue.size > 0) delay(wait.toMillis().coerceAtMost(60_000))
                if (!g.queue.isReady()) return
            }
            val batch = g.queue.nextBatch(100)
            if (batch.isEmpty()) return
            when (val r = g.api.postEvents(batch)) {
                is ApiResult.Ok -> g.queue.ack(batch)
                is ApiResult.Retryable -> { g.queue.nack(batch); Log.i(TAG, "upload retry: ${r.cause}"); return }
                is ApiResult.Rejected -> { g.queue.reject(batch); Log.w(TAG, "upload rejected ${r.code}: ${r.body}") }
                ApiResult.Unauthorized -> { g.queue.nack(batch); g.agent.onUnauthorized(); return }
            }
        }
    }

    private companion object { const val TAG = "EventUploader" }
}
