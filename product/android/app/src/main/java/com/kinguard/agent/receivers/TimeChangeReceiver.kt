package com.kinguard.agent.receivers

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.kinguard.agent.KinGuardApp

/**
 * Clock or time-zone changed. Enforcement already uses server-anchored trusted time and
 * Child.timeZone, so this cannot buy screen time; it is reported as a `clock_changed` tamper
 * event when the jump exceeds tolerance.
 */
class TimeChangeReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val g = KinGuardApp.graph
        if (g.prefs.isPaired) g.agent.checkClock()
    }
}
