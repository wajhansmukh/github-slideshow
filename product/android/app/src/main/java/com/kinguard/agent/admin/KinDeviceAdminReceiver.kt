package com.kinguard.agent.admin

import android.app.admin.DeviceAdminReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import com.kinguard.agent.KinGuardApp
import com.kinguard.agent.R
import com.kinguard.agent.ui.MainActivity
import com.kinguard.core.model.EventData
import com.kinguard.core.model.TamperKind

/**
 * Device admin: uninstall requires deactivating admin first, which the parent is told about.
 * As Device Owner (QR provisioning) it also applies [DeviceOwnerPolicies].
 */
class KinDeviceAdminReceiver : DeviceAdminReceiver() {

    override fun onEnabled(context: Context, intent: Intent) {
        DeviceOwnerPolicies.applyIfOwner(context)
    }

    override fun onDisableRequested(context: Context, intent: Intent): CharSequence {
        KinGuardApp.graph.agent.emit(EventData.Tamper(TamperKind.UNINSTALL_ATTEMPT, "device_admin_deactivation_requested"))
        return context.getString(R.string.device_admin_disable_warning)
    }

    override fun onDisabled(context: Context, intent: Intent) {
        KinGuardApp.graph.agent.emit(EventData.Tamper(TamperKind.ADMIN_REMOVED))
    }

    /** Fully-managed provisioning finished (QR code at setup wizard). */
    override fun onProfileProvisioningComplete(context: Context, intent: Intent) {
        DeviceOwnerPolicies.applyIfOwner(context)
        context.startActivity(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    companion object {
        fun component(ctx: Context) = ComponentName(ctx, KinDeviceAdminReceiver::class.java)
    }
}
