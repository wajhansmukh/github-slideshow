package com.kinguard.core.web

/**
 * Pluggable domain -> categories classifier. Production: a compact on-device list downloaded
 * from the backend / a licensed feed (e.g. a bloom filter per category), optionally backed by a
 * cloud lookup with cache. Must be fast: it runs on the DNS path.
 */
fun interface CategoryLookup {
    fun categoriesFor(host: String): Set<String>
}

object NoCategories : CategoryLookup {
    override fun categoriesFor(host: String): Set<String> = emptySet()
}

/** In-memory lookup with subdomain inheritance: "m.example.com" inherits "example.com". */
class SuffixCategoryLookup(entries: Map<String, Set<String>>) : CategoryLookup {
    private val map: Map<String, Set<String>> =
        entries.mapNotNull { (k, v) -> Domains.normalize(k)?.let { it to v } }.toMap()

    override fun categoriesFor(host: String): Set<String> {
        val out = linkedSetOf<String>()
        Domains.suffixes(host).forEach { s -> map[s]?.let(out::addAll) }
        return out
    }
}

/** Unions several lookups (e.g. built-in seed list + downloaded list). */
class CompositeCategoryLookup(private val lookups: List<CategoryLookup>) : CategoryLookup {
    override fun categoriesFor(host: String): Set<String> =
        lookups.flatMapTo(linkedSetOf()) { it.categoriesFor(host) }
}
