package com.kinguard.agent.service

import com.kinguard.agent.systemService
import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.BatteryManager
import android.os.Build
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleService
import androidx.lifecycle.lifecycleScope
import com.kinguard.agent.Config
import com.kinguard.agent.KinGuardApp
import com.kinguard.agent.enforce.AppInventory
import com.kinguard.agent.vpn.DnsVpnService
import com.kinguard.core.model.EventData
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * Always-on foreground service. Its notification is the persistent, user-visible disclosure
 * required by Google Play for monitoring apps. Runs: socket, uploader, enforcement tick,
 * heartbeat, usage reporting, protection (tamper) checks, app inventory.
 */
class AgentService : LifecycleService() {
    private val g get() = KinGuardApp.graph
    private var receiversRegistered = false

    private val screenReceiver = object : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) { g.enforcer.evaluate(refreshUsage = true) }
    }
    private val packageReceiver = object : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) {
            if (i.getBooleanExtra(Intent.EXTRA_REPLACING, false)) return
            val pkg = i.data?.schemeSpecificPart ?: return
            AppInventory.onInstalled(c, pkg)?.let { g.agent.emit(it) }
        }
    }

    override fun onCreate() {
        super.onCreate()
        startInForeground()
        running = true
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        super.onStartCommand(intent, flags, startId)
        if (!g.prefs.isPaired) { stopSelf(); return START_NOT_STICKY }
        g.socket.start()
        g.uploader.start()
        DnsVpnService.start(this)
        g.flavor.location.onPolicy(g.stateRepo.state.value.policy?.location)
        g.flavor.push.ensureRegistered()
        registerReceivers()
        if (!loopsStarted) startLoops()
        WatchdogWorker.schedule(this)
        return START_STICKY
    }

    private var loopsStarted = false

    private fun startLoops() {
        loopsStarted = true
        lifecycleScope.launch {
            while (isActive) { g.enforcer.evaluate(); delay(Config.ENFORCE_TICK.toMillis()) }
        }
        lifecycleScope.launch {
            while (isActive) {
                g.agent.emit(EventData.Heartbeat(batteryPct(), g.stateRepo.state.value.appliedPolicyVersion))
                delay(Config.HEARTBEAT.toMillis())
            }
        }
        lifecycleScope.launch {
            while (isActive) { g.enforcer.reportUsage(); delay(Config.USAGE_REPORT.toMillis()) }
        }
        lifecycleScope.launch {
            while (isActive) { g.enforcer.checkProtections(); g.agent.checkClock(); delay(60_000) }
        }
    }

    private fun registerReceivers() {
        if (receiversRegistered) return
        ContextCompat.registerReceiver(this, screenReceiver, IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_ON); addAction(Intent.ACTION_USER_PRESENT)
        }, ContextCompat.RECEIVER_NOT_EXPORTED)
        // PACKAGE_ADDED is not delivered to manifest receivers since Android 8: register at runtime.
        ContextCompat.registerReceiver(this, packageReceiver, IntentFilter(Intent.ACTION_PACKAGE_ADDED).apply {
            addDataScheme("package")
        }, ContextCompat.RECEIVER_EXPORTED)
        receiversRegistered = true
    }

    private fun startInForeground() {
        var types = if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE else 0
        // Add the location type only when allowed to (background location or app in foreground).
        val bgLocation = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_BACKGROUND_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (bgLocation && Build.VERSION.SDK_INT >= 29) types = types or ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
        ServiceCompat.startForeground(this, Notifications.ID_STATUS, Notifications.status(this), types)
    }

    private fun batteryPct(): Int = systemService<BatteryManager>()
        .getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY).coerceIn(0, 100)

    override fun onDestroy() {
        running = false
        if (receiversRegistered) {
            runCatching { unregisterReceiver(screenReceiver) }
            runCatching { unregisterReceiver(packageReceiver) }
        }
        super.onDestroy()
    }

    companion object {
        @Volatile var running = false
            private set
        fun intent(ctx: Context) = Intent(ctx, AgentService::class.java)
    }
}
