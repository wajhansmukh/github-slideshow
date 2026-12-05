package com.kinguard.agent.ui

import com.kinguard.agent.systemService
import android.Manifest
import android.app.admin.DevicePolicyManager
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.net.VpnService
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.widget.LinearLayout
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.StringRes
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import com.google.android.material.button.MaterialButton
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.kinguard.agent.KinGuardApp
import com.kinguard.agent.R
import com.kinguard.agent.admin.DeviceOwnerPolicies
import com.kinguard.agent.admin.KinDeviceAdminReceiver
import com.kinguard.agent.enforce.ProtectionChecker
import com.kinguard.agent.vpn.DnsVpnService

/**
 * Step-by-step permission setup. Every sensitive permission is preceded by its own prominent
 * disclosure dialog (Accessibility, VPN, background location). Steps already satisfied (for
 * example by Device Owner) show a check mark.
 */
class PermissionsActivity : AppCompatActivity() {
    private val g get() = KinGuardApp.graph

    private data class Step(@StringRes val label: Int, val done: () -> Boolean, val action: () -> Unit, val optional: Boolean = false)

    private val notifPerm = registerForActivityResult(ActivityResultContracts.RequestPermission()) { render() }
    private val locPerm = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { render() }
    private val bgLocPerm = registerForActivityResult(ActivityResultContracts.RequestPermission()) { render() }
    private val vpnConsent = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) {
        DnsVpnService.start(this); render()
    }
    private val adminConsent = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { render() }

    private fun granted(p: String) = ContextCompat.checkSelfPermission(this, p) == PackageManager.PERMISSION_GRANTED

    private val steps: List<Step> by lazy {
        listOf(
            Step(R.string.perm_notifications, { Build.VERSION.SDK_INT < 33 || granted(Manifest.permission.POST_NOTIFICATIONS) }, {
                if (Build.VERSION.SDK_INT >= 33) notifPerm.launch(Manifest.permission.POST_NOTIFICATIONS)
            }),
            Step(R.string.perm_usage, { ProtectionChecker.usageAccessGranted(this) }, {
                open(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
            }),
            Step(R.string.perm_accessibility, { ProtectionChecker.accessibilityEnabled(this) }, {
                disclose(R.string.disclosure_accessibility_title, R.string.disclosure_accessibility_body) {
                    open(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
                }
            }),
            Step(R.string.perm_vpn, { VpnService.prepare(this) == null }, {
                disclose(R.string.disclosure_vpn_title, R.string.disclosure_vpn_body) {
                    val i = VpnService.prepare(this)
                    if (i != null) vpnConsent.launch(i) else DnsVpnService.start(this)
                }
            }),
            Step(R.string.perm_admin, { ProtectionChecker.deviceAdminActive(this) || DeviceOwnerPolicies.isOwner(this) }, {
                adminConsent.launch(
                    Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN)
                        .putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, KinDeviceAdminReceiver.component(this))
                        .putExtra(DevicePolicyManager.EXTRA_ADD_EXPLANATION, getString(R.string.device_admin_description)),
                )
            }),
            Step(R.string.perm_location, { ProtectionChecker.locationGranted(this) }, {
                disclose(R.string.disclosure_location_title, R.string.disclosure_location_body) {
                    locPerm.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION))
                }
            }, optional = true),
            Step(R.string.perm_location_bg, { granted(Manifest.permission.ACCESS_BACKGROUND_LOCATION) }, {
                // Must be requested separately, after foreground location (Android 11+ opens Settings).
                if (ProtectionChecker.locationGranted(this)) bgLocPerm.launch(Manifest.permission.ACCESS_BACKGROUND_LOCATION)
            }, optional = true),
            Step(R.string.perm_battery, { systemService<PowerManager>().isIgnoringBatteryOptimizations(packageName) }, {
                open(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
            }, optional = true),
        )
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_permissions)
        DeviceOwnerPolicies.applyIfOwner(this)
        requireViewById<MaterialButton>(R.id.done).setOnClickListener {
            g.prefs.onboardingComplete = true
            g.agent.startAgentService()
            startActivity(Intent(this, MainActivity::class.java))
            finish()
        }
    }

    override fun onResume() {
        super.onResume()
        render()
    }

    private fun render() {
        val container = requireViewById<LinearLayout>(R.id.steps)
        container.removeAllViews()
        for (s in steps) {
            val done = s.done()
            container.addView(MaterialButton(this, null, com.google.android.material.R.attr.materialButtonOutlinedStyle).apply {
                text = if (done) getString(R.string.perm_ok_prefix, getString(s.label)) else getString(s.label)
                isEnabled = !done
                textAlignment = android.view.View.TEXT_ALIGNMENT_VIEW_START
                setOnClickListener { s.action() }
            })
        }
        // Required steps must be done before finishing; optional ones may be skipped.
        requireViewById<MaterialButton>(R.id.done).isEnabled = steps.filterNot { it.optional }.all { it.done() }
    }

    private fun disclose(@StringRes title: Int, @StringRes body: Int, then: () -> Unit) {
        MaterialAlertDialogBuilder(this)
            .setTitle(title)
            .setMessage(body)
            .setPositiveButton(R.string.disclosure_continue) { _, _ -> then() }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun open(i: Intent) {
        runCatching { startActivity(i) }.onFailure {
            startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
        }
    }
}
