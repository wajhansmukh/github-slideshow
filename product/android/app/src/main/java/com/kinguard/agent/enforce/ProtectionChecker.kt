package com.kinguard.agent.enforce

import android.Manifest
import android.accessibilityservice.AccessibilityServiceInfo
import android.app.AppOpsManager
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import android.os.Process
import android.view.accessibility.AccessibilityManager
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.kinguard.agent.admin.KinDeviceAdminReceiver
import com.kinguard.agent.vpn.DnsVpnService
import com.kinguard.core.tamper.ProtectionSnapshot

object ProtectionChecker {
    fun accessibilityEnabled(ctx: Context): Boolean {
        val am = ctx.getSystemService(AccessibilityManager::class.java)
        return am.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK)
            .any { it.resolveInfo.serviceInfo.packageName == ctx.packageName }
    }

    fun usageAccessGranted(ctx: Context): Boolean {
        val ops = ctx.getSystemService(AppOpsManager::class.java)
        val mode = if (Build.VERSION.SDK_INT >= 29) {
            ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.packageName)
        } else {
            @Suppress("DEPRECATION")
            ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.packageName)
        }
        return mode == AppOpsManager.MODE_ALLOWED
    }

    fun deviceAdminActive(ctx: Context): Boolean =
        ctx.getSystemService(DevicePolicyManager::class.java).isAdminActive(ComponentName(ctx, KinDeviceAdminReceiver::class.java))

    fun locationGranted(ctx: Context): Boolean =
        ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

    /** A VPN network exists that is not ours. */
    fun foreignVpnActive(ctx: Context): Boolean {
        if (DnsVpnService.running) return false
        val cm = ctx.getSystemService(ConnectivityManager::class.java)
        @Suppress("DEPRECATION")
        return cm.allNetworks.any { cm.getNetworkCapabilities(it)?.hasTransport(NetworkCapabilities.TRANSPORT_VPN) == true }
    }

    fun snapshot(ctx: Context) = ProtectionSnapshot(
        accessibilityEnabled = accessibilityEnabled(ctx),
        usageAccessGranted = usageAccessGranted(ctx),
        notificationsEnabled = NotificationManagerCompat.from(ctx).areNotificationsEnabled(),
        deviceAdminActive = deviceAdminActive(ctx),
        ourVpnActive = DnsVpnService.running,
        foreignVpnActive = foreignVpnActive(ctx),
        locationPermissionGranted = locationGranted(ctx),
        safeMode = ctx.packageManager.isSafeMode,
        overlayPermissionGranted = true, // accessibility overlay needs no SYSTEM_ALERT_WINDOW
    )
}
