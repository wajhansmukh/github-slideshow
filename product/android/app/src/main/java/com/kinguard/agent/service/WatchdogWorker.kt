package com.kinguard.agent.service

import android.content.Context
import android.util.Log
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.kinguard.agent.KinGuardApp
import java.util.concurrent.TimeUnit

/**
 * Restarts the agent if the system killed it. Android 12+ may refuse a background FGS start
 * (ForegroundServiceStartNotAllowedException); Device Owner and an active accessibility
 * service make that rare. The backend's "offline > 30 min" alert covers the remainder.
 */
class WatchdogWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {
    override suspend fun doWork(): Result {
        val g = KinGuardApp.graph
        if (g.prefs.isPaired && g.prefs.onboardingComplete && !AgentService.running) {
            runCatching { g.agent.startAgentService() }.onFailure { Log.w("Watchdog", "restart refused", it) }
        }
        g.uploader.kick()
        return Result.success()
    }

    companion object {
        fun schedule(ctx: Context) {
            WorkManager.getInstance(ctx).enqueueUniquePeriodicWork(
                "watchdog", ExistingPeriodicWorkPolicy.KEEP,
                PeriodicWorkRequestBuilder<WatchdogWorker>(15, TimeUnit.MINUTES).build(),
            )
        }
    }
}
