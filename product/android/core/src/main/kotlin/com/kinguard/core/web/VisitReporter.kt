package com.kinguard.core.web

import com.kinguard.core.model.EventData
import java.time.Duration
import java.time.Instant

/**
 * Decides which DNS lookups become `web_visit` events. Reporting every lookup would flood the
 * parent with CDN/tracker hostnames and is more data than needed, so:
 *  - blocked lookups: at most one event per domain per [blockedWindow]
 *  - allowed lookups: reduced to the registrable-ish domain (last two labels, or three for
 *    common second-level ccTLDs), at most one per [allowedWindow]
 * Only domains are reported, never URLs (the DNS layer never sees URLs anyway).
 */
class VisitReporter(
    private val blockedWindow: Duration = Duration.ofMinutes(1),
    private val allowedWindow: Duration = Duration.ofMinutes(30),
    private val maxTracked: Int = 2_000,
) {
    private val lastReported = LinkedHashMap<String, Instant>(256, 0.75f, true)

    @Synchronized
    fun onLookup(host: String, decision: WebDecision, now: Instant): EventData.WebVisit? {
        val blocked = decision is WebDecision.Block
        val domain = if (blocked) host else siteOf(host)
        val key = (if (blocked) "b:" else "a:") + domain
        val window = if (blocked) blockedWindow else allowedWindow
        val last = lastReported[key]
        if (last != null && Duration.between(last, now) < window) return null
        lastReported[key] = now
        if (lastReported.size > maxTracked) lastReported.remove(lastReported.keys.first())
        return EventData.WebVisit(domain, decision.category, blocked)
    }

    companion object {
        private val SECOND_LEVEL = setOf("co", "com", "net", "org", "gov", "edu", "ac", "ne", "or")

        fun siteOf(host: String): String {
            val labels = host.split('.')
            if (labels.size <= 2) return host
            val keep = if (labels[labels.size - 2] in SECOND_LEVEL && labels.last().length == 2) 3 else 2
            return labels.takeLast(keep).joinToString(".")
        }
    }
}
