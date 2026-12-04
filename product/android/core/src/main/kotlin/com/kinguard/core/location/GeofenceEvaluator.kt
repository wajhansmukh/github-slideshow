package com.kinguard.core.location

import com.kinguard.core.model.EventData
import com.kinguard.core.model.Geofence
import com.kinguard.core.model.GeofenceTransition
import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Client-side geofencing shared by both flavors (Fire OS has no GeofencingClient).
 * Uses hysteresis so GPS jitter at the boundary does not flap enter/exit, and ignores fixes
 * whose accuracy is too poor to decide.
 */
class GeofenceEvaluator(
    private val hysteresisMeters: Double = 25.0,
    private val maxAccuracyMeters: Double = 200.0,
) {
    /** Returns transitions to report and the new inside-set (persist it). */
    fun evaluate(
        fences: List<Geofence>,
        insidePreviously: Set<String>,
        lat: Double, lng: Double, accuracyMeters: Double,
    ): Pair<List<EventData.GeofenceEvent>, Set<String>> {
        if (accuracyMeters > maxAccuracyMeters) return emptyList<EventData.GeofenceEvent>() to insidePreviously.intersect(fences.map { it.id }.toSet())
        val events = mutableListOf<EventData.GeofenceEvent>()
        val inside = mutableSetOf<String>()
        for (f in fences) {
            val d = distanceMeters(lat, lng, f.lat, f.lng)
            val wasInside = f.id in insidePreviously
            val nowInside = if (wasInside) d <= f.radiusMeters + hysteresisMeters else d <= f.radiusMeters - minOf(hysteresisMeters, f.radiusMeters / 2)
            if (nowInside) inside += f.id
            if (nowInside != wasInside) {
                val t = if (nowInside) GeofenceTransition.ENTER else GeofenceTransition.EXIT
                if (t in f.notifyOn) events += EventData.GeofenceEvent(f.id, t)
            }
        }
        return events to inside
    }

    companion object {
        private const val EARTH_RADIUS_M = 6_371_008.8

        fun distanceMeters(lat1: Double, lng1: Double, lat2: Double, lng2: Double): Double {
            val dLat = Math.toRadians(lat2 - lat1)
            val dLng = Math.toRadians(lng2 - lng1)
            val a = sin(dLat / 2).pow(2) + cos(Math.toRadians(lat1)) * cos(Math.toRadians(lat2)) * sin(dLng / 2).pow(2)
            return 2 * EARTH_RADIUS_M * asin(sqrt(a))
        }
    }
}
