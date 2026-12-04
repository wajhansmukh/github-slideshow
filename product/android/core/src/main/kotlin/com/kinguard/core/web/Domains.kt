package com.kinguard.core.web

/** Hostname helpers shared by the DNS filter and the web-visit reporter. */
object Domains {
    private val LABEL = Regex("^[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?$")

    /**
     * Lowercases, strips a trailing dot, a leading "*." wildcard, scheme, path and port.
     * Returns null for strings that are not plausible hostnames (incl. IP literals, which the
     * DNS filter never sees as queries).
     */
    fun normalize(raw: String): String? {
        var s = raw.trim().lowercase()
        s = s.substringAfter("://", s)
        s = s.substringBefore('/').substringBefore('?').substringBefore('#')
        if (s.startsWith('[')) return null // IPv6 literal
        s = s.substringBefore(':')
        s = s.removePrefix("*.").trimEnd('.')
        if (s.isEmpty() || s.length > 253) return null
        val labels = s.split('.')
        if (labels.any { !LABEL.matches(it) }) return null
        if (labels.all { it.all(Char::isDigit) }) return null // IPv4 literal
        return s
    }

    /** True if [host] equals [entry] or is a subdomain of it (label boundary aware). */
    fun matches(host: String, entry: String): Boolean =
        host == entry || host.endsWith(".$entry")

    /** Suffixes from most to least specific: a.b.example.com, b.example.com, example.com, com. */
    fun suffixes(host: String): Sequence<String> = generateSequence(host) { cur ->
        cur.indexOf('.').takeIf { it >= 0 }?.let { cur.substring(it + 1) }
    }
}

/** Set of domain entries with subdomain matching and "most specific entry" lookup. */
class DomainSet(entries: Iterable<String>) {
    private val set: Set<String> = entries.mapNotNull { Domains.normalize(it) }.toSet()

    val size: Int get() = set.size

    /** The most specific matching entry, or null. */
    fun bestMatch(host: String): String? = Domains.suffixes(host).firstOrNull { it in set }

    operator fun contains(host: String): Boolean = bestMatch(host) != null
}
