package com.kinguard.core.dns

import java.io.ByteArrayOutputStream

/**
 * Minimal DNS wire-format handling (RFC 1035) for the DNS-only VpnService:
 * parse the single question of a query, and synthesize sinkhole / NXDOMAIN / CNAME-rewrite answers.
 * Allowed queries are forwarded byte-for-byte to the upstream resolver and never parsed further.
 */
object DnsMessage {
    const val TYPE_A = 1
    const val TYPE_CNAME = 5
    const val TYPE_AAAA = 28
    const val CLASS_IN = 1
    const val RCODE_NOERROR = 0
    const val RCODE_SERVFAIL = 2
    const val RCODE_NXDOMAIN = 3

    data class Question(val id: Int, val flags: Int, val name: String, val qtype: Int, val qclass: Int, val questionEnd: Int)

    /** Parses a standard query with exactly one question. Returns null for anything else. */
    fun parseQuery(msg: ByteArray, length: Int = msg.size): Question? {
        if (length < 12) return null
        val id = u16(msg, 0)
        val flags = u16(msg, 2)
        val qr = flags ushr 15 and 1
        val opcode = flags ushr 11 and 0xF
        if (qr != 0 || opcode != 0) return null
        if (u16(msg, 4) != 1) return null
        val (name, end) = readName(msg, 12, length) ?: return null
        if (end + 4 > length) return null
        return Question(id, flags, name, u16(msg, end), u16(msg, end + 2), end + 4)
    }

    /** Builds a query for [name] (used to resolve SafeSearch targets upstream). */
    fun buildQuery(id: Int, name: String, qtype: Int): ByteArray {
        val out = ByteArrayOutputStream()
        out.u16(id); out.u16(0x0100) /* RD */; out.u16(1); out.u16(0); out.u16(0); out.u16(0)
        out.name(name); out.u16(qtype); out.u16(CLASS_IN)
        return out.toByteArray()
    }

    /**
     * Blocked answer: A -> 0.0.0.0, AAAA -> ::, other types -> NOERROR/no data.
     * [nxdomain] forces NXDOMAIN (required for Mozilla's DoH canary domain).
     */
    fun blockedResponse(q: Question, ttl: Int = 60, nxdomain: Boolean = false): ByteArray {
        if (nxdomain) return response(q, RCODE_NXDOMAIN, emptyList())
        val rr = when (q.qtype) {
            TYPE_A -> listOf(Record(q.name, TYPE_A, ttl, ByteArray(4)))
            TYPE_AAAA -> listOf(Record(q.name, TYPE_AAAA, ttl, ByteArray(16)))
            else -> emptyList()
        }
        return response(q, RCODE_NOERROR, rr)
    }

    fun servFail(q: Question): ByteArray = response(q, RCODE_SERVFAIL, emptyList())

    /** CNAME-style rewrite: `name CNAME target` + target's addresses of the queried type. */
    fun rewriteResponse(q: Question, target: String, addresses: List<ByteArray>, ttl: Int = 300): ByteArray {
        val rrs = mutableListOf(Record(q.name, TYPE_CNAME, ttl, encodeName(target)))
        addresses.forEach { a ->
            val t = if (a.size == 4) TYPE_A else TYPE_AAAA
            if (t == q.qtype) rrs += Record(target, t, ttl, a)
        }
        return response(q, RCODE_NOERROR, rrs)
    }

    /** Extracts A/AAAA rdata from an upstream response (following nothing; used for rewrite targets). */
    fun parseAddresses(msg: ByteArray, length: Int = msg.size): List<ByteArray> {
        if (length < 12) return emptyList()
        val qd = u16(msg, 4); val an = u16(msg, 6)
        var p = 12
        repeat(qd) { p = (readName(msg, p, length) ?: return emptyList()).second + 4 }
        val out = mutableListOf<ByteArray>()
        repeat(an) {
            p = (readName(msg, p, length) ?: return out).second
            if (p + 10 > length) return out
            val type = u16(msg, p); val rdlen = u16(msg, p + 8)
            val rd = p + 10
            if (rd + rdlen > length) return out
            if ((type == TYPE_A && rdlen == 4) || (type == TYPE_AAAA && rdlen == 16)) out += msg.copyOfRange(rd, rd + rdlen)
            p = rd + rdlen
        }
        return out
    }

    data class Record(val name: String, val type: Int, val ttl: Int, val rdata: ByteArray)

    private fun response(q: Question, rcode: Int, answers: List<Record>): ByteArray {
        val out = ByteArrayOutputStream()
        val rd = q.flags and 0x0100
        out.u16(q.id)
        out.u16(0x8000 or rd or 0x0080 /* RA */ or rcode)
        out.u16(1); out.u16(answers.size); out.u16(0); out.u16(0)
        out.name(q.name); out.u16(q.qtype); out.u16(q.qclass)
        for (r in answers) {
            out.name(r.name); out.u16(r.type); out.u16(CLASS_IN)
            out.u16(r.ttl ushr 16 and 0xFFFF); out.u16(r.ttl and 0xFFFF)
            out.u16(r.rdata.size); out.write(r.rdata)
        }
        return out.toByteArray()
    }

    /** Reads a (possibly compressed) name. Returns name and the offset just after it in the original stream. */
    fun readName(msg: ByteArray, start: Int, length: Int): Pair<String, Int>? {
        val labels = mutableListOf<String>()
        var p = start
        var end = -1
        var jumps = 0
        while (true) {
            if (p >= length) return null
            val len = msg[p].toInt() and 0xFF
            when {
                len == 0 -> { if (end < 0) end = p + 1; break }
                len and 0xC0 == 0xC0 -> {
                    if (p + 1 >= length || ++jumps > 16) return null
                    if (end < 0) end = p + 2
                    p = (len and 0x3F shl 8) or (msg[p + 1].toInt() and 0xFF)
                }
                len and 0xC0 != 0 -> return null
                else -> {
                    if (p + 1 + len > length) return null
                    labels += String(msg, p + 1, len, Charsets.US_ASCII)
                    p += 1 + len
                }
            }
        }
        val name = labels.joinToString(".")
        if (name.length > 253) return null
        return name to end
    }

    private fun encodeName(name: String): ByteArray = ByteArrayOutputStream().apply { name(name) }.toByteArray()

    private fun ByteArrayOutputStream.name(name: String) {
        name.trimEnd('.').split('.').filter { it.isNotEmpty() }.forEach {
            val b = it.toByteArray(Charsets.US_ASCII)
            require(b.size in 1..63) { "bad label" }
            write(b.size); write(b)
        }
        write(0)
    }

    private fun ByteArrayOutputStream.u16(v: Int) { write(v ushr 8 and 0xFF); write(v and 0xFF) }
    internal fun u16(b: ByteArray, off: Int) = (b[off].toInt() and 0xFF shl 8) or (b[off + 1].toInt() and 0xFF)
}
