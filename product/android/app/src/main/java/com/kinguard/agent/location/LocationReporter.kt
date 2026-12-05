package com.kinguard.agent.location

import com.kinguard.agent.KinGuardApp
import com.kinguard.core.location.GeofenceEvaluator
import com.kinguard.core.model.EventData

/** Shared by both flavors: emits `location` and evaluates geofences in core. */
object LocationReporter {
    private val evaluator = GeofenceEvaluator()

    fun onFix(fix: Fix) {
        val g = KinGuardApp.graph
        val policy = g.stateRepo.state.value.policy?.location ?: return
        if (!policy.enabled) return
        g.agent.emit(EventData.Location(fix.lat, fix.lng, fix.accuracyMeters))
        val (events, inside) = evaluator.evaluate(policy.geofences, g.prefs.insideGeofences, fix.lat, fix.lng, fix.accuracyMeters)
        g.prefs.insideGeofences = inside
        events.forEach { g.agent.emit(it) }
    }
}
