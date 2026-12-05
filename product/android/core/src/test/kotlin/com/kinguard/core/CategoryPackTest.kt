package com.kinguard.core

import com.kinguard.core.model.WebPolicy
import com.kinguard.core.web.BloomCategoryLookup
import com.kinguard.core.web.BloomFilter
import com.kinguard.core.web.CategoryPack
import com.kinguard.core.web.WebBlockReason
import com.kinguard.core.web.WebDecision
import com.kinguard.core.web.WebFilter
import java.io.File
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertIs
import kotlin.test.assertTrue

class CategoryPackTest {
    private fun fixture() = checkNotNull(javaClass.getResourceAsStream("/categories-fixture.kgcb")) { "fixture missing" }

    @Test fun `reads the pack produced by tools build_categories py`() {
        val lookup = BloomCategoryLookup.from(fixture())
        assertEquals(setOf("adult", "gambling", "proxy_vpn", "malware"), lookup.categories)
        assertEquals(setOf("adult"), lookup.categoriesFor("porn-fixture.test"))
        assertEquals(setOf("adult"), lookup.categoriesFor("www.adult-example.test"), "list entries cover subdomains")
        assertEquals(setOf("gambling"), lookup.categoriesFor("m.bet.example-gambling.test"))
        assertEquals(setOf("proxy_vpn"), lookup.categoriesFor("freevpn-fixture.test"))
        assertEquals(setOf("malware"), lookup.categoriesFor("login-bank-phish.test"))
        assertTrue(lookup.categoriesFor("khanacademy.org").isEmpty())
        assertTrue(lookup.categoriesFor("example-gambling.test").isEmpty(), "parent of a listed domain is not listed")
    }

    @Test fun `kotlin and python hashing are byte-identical`() {
        // Rebuild the same fixture lists in Kotlin; bit arrays must equal the Python output.
        val dir = File(javaClass.getResource("/categories-fixture")!!.toURI())
        fun lines(c: String) = File(dir, "$c/domains").readLines()
        val kotlinPack = CategoryPack.build(
            linkedMapOf(
                "adult" to lines("adult"), "gambling" to lines("gambling"),
                "proxy_vpn" to lines("vpn"), "malware" to lines("phishing"),
            ),
        )
        val python = CategoryPack.read(fixture())
        for ((cat, f) in python) {
            val k = kotlinPack.getValue(cat)
            assertEquals(f.k, k.k, cat); assertEquals(f.mBits, k.mBits, cat); assertEquals(f.entries, k.entries, cat)
            assertContentEquals(f.bits, k.bits, cat)
        }
        assertContentEquals(fixture().readBytes(), CategoryPack.toBytes(kotlinPack))
    }

    @Test fun `false positive rate is near the target`() {
        val b = BloomFilter.Builder(20_000, 0.001)
        repeat(20_000) { b.add("member-$it.example") }
        val f = b.build()
        repeat(20_000) { assertTrue(f.mightContain("member-$it.example")) }
        val fp = (0 until 100_000).count { f.mightContain("other-$it.test") }
        assertTrue(fp < 300, "false positives $fp / 100000 (target ~100)")
        // ~1.8 bytes per entry at 0.1%
        assertTrue(f.bits.size < 20_000 * 2)
    }

    @Test fun `pluggable into WebFilter and overridable by allowDomains`() {
        val filter = WebFilter(BloomCategoryLookup.from(fixture()))
        val p = WebPolicy(blockedCategories = listOf("adult"))
        assertEquals("adult", assertIs<WebDecision.Block>(filter.decide("www.porn-fixture.test", p)).category)
        assertEquals(WebBlockReason.CATEGORY, (filter.decide("porn-fixture.test", p) as WebDecision.Block).reason)
        assertIs<WebDecision.Allow>(filter.decide("porn-fixture.test", p.copy(allowDomains = listOf("porn-fixture.test"))))
        assertEquals("gambling", assertIs<WebDecision.Allow>(filter.decide("casino-fixture.test", p)).category)
    }

    @Test fun `rejects foreign files`() {
        assertFailsWith<IllegalArgumentException> { CategoryPack.read("NOPE....".byteInputStream()) }
    }
}

/** Optional smoke test against a real generated pack: KINGUARD_CATEGORY_PACK=/path/categories.kgcb */
class RealCategoryPackTest {
    @Test fun `real UT1 pack classifies well-known domains`() {
        val path = System.getenv("KINGUARD_CATEGORY_PACK") ?: return
        val lookup = File(path).inputStream().use { BloomCategoryLookup.from(it) }
        assertTrue("adult" in lookup.categoriesFor("www.pornhub.com"))
        assertTrue("gambling" in lookup.categoriesFor("www.bet365.com"))
        for (clean in listOf("www.google.com", "en.wikipedia.org", "www.khanacademy.org", "www.bbc.co.uk")) {
            assertTrue(lookup.categoriesFor(clean).none { it == "adult" || it == "gambling" }, "$clean misclassified: ${lookup.categoriesFor(clean)}")
        }
    }
}
