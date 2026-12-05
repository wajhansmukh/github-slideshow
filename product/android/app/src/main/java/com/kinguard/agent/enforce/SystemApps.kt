package com.kinguard.agent.enforce

import com.kinguard.agent.systemService
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.telecom.TelecomManager
import android.view.inputmethod.InputMethodManager

/** Classifies system packages for enforcement. */
class SystemApps(private val ctx: Context) {
    private val pm: PackageManager = ctx.packageManager

    /** Never blocked, never counted: our agent and emergency calling (safety requirement). */
    fun alwaysAllowed(): Set<String> = buildSet {
        add(ctx.packageName)
        runCatching { ctx.systemService<TelecomManager>()?.defaultDialerPackage }.getOrNull()?.let(::add)
        addAll(listOf("com.android.phone", "com.android.server.telecom", "com.android.emergency", "com.android.sos"))
    }

    /** Not counted toward budget (still locked during pause/bedtime): launchers and keyboards. */
    fun uncounted(): Set<String> = launchers() + inputMethods() + SYSTEM_UI

    /** Window changes from these do not change "the app in front" (shade, keyboard, system dialogs). */
    fun ignoredForForeground(): Set<String> = inputMethods() + SYSTEM_UI + "android"

    fun launchers(): Set<String> = pm.queryIntentActivities(
        Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), PackageManager.MATCH_DEFAULT_ONLY,
    ).mapNotNull { it.activityInfo?.packageName }.toSet()

    private fun inputMethods(): Set<String> = runCatching {
        ctx.systemService<InputMethodManager>().enabledInputMethodList.map { it.packageName }.toSet()
    }.getOrDefault(emptySet())

    private companion object {
        val SYSTEM_UI = setOf("com.android.systemui")
    }
}
