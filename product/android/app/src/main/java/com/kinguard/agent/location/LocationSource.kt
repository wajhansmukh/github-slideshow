package com.kinguard.agent.location

import com.kinguard.core.model.LocationPolicy

/** A location fix from either flavor's provider. */
data class Fix(val lat: Double, val lng: Double, val accuracyMeters: Double)

/** Flavor-specific provider: fused (gms) or LocationManager (fire / no Play Services). */
interface LocationSource {
    /** Start/stop periodic updates according to policy.location.enabled. */
    fun onPolicy(policy: LocationPolicy?)
    /** One-off fix for the `locate_now` command. */
    fun locateNow()
}
