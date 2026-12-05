package com.kinguard.agent

import android.content.Context
import android.os.SystemClock
import android.provider.Settings
import com.kinguard.agent.data.StateRepository
import com.kinguard.core.tamper.ClockFinding
import com.kinguard.core.tamper.ClockSample
import com.kinguard.core.tamper.TrustedClock
import java.time.Instant

/** Android binding of core [TrustedClock]: real clock samples + persisted anchor. */
class TrustedTime(private val context: Context, private val repo: StateRepository) {
    private val clock = TrustedClock(repo.loadAnchor())

    fun sample(): ClockSample = ClockSample(
        wallMillis = System.currentTimeMillis(),
        elapsedMillis = SystemClock.elapsedRealtime(),
        bootCount = bootCount(),
    )

    fun bootCount(): Int = Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, 0)

    @Synchronized fun now(): Instant = clock.trustedNow(sample())

    /** Offset to translate trusted instants into wall-clock millis (UsageStats uses wall clock). */
    @Synchronized fun wallMinusTrustedMillis(): Long {
        val s = sample()
        return s.wallMillis - clock.trustedNow(s).toEpochMilli()
    }

    @Synchronized fun check(): List<ClockFinding> = clock.check(sample()).also { persist() }

    @Synchronized fun onServerTime(serverMillis: Long): List<ClockFinding> = clock.onServerTime(serverMillis, sample()).also { persist() }

    private fun persist() {
        clock.currentAnchor?.let(repo::saveAnchor)
    }
}
