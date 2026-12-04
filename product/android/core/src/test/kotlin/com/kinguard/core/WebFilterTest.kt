package com.kinguard.core

import com.kinguard.core.model.WebPolicy
import com.kinguard.core.web.CompositeCategoryLookup
import com.kinguard.core.web.Domains
import com.kinguard.core.web.RewriteReason
import com.kinguard.core.web.SuffixCategoryLookup
import com.kinguard.core.web.WebBlockReason
import com.kinguard.core.web.WebDecision
import com.kinguard.core.web.WebFilter
import com.kinguard.core.web.WebFilterConfig
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull

class WebFilterTest {
    private val lookup = SuffixCategoryLookup(
        mapOf(
            "pornsite.example" to setOf("adult"),
            "casino.example" to setOf("gambling"),
            "tiktok.com" to setOf("social_media", "streaming"),
            "nordvpn.com" to setOf("proxy_vpn"),
            "youtube.com" to setOf("streaming"),
        ),
    )
    private val filter = WebFilter(lookup)

    private fun block(d: WebDecision, reason: WebBlockReason) = assertIs<WebDecision.Block>(d).also { assertEquals(reason, it.reason) }

    @Test fun `normalization`() {
        assertEquals("example.com", Domains.normalize("Example.COM."))
        assertEquals("example.com", Domains.normalize("https://example.com:443/path?q=1"))
        assertEquals("example.com", Domains.normalize("*.example.com"))
        assertNull(Domains.normalize("192.168.1.1"))
        assertNull(Domains.normalize("[::1]"))
        assertNull(Domains.normalize("bad..name"))
        assertNull(Domains.normalize(""))
    }

    @Test fun `block list matches subdomains on label boundaries`() {
        val p = WebPolicy(blockDomains = listOf("reddit.com"))
        block(filter.decide("reddit.com", p), WebBlockReason.BLOCK_LIST)
        block(filter.decide("old.reddit.com", p), WebBlockReason.BLOCK_LIST)
        block(filter.decide("a.b.reddit.com.", p), WebBlockReason.BLOCK_LIST)
        assertIs<WebDecision.Allow>(filter.decide("notreddit.com", p))
        assertIs<WebDecision.Allow>(filter.decide("reddit.com.evil.example", p))
    }

    @Test fun `most specific entry wins between allow and block lists`() {
        val p = WebPolicy(blockDomains = listOf("google.com"), allowDomains = listOf("classroom.google.com"))
        assertIs<WebDecision.Allow>(filter.decide("classroom.google.com", p))
        block(filter.decide("mail.google.com", p), WebBlockReason.BLOCK_LIST)
        val p2 = WebPolicy(allowDomains = listOf("example.org"), blockDomains = listOf("games.example.org"))
        block(filter.decide("x.games.example.org", p2), WebBlockReason.BLOCK_LIST)
        val tie = WebPolicy(allowDomains = listOf("example.org"), blockDomains = listOf("example.org"))
        assertIs<WebDecision.Allow>(filter.decide("example.org", tie))
    }

    @Test fun `categories block unless explicitly allowed`() {
        val p = WebPolicy(blockedCategories = listOf("adult", "social_media"))
        assertEquals("adult", block(filter.decide("www.pornsite.example", p), WebBlockReason.CATEGORY).category)
        assertEquals("social_media", block(filter.decide("m.tiktok.com", p), WebBlockReason.CATEGORY).category)
        assertIs<WebDecision.Allow>(filter.decide("casino.example", p)).also { assertEquals("gambling", it.category) }
        assertIs<WebDecision.Allow>(filter.decide("tiktok.com", p.copy(allowDomains = listOf("tiktok.com"))))
    }

    @Test fun `blockVpnAndProxyApps implies proxy_vpn category`() {
        assertIs<WebDecision.Allow>(filter.decide("nordvpn.com", WebPolicy()))
        assertEquals("proxy_vpn", block(filter.decide("nordvpn.com", WebPolicy(blockVpnAndProxyApps = true)), WebBlockReason.CATEGORY).category)
    }

    @Test fun `safe search rewrites`() {
        val p = WebPolicy(safeSearch = true)
        fun target(h: String) = assertIs<WebDecision.Rewrite>(filter.decide(h, p)).targetHost
        assertEquals("forcesafesearch.google.com", target("www.google.com"))
        assertEquals("forcesafesearch.google.com", target("google.co.uk"))
        assertEquals("forcesafesearch.google.com", target("www.google.com.au"))
        assertEquals("forcesafesearch.google.com", target("www.google.de"))
        assertEquals("strict.bing.com", target("www.bing.com"))
        assertEquals("safe.duckduckgo.com", target("duckduckgo.com"))
        assertIs<WebDecision.Allow>(filter.decide("mail.google.com", p))
        assertIs<WebDecision.Allow>(filter.decide("www.google.com", WebPolicy(safeSearch = false)))
        assertIs<WebDecision.Allow>(filter.decide("www.youtube.com", p), "youtube needs youtubeRestricted")
    }

    @Test fun `youtube restricted rewrites all documented hosts and survives explicit allow`() {
        val p = WebPolicy(youtubeRestricted = true, allowDomains = listOf("youtube.com"))
        for (h in listOf("www.youtube.com", "m.youtube.com", "youtubei.googleapis.com", "youtube.googleapis.com", "www.youtube-nocookie.com")) {
            val r = assertIs<WebDecision.Rewrite>(filter.decide(h, p), h)
            assertEquals("restrict.youtube.com", r.targetHost)
            assertEquals(RewriteReason.YOUTUBE_RESTRICTED, r.reason)
        }
    }

    @Test fun `blocked domain is not rewritten`() {
        block(filter.decide("www.google.com", WebPolicy(safeSearch = true, blockDomains = listOf("google.com"))), WebBlockReason.BLOCK_LIST)
    }

    @Test fun `encrypted dns endpoints and firefox canary are blocked`() {
        block(filter.decide("dns.google", WebPolicy()), WebBlockReason.ENCRYPTED_DNS_BYPASS)
        block(filter.decide("mozilla.cloudflare-dns.com", WebPolicy()), WebBlockReason.ENCRYPTED_DNS_BYPASS)
        block(filter.decide("use-application-dns.net", WebPolicy()), WebBlockReason.ENCRYPTED_DNS_BYPASS)
        assertIs<WebDecision.Allow>(WebFilter(config = WebFilterConfig(blockEncryptedDns = false)).decide("dns.google", WebPolicy()))
    }

    @Test fun `infrastructure is always allowed and unblock_site grants merge in`() {
        val f = WebFilter(lookup, WebFilterConfig(alwaysAllowDomains = setOf("api.kinguard.example")))
        assertIs<WebDecision.Allow>(f.decide("api.kinguard.example", WebPolicy(blockDomains = listOf("kinguard.example"))))
        val p = WebPolicy(blockedCategories = listOf("social_media"))
        assertIs<WebDecision.Allow>(f.decide("www.tiktok.com", p, extraAllowDomains = listOf("tiktok.com")))
    }

    @Test fun `composite lookup unions`() {
        val c = CompositeCategoryLookup(listOf(lookup, SuffixCategoryLookup(mapOf("casino.example" to setOf("adult")))))
        assertEquals(setOf("gambling", "adult"), c.categoriesFor("www.casino.example"))
    }
}
