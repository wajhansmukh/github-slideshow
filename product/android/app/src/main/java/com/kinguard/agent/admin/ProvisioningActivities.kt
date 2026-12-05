package com.kinguard.agent.admin

import android.app.Activity
import android.app.admin.DevicePolicyManager
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.PersistableBundle
import androidx.core.content.edit

/** Admin-extras key carrying the 8-char pairing code inside the provisioning QR. */
const val EXTRA_PAIRING_CODE = "kinguard.pairing_code"

private fun Activity.savePairingCode(intent: Intent) {
    val extras: PersistableBundle? = if (Build.VERSION.SDK_INT >= 33) {
        intent.getParcelableExtra(DevicePolicyManager.EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE, PersistableBundle::class.java)
    } else {
        @Suppress("DEPRECATION") intent.getParcelableExtra(DevicePolicyManager.EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE)
    }
    extras?.getString(EXTRA_PAIRING_CODE)?.let { code ->
        getSharedPreferences("agent", android.content.Context.MODE_PRIVATE).edit { putString("pendingPairingCode", code) }
    }
}

/** Android 10+ QR provisioning asks which mode we want: always fully managed (Device Owner). */
class GetProvisioningModeActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        savePairingCode(intent)
        setResult(RESULT_OK, Intent().putExtra(DevicePolicyManager.EXTRA_PROVISIONING_MODE, DevicePolicyManager.PROVISIONING_MODE_FULLY_MANAGED_DEVICE))
        finish()
    }
}

/** Called at the end of setup: apply hardening before the user reaches the home screen. */
class AdminPolicyComplianceActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        savePairingCode(intent)
        DeviceOwnerPolicies.applyIfOwner(this)
        setResult(RESULT_OK)
        finish()
    }
}
