package com.kinguard.core.command

import com.kinguard.core.model.Policy
import com.kinguard.core.model.RequestKind
import com.kinguard.core.util.TimeUtil
import kotlinx.serialization.Serializable
import java.time.Instant

/**
 * Everything the agent must persist locally to enforce offline. Serializable so the Android
 * layer can store it as one JSON blob (DataStore / file) after every transition.
 */
@Serializable
data class DeviceState(
    val policy: Policy? = null,
    /** Local lock from a `lock_now` command. */
    val localLock: LocalLock? = null,
    /** `unlock` received while policy.paused == true: pause is ignored for this policy version. */
    val unlockOverrideVersion: Long? = null,
    val grants: List<Grant> = emptyList(),
    /** Requests this device sent, keyed by the request Event id (== requestId in request_answer). */
    val pendingRequests: Map<String, PendingRequest> = emptyMap(),
    /** Bounded list of recently processed command ids for idempotency. */
    val recentCommandIds: List<String> = emptyList(),
) {
    val appliedPolicyVersion: Long? get() = policy?.version

    fun activeGrants(now: Instant): List<Grant> = grants.filter { it.isActive(now) }

    fun prune(now: Instant): DeviceState = copy(
        grants = grants.filter { it.isActive(now) },
        localLock = localLock?.takeIf { it.isActive(now) },
        // Unanswered requests older than a day are stale (the server also expires them).
        pendingRequests = pendingRequests.filterValues { r ->
            TimeUtil.parseInstant(r.createdAt)?.let { now.isBefore(it.plusSeconds(86_400)) } ?: false
        },
    )
}

@Serializable
data class LocalLock(val since: String, val until: String? = null) {
    fun isActive(now: Instant): Boolean {
        val u = TimeUtil.parseInstant(until) ?: return until == null
        return now < u
    }
}

@Serializable
data class PendingRequest(
    val kind: RequestKind,
    val target: String? = null,
    val minutes: Int? = null,
    val createdAt: String,
)

/**
 * A parent-approved exception.
 *  - MORE_TIME, target == null : extra minutes on the daily budget (today only)
 *  - MORE_TIME, target == appId: extra minutes on that app's daily limit (today only)
 *  - UNBLOCK_APP target appId  : app allowed despite block/approval/allow-list rules until expiresAt
 *  - UNBLOCK_SITE target domain: domain (and subdomains) allowed until expiresAt
 */
@Serializable
data class Grant(
    val kind: RequestKind,
    val target: String? = null,
    val minutes: Int? = null,
    val grantedAt: String,
    val expiresAt: String,
) {
    fun isActive(now: Instant): Boolean {
        val exp = TimeUtil.parseInstant(expiresAt) ?: return false
        return now < exp
    }
}
