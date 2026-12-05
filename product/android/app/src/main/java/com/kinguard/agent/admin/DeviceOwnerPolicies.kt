package com.kinguard.agent.admin

import com.kinguard.agent.systemService
import android.Manifest
import android.app.admin.DevicePolicyManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.UserManager
import android.util.Log
import com.kinguard.agent.BuildConfig
import com.kinguard.agent.R
import com.kinguard.core.command.DeviceState
import com.kinguard.core.model.AppAction
import com.kinguard.core.model.RequestKind
import java.time.Instant

/**
 * Hardening available only when KinGuard is Device Owner (fully managed via QR provisioning on
 * a freshly reset phone). This is the RECOMMENDED setup: it closes the loopholes the
 * Accessibility-only path cannot (factory reset, Safe Mode, second user, sideloaded VPNs /
 * browsers, clock changes, VPN switching, force-stop).
 *
 * The device shows "This device is managed by your family" on the lock screen and in Settings,
 * which is part of the visible-monitoring disclosure.
 */
object DeviceOwnerPolicies {
    private const val TAG = "DeviceOwner"

    /** User restrictions applied as Device Owner, each mapped to the bypass it closes. */
    val RESTRICTIONS: List<String> = buildList {
        add(UserManager.DISALLOW_FACTORY_RESET)            // wipe the phone to remove controls
        add(UserManager.DISALLOW_SAFE_BOOT)                // Safe Mode disables third-party apps
        add(UserManager.DISALLOW_ADD_USER)                 // second/guest user without controls
        @Suppress("DEPRECATION")
        add(UserManager.DISALLOW_ADD_MANAGED_PROFILE)      // work-profile "app cloner" sandboxes
        add(UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES)  // sideloaded VPNs, browsers, cloned apps
        if (Build.VERSION.SDK_INT >= 29) add(UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES_GLOBALLY)
        add(UserManager.DISALLOW_CONFIG_DATE_TIME)         // clock change to gain screen time
        add(UserManager.DISALLOW_CONFIG_VPN)               // switch VPN off / to another VPN
        if (Build.VERSION.SDK_INT >= 29) add(UserManager.DISALLOW_CONFIG_PRIVATE_DNS) // DoT bypass of DNS filter
        add(UserManager.DISALLOW_APPS_CONTROL)             // force-stop / clear data / disable KinGuard
        // adb uninstall / pm disable / dpm remove-active-admin. Debug builds keep adb so a parent
        // doing a personal install can update and remove the app (see README).
        if (!BuildConfig.DEBUG) add(UserManager.DISALLOW_DEBUGGING_FEATURES)
    }

    fun isOwner(ctx: Context): Boolean =
        ctx.systemService<DevicePolicyManager>().isDeviceOwnerApp(ctx.packageName)

    fun applyIfOwner(ctx: Context) {
        if (!isOwner(ctx)) return
        val dpm = ctx.systemService<DevicePolicyManager>()
        val admin = KinDeviceAdminReceiver.component(ctx)
        fun step(name: String, block: () -> Unit) = runCatching(block).onFailure { Log.w(TAG, "$name failed", it) }

        RESTRICTIONS.forEach { r -> step(r) { dpm.addUserRestriction(admin, r) } }
        step("uninstallBlocked") { dpm.setUninstallBlocked(admin, ctx.packageName, true) }
        step("autoTime") {
            if (Build.VERSION.SDK_INT >= 30) dpm.setAutoTimeEnabled(admin, true)
            else @Suppress("DEPRECATION") dpm.setAutoTimeRequired(admin, true)
        }
        // DNS-only VPN as always-on. lockdown=false: the VPN routes only DNS, so lockdown would
        // not add protection and could cut connectivity if the agent crashes. Needs device testing.
        step("alwaysOnVpn") { dpm.setAlwaysOnVpnPackage(admin, ctx.packageName, false) }
        step("privateDns") { if (Build.VERSION.SDK_INT >= 29) dpm.setGlobalPrivateDnsModeOpportunistic(admin) }
        step("lockScreenInfo") { dpm.setDeviceOwnerLockScreenInfo(admin, ctx.getString(R.string.device_owner_lock_screen_info)) }
        step("orgName") { dpm.setOrganizationName(admin, ctx.getString(R.string.app_name)) }
        step("notifications") {
            if (Build.VERSION.SDK_INT >= 33) {
                dpm.setPermissionGrantState(admin, ctx.packageName, Manifest.permission.POST_NOTIFICATIONS, DevicePolicyManager.PERMISSION_GRANT_STATE_GRANTED)
            }
        }
        // Factory-reset protection (gms only): needs the parent's Google account id from the
        // parent app; not in the contract yet. See README "Bypass hardening".
    }

    /**
     * Strong app blocking without Accessibility: suspended apps cannot be launched and show a
     * system "paused by your admin" dialog. Applied to rule=block and requiresApproval apps
     * that have no active unblock grant. Time-based limits still use the overlay.
     */
    private var lastSuspended: Set<String> = emptySet()

    @Synchronized
    fun syncSuspended(ctx: Context, state: DeviceState, now: Instant, alwaysAllowed: Set<String>) {
        if (!isOwner(ctx)) return
        val policy = state.policy
        val granted = state.activeGrants(now).filter { it.kind == RequestKind.UNBLOCK_APP }.mapNotNull { it.target }.toSet()
        val want = policy?.appRules.orEmpty()
            .filter { it.action == AppAction.BLOCK || it.requiresApproval == true }
            .map { it.appId }
            .filter { it != com.kinguard.core.policy.PolicyEngine.WILDCARD } // "*" is enforced by the overlay
            .filter { it !in granted && it !in alwaysAllowed && it != ctx.packageName }
            .toSet()
        if (want == lastSuspended) return
        val dpm = ctx.systemService<DevicePolicyManager>()
        val admin = KinDeviceAdminReceiver.component(ctx)
        runCatching {
            val toRelease = (lastSuspended - want).toTypedArray()
            if (toRelease.isNotEmpty()) dpm.setPackagesSuspended(admin, toRelease, false)
            val installed = want.filter { pkgInstalled(ctx, it) }.toTypedArray()
            if (installed.isNotEmpty()) dpm.setPackagesSuspended(admin, installed, true)
            lastSuspended = want
        }.onFailure { Log.w(TAG, "suspend sync failed", it) }
    }

    /**
     * Step 1 of the v1.3 `release`: undo every restriction while still Device Owner
     * (unsuspend apps, clear user restrictions, allow uninstall, stop always-on VPN, re-allow
     * manual time). Also drops plain device-admin so the app can be uninstalled normally.
     */
    fun undoRestrictions(ctx: Context) {
        val dpm = ctx.systemService<DevicePolicyManager>()
        val admin = KinDeviceAdminReceiver.component(ctx)
        if (isOwner(ctx)) {
            fun step(name: String, block: () -> Unit) = runCatching(block).onFailure { Log.w(TAG, "release $name failed", it) }
            step("unsuspend") { if (lastSuspended.isNotEmpty()) dpm.setPackagesSuspended(admin, lastSuspended.toTypedArray(), false) }
            RESTRICTIONS.forEach { r -> step(r) { dpm.clearUserRestriction(admin, r) } }
            step("uninstallBlocked") { dpm.setUninstallBlocked(admin, ctx.packageName, false) }
            step("alwaysOnVpn") { dpm.setAlwaysOnVpnPackage(admin, null, false) }
            step("autoTime") {
                if (Build.VERSION.SDK_INT >= 30) dpm.setAutoTimeEnabled(admin, false)
                else @Suppress("DEPRECATION") dpm.setAutoTimeRequired(admin, false)
            }
            step("lockScreenInfo") { dpm.setDeviceOwnerLockScreenInfo(admin, null) }
        }
        lastSuspended = emptySet()
    }

    /** Step 2 (last): give up Device Owner / device admin. After this the app is an ordinary app. */
    fun clearOwner(ctx: Context) {
        val dpm = ctx.systemService<DevicePolicyManager>()
        val admin = KinDeviceAdminReceiver.component(ctx)
        runCatching {
            @Suppress("DEPRECATION")
            if (isOwner(ctx)) dpm.clearDeviceOwnerApp(ctx.packageName)
            else if (dpm.isAdminActive(admin)) dpm.removeActiveAdmin(admin)
        }.onFailure { Log.w(TAG, "clearOwner failed", it) }
    }

    /** Full release (used on 401 / revoked token and by the `release` command). */
    fun release(ctx: Context) {
        undoRestrictions(ctx)
        clearOwner(ctx)
    }

    private fun pkgInstalled(ctx: Context, pkg: String) =
        runCatching { ctx.packageManager.getPackageInfo(pkg, 0); true }.getOrDefault(false)

    @Suppress("unused")
    private fun hasPerm(ctx: Context, p: String) = ctx.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED
}
