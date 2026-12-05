package com.kinguard.agent.receivers

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.kinguard.agent.KinGuardApp
import com.kinguard.agent.admin.DeviceOwnerPolicies

/** Restarts the agent after boot / app update and runs boot-time tamper checks. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val g = KinGuardApp.graph
        DeviceOwnerPolicies.applyIfOwner(context) // re-assert restrictions (idempotent)
        if (!g.prefs.isPaired) return
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) g.agent.onBoot()
        if (g.prefs.onboardingComplete) g.agent.startAgentService()
    }
}
