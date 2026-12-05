package com.kinguard.core.web

import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.InputStream
import java.io.OutputStream
import kotlin.math.ceil
import kotlin.math.ln
import kotlin.math.roundToInt

/**
 * Compact per-category domain sets as Bloom filters (format "KGCB" v1). Built at build time by
 * `tools/build_categories.py` from open-licensed lists (UT1, CC BY-SA 4.0) and read on device
 * by [BloomCategoryLookup]. ~1.8 bytes per domain at 0.1% false-positive rate, so even the
 * multi-million-entry adult list fits in a few MB of RAM.
 *
 * Hashing (must match the Python packer): key = normalized domain as UTF-8;
 *   h1 = FNV-1a-64(key, offset 0xcbf29ce484222325)
 *   h2 = FNV-1a-64(key, offset 0x84222325cbf29ce4) or 1
 *   bit_i = unsigned((h1 + i*h2) mod 2^64) mod m,   i in 0 until k
 *
 * Binary layout (big-endian): "KGCB" u8 version=1, u16 categoryCount, then per category:
 *   u8 nameLen, name (UTF-8), u8 k, i64 mBits, u32 entryCount, u32 byteLen, bytes (bit j = byte j/8, mask 1<<(j%8)).
 */
class BloomFilter(val k: Int, val mBits: Long, val bits: ByteArray, val entries: Int) {
    init {
        require(k in 1..32 && mBits > 0 && bits.size.toLong() == (mBits + 7) / 8) { "bad bloom parameters" }
    }

    fun mightContain(key: String): Boolean {
        val (h1, h2) = hashes(key)
        for (i in 0 until k) {
            val bit = java.lang.Long.remainderUnsigned(h1 + i * h2, mBits)
            if (bits[(bit ushr 3).toInt()].toInt() and (1 shl (bit and 7).toInt()) == 0) return false
        }
        return true
    }

    class Builder(expected: Int, fpr: Double) {
        val mBits: Long = maxOf(64L, ceil(-maxOf(expected, 1) * ln(fpr) / (ln(2.0) * ln(2.0))).toLong())
        val k: Int = maxOf(1, (mBits.toDouble() / maxOf(expected, 1) * ln(2.0)).roundToInt()).coerceAtMost(32)
        private val bits = ByteArray(((mBits + 7) / 8).toInt())
        private var count = 0

        fun add(key: String) {
            val (h1, h2) = hashes(key)
            for (i in 0 until k) {
                val bit = java.lang.Long.remainderUnsigned(h1 + i * h2, mBits)
                val idx = (bit ushr 3).toInt()
                bits[idx] = (bits[idx].toInt() or (1 shl (bit and 7).toInt())).toByte()
            }
            count++
        }

        fun build() = BloomFilter(k, mBits, bits, count)
    }

    companion object {
        private const val PRIME = 0x100000001b3L
        private val OFFSET1 = 0xcbf29ce484222325uL.toLong()
        private val OFFSET2 = 0x84222325cbf29ce4uL.toLong()

        fun fnv1a64(data: ByteArray, offset: Long): Long {
            var h = offset
            for (b in data) {
                h = h xor (b.toLong() and 0xFF)
                h *= PRIME
            }
            return h
        }

        fun hashes(key: String): Pair<Long, Long> {
            val d = key.toByteArray(Charsets.UTF_8)
            return fnv1a64(d, OFFSET1) to (fnv1a64(d, OFFSET2) or 1L)
        }
    }
}

object CategoryPack {
    private val MAGIC = byteArrayOf('K'.code.toByte(), 'G'.code.toByte(), 'C'.code.toByte(), 'B'.code.toByte())

    fun read(input: InputStream): Map<String, BloomFilter> {
        val d = DataInputStream(input.buffered())
        val magic = ByteArray(4).also { d.readFully(it) }
        require(magic.contentEquals(MAGIC)) { "not a KGCB category pack" }
        require(d.readUnsignedByte() == 1) { "unsupported KGCB version" }
        val n = d.readUnsignedShort()
        val out = LinkedHashMap<String, BloomFilter>()
        repeat(n) {
            val name = String(ByteArray(d.readUnsignedByte()).also { d.readFully(it) }, Charsets.UTF_8)
            val k = d.readUnsignedByte()
            val m = d.readLong()
            val entries = d.readInt()
            val bytes = ByteArray(d.readInt()).also { d.readFully(it) }
            out[name] = BloomFilter(k, m, bytes, entries)
        }
        return out
    }

    fun write(filters: Map<String, BloomFilter>, output: OutputStream) {
        val d = DataOutputStream(output)
        d.write(MAGIC); d.writeByte(1); d.writeShort(filters.size)
        for ((name, f) in filters) {
            val nb = name.toByteArray(Charsets.UTF_8)
            d.writeByte(nb.size); d.write(nb)
            d.writeByte(f.k); d.writeLong(f.mBits); d.writeInt(f.entries); d.writeInt(f.bits.size); d.write(f.bits)
        }
        d.flush()
    }

    /** Convenience for tests / small lists. */
    fun build(lists: Map<String, Collection<String>>, fpr: Double = 0.001): Map<String, BloomFilter> =
        lists.mapValues { (_, domains) ->
            val norm = domains.mapNotNull { Domains.normalize(it.trimStart('.')) }.toSet()
            BloomFilter.Builder(norm.size, fpr).apply { norm.forEach(::add) }.build()
        }

    fun toBytes(filters: Map<String, BloomFilter>): ByteArray = ByteArrayOutputStream().also { write(filters, it) }.toByteArray()
}

/**
 * [CategoryLookup] over a [CategoryPack]. A host matches a category if the host or any parent
 * domain (excluding the bare TLD) is in that category's filter: list entries cover subdomains,
 * as in squidGuard/UT1 semantics. False positives (~0.1% per probe) are overridable with the
 * parent's allowDomains.
 */
class BloomCategoryLookup(private val filters: Map<String, BloomFilter>) : CategoryLookup {
    val categories: Set<String> get() = filters.keys

    override fun categoriesFor(host: String): Set<String> {
        val suffixes = Domains.suffixes(host).filter { '.' in it }.toList()
        val out = linkedSetOf<String>()
        for ((cat, f) in filters) if (suffixes.any(f::mightContain)) out += cat
        return out
    }

    companion object {
        fun from(input: InputStream) = BloomCategoryLookup(CategoryPack.read(input))
    }
}
