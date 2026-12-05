package com.kinguard.agent.flavor

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.os.Looper
import androidx.core.content.ContextCompat
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import com.kinguard.agent.Config
import com.kinguard.agent.location.Fix
import com.kinguard.agent.location.LocationReporter
import com.kinguard.agent.location.LocationSource
import com.kinguard.agent.location.PlatformLocationSource
import com.kinguard.agent.push.FcmPushBridge
import com.kinguard.agent.push.PushBridge
import com.kinguard.core.model.LocationPolicy

/** gms flavor: fused location (falls back to LocationManager without Play Services) + optional FCM. */
class FlavorServices(context: Context) {
    private val hasPlayServices =
        GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context) == ConnectionResult.SUCCESS

    val location: LocationSource = if (hasPlayServices) FusedLocationSource(context) else PlatformLocationSource(context)
    val push: PushBridge = FcmPushBridge(context)
}

class FusedLocationSource(private val ctx: Context) : LocationSource {
    private val client: FusedLocationProviderClient = LocationServices.getFusedLocationProviderClient(ctx)
    private var active = false
    private val callback = object : LocationCallback() {
        override fun onLocationResult(result: LocationResult) {
            result.lastLocation?.let { LocationReporter.onFix(Fix(it.latitude, it.longitude, it.accuracy.toDouble())) }
        }
    }

    private fun granted() = ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

    @SuppressLint("MissingPermission")
    override fun onPolicy(policy: LocationPolicy?) {
        val want = policy?.enabled == true && granted()
        if (want == active) return
        if (want) {
            val req = LocationRequest.Builder(Priority.PRIORITY_BALANCED_POWER_ACCURACY, Config.LOCATION_INTERVAL.toMillis())
                .setMinUpdateDistanceMeters(50f)
                .build()
            client.requestLocationUpdates(req, callback, Looper.getMainLooper())
        } else {
            client.removeLocationUpdates(callback)
        }
        active = want
    }

    @SuppressLint("MissingPermission")
    override fun locateNow() {
        if (!granted()) return
        client.getCurrentLocation(Priority.PRIORITY_HIGH_ACCURACY, null).addOnSuccessListener { l ->
            l?.let { LocationReporter.onFix(Fix(it.latitude, it.longitude, it.accuracy.toDouble())) }
        }
    }
}
