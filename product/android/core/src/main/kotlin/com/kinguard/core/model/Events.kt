package com.kinguard.core.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject

/** Wire envelope: `Event { id, deviceId, type, occurredAt, data }`. */
@Serializable
data class Event(
    val id: String,
    val deviceId: String,
    val type: String,
    val occurredAt: String,
    val data: JsonObject,
) {
    companion object {
        fun of(id: String, deviceId: String, occurredAt: String, data: EventData): Event =
            Event(id, deviceId, data.type, occurredAt, data.toJson())
    }
}

object EventTypes {
    const val HEARTBEAT = "heartbeat"
    const val APP_USAGE = "app_usage"
    const val APP_INSTALLED = "app_installed"
    const val WEB_VISIT = "web_visit"
    const val LOCATION = "location"
    const val GEOFENCE = "geofence"
    const val TAMPER = "tamper"
    const val POLICY_APPLIED = "policy_applied"
    const val REQUEST = "request"
}

@Serializable
enum class TamperKind {
    @SerialName("uninstall_attempt") UNINSTALL_ATTEMPT,
    @SerialName("permission_revoked") PERMISSION_REVOKED,
    @SerialName("vpn_detected") VPN_DETECTED,
    @SerialName("clock_changed") CLOCK_CHANGED,
    @SerialName("safe_mode") SAFE_MODE,
    @SerialName("admin_removed") ADMIN_REMOVED,
    @SerialName("agent_stopped") AGENT_STOPPED,
}

@Serializable
enum class RequestKind {
    @SerialName("more_time") MORE_TIME,
    @SerialName("unblock_app") UNBLOCK_APP,
    @SerialName("unblock_site") UNBLOCK_SITE,
}

/** Typed payloads for each contract event type. */
sealed interface EventData {
    val type: String
    fun toJson(): JsonObject

    @Serializable
    data class Heartbeat(val batteryPct: Int, val appliedPolicyVersion: Long?) : EventData {
        override val type get() = EventTypes.HEARTBEAT
        override fun toJson() = KinJson.encodeToJsonElement(serializer(), this).jsonObject
    }

    /** `minutes` is the cumulative foreground total for `date` (see CONTRACT-NOTES.md). */
    @Serializable
    data class AppUsage(val appId: String, val minutes: Int, val date: String) : EventData {
        override val type get() = EventTypes.APP_USAGE
        override fun toJson() = KinJson.encodeToJsonElement(serializer(), this).jsonObject
    }

    @Serializable
    data class AppInstalled(val appId: String, val appName: String) : EventData {
        override val type get() = EventTypes.APP_INSTALLED
        override fun toJson() = KinJson.encodeToJsonElement(serializer(), this).jsonObject
    }

    /** Domain only - never a full URL or query string. */
    @Serializable
    data class WebVisit(val domain: String, val category: String? = null, val blocked: Boolean) : EventData {
        override val type get() = EventTypes.WEB_VISIT
        override fun toJson() = KinJson.encodeToJsonElement(serializer(), this).jsonObject
    }

    @Serializable
    data class Location(val lat: Double, val lng: Double, val accuracyMeters: Double) : EventData {
        override val type get() = EventTypes.LOCATION
        override fun toJson() = KinJson.encodeToJsonElement(serializer(), this).jsonObject
    }

    @Serializable
    data class GeofenceEvent(val geofenceId: String, val transition: GeofenceTransition) : EventData {
        override val type get() = EventTypes.GEOFENCE
        override fun toJson() = KinJson.encodeToJsonElement(serializer(), this).jsonObject
    }

    @Serializable
    data class Tamper(val kind: TamperKind, val detail: String? = null) : EventData {
        override val type get() = EventTypes.TAMPER
        override fun toJson() = KinJson.encodeToJsonElement(serializer(), this).jsonObject
    }

    @Serializable
    data class PolicyApplied(val version: Long) : EventData {
        override val type get() = EventTypes.POLICY_APPLIED
        override fun toJson() = KinJson.encodeToJsonElement(serializer(), this).jsonObject
    }

    @Serializable
    data class Request(
        val kind: RequestKind,
        val target: String? = null,
        val minutes: Int? = null,
        val message: String? = null,
    ) : EventData {
        override val type get() = EventTypes.REQUEST
        override fun toJson() = KinJson.encodeToJsonElement(serializer(), this).jsonObject
    }
}
