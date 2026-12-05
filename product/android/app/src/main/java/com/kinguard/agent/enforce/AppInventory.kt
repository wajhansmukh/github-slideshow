package com.kinguard.agent.enforce

import android.content.Context
import com.kinguard.core.model.EventData

object AppInventory {
    /** `app_installed` for newly installed launchable apps (what a child can actually open). */
    fun onInstalled(ctx: Context, pkg: String): EventData.AppInstalled? {
        val pm = ctx.packageManager
        pm.getLaunchIntentForPackage(pkg) ?: return null
        val label = runCatching { pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString() }.getOrDefault(pkg)
        return EventData.AppInstalled(pkg, label)
    }
}
