package com.kinguard.agent.data

import android.content.Context
import androidx.core.content.edit

/** Small non-secret settings. Secrets live in [TokenVault]. */
class AgentPrefs(context: Context) {
    private val sp = context.getSharedPreferences("agent", Context.MODE_PRIVATE)

    var disclosureAccepted: Boolean
        get() = sp.getBoolean("disclosure", false)
        set(v) = sp.edit { putBoolean("disclosure", v) }

    var onboardingComplete: Boolean
        get() = sp.getBoolean("onboarded", false)
        set(v) = sp.edit { putBoolean("onboarded", v) }

    var deviceId: String?
        get() = sp.getString("deviceId", null)
        set(v) = sp.edit { putString("deviceId", v) }

    var childId: String?
        get() = sp.getString("childId", null)
        set(v) = sp.edit { putString("childId", v) }

    var childDisplayName: String?
        get() = sp.getString("childName", null)
        set(v) = sp.edit { putString("childName", v) }

    /** Child.timeZone if the server provided one at pairing (policy.timeZone wins). */
    var childTimeZone: String?
        get() = sp.getString("childTz", null)
        set(v) = sp.edit { putString("childTz", v) }

    var lastSeenBootCount: Int?
        get() = if (sp.contains("bootCount")) sp.getInt("bootCount", 0) else null
        set(v) = sp.edit { if (v == null) remove("bootCount") else putInt("bootCount", v) }

    var insideGeofences: Set<String>
        get() = sp.getStringSet("geofences", emptySet()) ?: emptySet()
        set(v) = sp.edit { putStringSet("geofences", v) }

    var lastProtectionJson: String?
        get() = sp.getString("protection", null)
        set(v) = sp.edit { putString("protection", v) }

    var pushToken: String?
        get() = sp.getString("pushToken", null)
        set(v) = sp.edit { putString("pushToken", v) }

    val isPaired: Boolean get() = deviceId != null

    fun clearPairing() = sp.edit {
        remove("deviceId"); remove("childId"); remove("childName"); remove("childTz"); remove("onboarded")
    }
}
