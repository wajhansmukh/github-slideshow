package com.kinguard.core.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/**
 * Data model mirroring product/CONTRACT.md ("Core entities"). Field names are the contract's
 * camelCase JSON names. Unknown fields are ignored (see [KinJson]) so a newer server can add
 * fields without breaking older agents.
 */

/** Shared JSON configuration. Use everywhere the agent talks to the backend. */
val KinJson: Json = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
    encodeDefaults = true
    isLenient = false
    coerceInputValues = true
}

@Serializable
enum class Platform {
    @SerialName("android") ANDROID,
    @SerialName("fire") FIRE,
    @SerialName("ios") IOS,
    @SerialName("windows") WINDOWS,
}

@Serializable
enum class TamperState {
    @SerialName("ok") OK,
    @SerialName("warning") WARNING,
    @SerialName("compromised") COMPROMISED,
}

@Serializable
enum class ScheduleMode {
    @SerialName("block_all") BLOCK_ALL,
    @SerialName("allow_list_only") ALLOW_LIST_ONLY,
}

@Serializable
enum class AppAction {
    @SerialName("allow") ALLOW,
    @SerialName("block") BLOCK,
    @SerialName("limit") LIMIT,
}

@Serializable
enum class GeofenceTransition {
    @SerialName("enter") ENTER,
    @SerialName("exit") EXIT,
}

/** Fixed web category list from the contract. Unknown strings are tolerated (kept as String). */
object WebCategories {
    const val ADULT = "adult"
    const val GAMBLING = "gambling"
    const val VIOLENCE = "violence"
    const val DRUGS = "drugs"
    const val WEAPONS = "weapons"
    const val SOCIAL_MEDIA = "social_media"
    const val GAMING = "gaming"
    const val STREAMING = "streaming"
    const val DATING = "dating"
    const val PROXY_VPN = "proxy_vpn"
    const val MALWARE = "malware"
    const val CHAT = "chat"

    val ALL: Set<String> = setOf(
        ADULT, GAMBLING, VIOLENCE, DRUGS, WEAPONS, SOCIAL_MEDIA,
        GAMING, STREAMING, DATING, PROXY_VPN, MALWARE, CHAT,
    )
}

@Serializable
data class Schedule(
    val id: String,
    val name: String,
    /** 0 = Sunday ... 6 = Saturday. */
    val days: List<Int>,
    /** "HH:MM", device-local time. */
    val start: String,
    val end: String,
    val mode: ScheduleMode,
)

@Serializable
data class AppRule(
    val appId: String,
    val platform: Platform,
    val action: AppAction,
    val dailyLimitMinutes: Int? = null,
    val requiresApproval: Boolean? = null,
)

@Serializable
data class WebPolicy(
    val blockedCategories: List<String> = emptyList(),
    val allowDomains: List<String> = emptyList(),
    val blockDomains: List<String> = emptyList(),
    val safeSearch: Boolean = false,
    val youtubeRestricted: Boolean = false,
    val blockVpnAndProxyApps: Boolean = false,
)

@Serializable
data class Geofence(
    val id: String,
    val name: String,
    val lat: Double,
    val lng: Double,
    val radiusMeters: Double,
    val notifyOn: List<GeofenceTransition> = emptyList(),
)

@Serializable
data class LocationPolicy(
    val enabled: Boolean = false,
    val geofences: List<Geofence> = emptyList(),
)

@Serializable
data class Policy(
    val childId: String,
    val version: Long,
    val updatedAt: String,
    val paused: Boolean = false,
    val pausedUntil: String? = null,
    val dailyBudgetMinutes: Int? = null,
    val schedules: List<Schedule> = emptyList(),
    val appRules: List<AppRule> = emptyList(),
    val web: WebPolicy = WebPolicy(),
    val location: LocationPolicy = LocationPolicy(),
    val bonusMinutesToday: Int = 0,
    /**
     * Child.timeZone (contract v1.1) if the server includes it in the policy. Not in the v1.x
     * Policy schema; accepted additively. See [ChildZone].
     */
    val timeZone: String? = null,
)

/**
 * Resolves the zone in which "today" (budgets, bonus minutes, schedules) is evaluated.
 * Contract v1.1: Child.timeZone; v1.2: default "Asia/Dubai" (UAE launch market).
 * Order: policy.timeZone -> timeZone from pairing -> Asia/Dubai. Invalid ids fall through.
 * Deliberately NOT the device's own zone: a child changing the device time zone must not move
 * bedtime or reset the daily budget.
 */
object ChildZone {
    const val DEFAULT = "Asia/Dubai"

    fun resolve(policyTimeZone: String?, pairedTimeZone: String?): java.time.ZoneId =
        sequenceOf(policyTimeZone, pairedTimeZone, DEFAULT)
            .filterNotNull()
            .firstNotNullOf { id -> runCatching { java.time.ZoneId.of(id) }.getOrNull() }
}

@Serializable
data class Device(
    val id: String,
    val childId: String,
    val platform: Platform,
    val model: String,
    val osVersion: String,
    val agentVersion: String,
    val lastSeenAt: String? = null,
    val online: Boolean = false,
    val appliedPolicyVersion: Long? = null,
    val tamperState: TamperState = TamperState.OK,
)

// ---- Device endpoints -------------------------------------------------------------------

@Serializable
data class PairRequest(
    val code: String,
    val platform: Platform,
    val model: String,
    val osVersion: String,
    val agentVersion: String,
)

@Serializable
data class PairResponse(
    val deviceId: String,
    val deviceToken: String,
    val childId: String,
    val policy: Policy,
    /** v1.1 */
    val childDisplayName: String? = null,
    /** Child.timeZone; proposed additive field (see CONTRACT-NOTES.md). */
    val childTimeZone: String? = null,
)

@Serializable
data class EventsUpload(val events: List<Event>)

@Serializable
data class EventsUploadResponse(val accepted: Int)
