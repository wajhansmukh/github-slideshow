package com.kinguard.core.web

import com.kinguard.core.model.WebCategories
import com.kinguard.core.model.WebPolicy

enum class WebBlockReason { BLOCK_LIST, CATEGORY, ENCRYPTED_DNS_BYPASS }
enum class RewriteReason { SAFE_SEARCH, YOUTUBE_RESTRICTED }

sealed interface WebDecision {
    /** Category (if known) is reported in the web_visit event. */
    val category: String?

    data class Allow(override val category: String? = null) : WebDecision

    /** Answer the query with a sinkhole (0.0.0.0 / ::) or NXDOMAIN. */
    data class Block(val reason: WebBlockReason, override val category: String? = null, val matched: String? = null) : WebDecision

    /** Resolve [targetHost] instead and answer with its addresses under the original name (DNS CNAME-style rewrite). */
    data class Rewrite(val targetHost: String, val reason: RewriteReason, override val category: String? = null) : WebDecision
}

data class WebFilterConfig(
    /** Infrastructure that must always resolve: our backend, OS connectivity checks, push. */
    val alwaysAllowDomains: Set<String> = setOf(
        "connectivitycheck.gstatic.com", "connectivitycheck.android.com", "clients3.google.com",
        "time.android.com",
    ),
    /**
     * Block well-known DoH/DoT resolvers so browsers/apps cannot tunnel DNS around the filter.
     * Also sinks Mozilla's canary domain, which makes Firefox disable its built-in DoH.
     */
    val blockEncryptedDns: Boolean = true,
)

/**
 * Pure web decision for a hostname. Used by the local DNS-only VpnService (Android/Fire) and
 * reusable by the Windows/iOS teams as reference semantics.
 *
 * Order:
 *  1. invalid name -> Allow (nothing to filter; resolver will fail it)
 *  2. infrastructure allow list -> Allow
 *  3. encrypted-DNS bypass endpoints -> Block
 *  4. allowDomains vs blockDomains: most specific match wins, tie -> allow
 *     (temporary unblock_site grants are merged into allowDomains by the caller)
 *  5. categories (skipped when explicitly allowed): blockedCategories, plus proxy_vpn when
 *     blockVpnAndProxyApps is on
 *  6. SafeSearch / YouTube Restricted rewrites (applied even to explicitly allowed hosts)
 *  7. Allow
 */
class WebFilter(
    private val categories: CategoryLookup = NoCategories,
    private val config: WebFilterConfig = WebFilterConfig(),
) {
    private val infra = DomainSet(config.alwaysAllowDomains)

    fun decide(rawHost: String, policy: WebPolicy, extraAllowDomains: Collection<String> = emptyList()): WebDecision {
        val host = Domains.normalize(rawHost) ?: return WebDecision.Allow()
        if (host in infra) return WebDecision.Allow()

        if (config.blockEncryptedDns) {
            ENCRYPTED_DNS.bestMatch(host)?.let { return WebDecision.Block(WebBlockReason.ENCRYPTED_DNS_BYPASS, WebCategories.PROXY_VPN, it) }
        }

        val cats = categories.categoriesFor(host)
        val firstCat = cats.firstOrNull()

        val allowMatch = DomainSet(policy.allowDomains + extraAllowDomains).bestMatch(host)
        val blockMatch = DomainSet(policy.blockDomains).bestMatch(host)
        val explicitlyAllowed = when {
            allowMatch == null && blockMatch == null -> null
            blockMatch == null -> true
            allowMatch == null -> false
            else -> allowMatch.length >= blockMatch.length
        }
        if (explicitlyAllowed == false) return WebDecision.Block(WebBlockReason.BLOCK_LIST, firstCat, blockMatch)

        if (explicitlyAllowed != true) {
            val blocked = policy.blockedCategories.toMutableSet()
            if (policy.blockVpnAndProxyApps) blocked += WebCategories.PROXY_VPN
            cats.firstOrNull { it in blocked }?.let { return WebDecision.Block(WebBlockReason.CATEGORY, it) }
        }

        safeSearchRewrite(host, policy)?.let { (target, reason) -> return WebDecision.Rewrite(target, reason, firstCat) }

        return WebDecision.Allow(firstCat)
    }

    companion object {
        // Documented by each provider for network-level enforcement.
        const val GOOGLE_SAFE = "forcesafesearch.google.com"
        const val BING_STRICT = "strict.bing.com"
        const val DDG_SAFE = "safe.duckduckgo.com"
        const val YOUTUBE_STRICT = "restrict.youtube.com"

        private val GOOGLE_SEARCH = Regex("""^(www\.)?google\.([a-z]{2,3}|co\.[a-z]{2}|com\.[a-z]{2})$""")
        private val BING = setOf("bing.com", "www.bing.com")
        private val DDG = setOf("duckduckgo.com", "www.duckduckgo.com", "start.duckduckgo.com")
        private val YOUTUBE = setOf(
            "youtube.com", "www.youtube.com", "m.youtube.com",
            "youtubei.googleapis.com", "youtube.googleapis.com", "www.youtube-nocookie.com",
        )

        val ENCRYPTED_DNS = DomainSet(
            listOf(
                "use-application-dns.net", // Firefox canary
                "dns.google", "dns.google.com", "cloudflare-dns.com", "one.one.one.one",
                "1dot1dot1dot1.cloudflare-dns.com", "dns.quad9.net", "dns9.quad9.net",
                "doh.opendns.com", "dns.nextdns.io", "dns.adguard.com", "dns.adguard-dns.com",
                "doh.cleanbrowsing.org", "dns.controld.com", "doh.mullvad.net", "dns.mullvad.net",
            ),
        )

        fun safeSearchRewrite(host: String, policy: WebPolicy): Pair<String, RewriteReason>? {
            if (policy.youtubeRestricted && host in YOUTUBE) return YOUTUBE_STRICT to RewriteReason.YOUTUBE_RESTRICTED
            if (!policy.safeSearch) return null
            return when {
                GOOGLE_SEARCH.matches(host) -> GOOGLE_SAFE to RewriteReason.SAFE_SEARCH
                host in BING -> BING_STRICT to RewriteReason.SAFE_SEARCH
                host in DDG -> DDG_SAFE to RewriteReason.SAFE_SEARCH
                else -> null
            }
        }
    }
}
