package com.kinguard.agent.location

import com.kinguard.agent.systemService
import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Looper
import androidx.core.content.ContextCompat
import com.kinguard.agent.Config
import com.kinguard.core.model.LocationPolicy

/**
 * android.location.LocationManager implementation: used by the `fire` flavor and as the
 * fallback when Google Play Services is missing. Fire tablets have no GPS: network provider.
 */
class PlatformLocationSource(private val ctx: Context) : LocationSource {
    private val lm = ctx.systemService<LocationManager>()
    private var active = false
    private val listener = LocationListener { loc: Location -> LocationReporter.onFix(loc.toFix()) }

    private fun granted() = ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

    private fun provider(): String? = listOf(LocationManager.FUSED_PROVIDER, LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
        .firstOrNull { runCatching { lm.isProviderEnabled(it) }.getOrDefault(false) }

    @SuppressLint("MissingPermission")
    override fun onPolicy(policy: LocationPolicy?) {
        val want = policy?.enabled == true && granted()
        if (want == active) return
        if (want) {
            val p = provider() ?: return
            lm.requestLocationUpdates(p, Config.LOCATION_INTERVAL.toMillis(), 50f, listener, Looper.getMainLooper())
        } else {
            lm.removeUpdates(listener)
        }
        active = want
    }

    @SuppressLint("MissingPermission")
    override fun locateNow() {
        if (!granted()) return
        val p = provider() ?: return
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            lm.getCurrentLocation(p, null, ctx.mainExecutor) { it?.let { l -> LocationReporter.onFix(l.toFix()) } }
        } else {
            @Suppress("DEPRECATION")
            lm.requestSingleUpdate(p, { l: Location -> LocationReporter.onFix(l.toFix()) }, Looper.getMainLooper())
        }
    }

    private fun Location.toFix() = Fix(latitude, longitude, if (hasAccuracy()) accuracy.toDouble() else 1000.0)
}
