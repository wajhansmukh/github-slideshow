package com.kinguard.core.dns

/**
 * IPv4 + UDP framing for packets read from / written to the VpnService TUN fd.
 * The VPN only routes the virtual DNS server address, so every packet should be UDP/53;
 * anything else is dropped by the caller.
 */
object Ipv4Udp {
    data class Datagram(
        val srcAddr: ByteArray, val dstAddr: ByteArray,
        val srcPort: Int, val dstPort: Int,
        val payloadOffset: Int, val payloadLength: Int,
    )

    fun parse(pkt: ByteArray, length: Int = pkt.size): Datagram? {
        if (length < 28) return null
        val version = pkt[0].toInt() ushr 4 and 0xF
        if (version != 4) return null
        val ihl = (pkt[0].toInt() and 0xF) * 4
        if (ihl < 20 || length < ihl + 8) return null
        val totalLen = DnsMessage.u16(pkt, 2)
        if (totalLen > length || totalLen < ihl + 8) return null
        val fragment = DnsMessage.u16(pkt, 6)
        if (fragment and 0x3FFF != 0) return null // fragmented: not supported (DNS queries are tiny)
        if (pkt[9].toInt() and 0xFF != 17) return null // UDP only
        val src = pkt.copyOfRange(12, 16)
        val dst = pkt.copyOfRange(16, 20)
        val srcPort = DnsMessage.u16(pkt, ihl)
        val dstPort = DnsMessage.u16(pkt, ihl + 2)
        val udpLen = DnsMessage.u16(pkt, ihl + 4)
        if (udpLen < 8 || ihl + udpLen > totalLen) return null
        return Datagram(src, dst, srcPort, dstPort, ihl + 8, udpLen - 8)
    }

    /** Builds a reply datagram (addresses/ports swapped relative to [request]). UDP checksum 0 = none (legal on IPv4). */
    fun buildReply(request: Datagram, payload: ByteArray): ByteArray {
        val total = 20 + 8 + payload.size
        val p = ByteArray(total)
        p[0] = 0x45
        put16(p, 2, total)
        p[6] = 0x40 // don't fragment
        p[8] = 64 // TTL
        p[9] = 17
        request.dstAddr.copyInto(p, 12)
        request.srcAddr.copyInto(p, 16)
        put16(p, 10, checksum(p, 0, 20))
        put16(p, 20, request.dstPort)
        put16(p, 22, request.srcPort)
        put16(p, 24, 8 + payload.size)
        payload.copyInto(p, 28)
        return p
    }

    fun checksum(b: ByteArray, off: Int, len: Int): Int {
        var sum = 0L
        var i = off
        while (i < off + len - 1) { sum += DnsMessage.u16(b, i); i += 2 }
        if (len % 2 == 1) sum += (b[off + len - 1].toInt() and 0xFF) shl 8
        while (sum ushr 16 != 0L) sum = (sum and 0xFFFF) + (sum ushr 16)
        return sum.inv().toInt() and 0xFFFF
    }

    private fun put16(b: ByteArray, off: Int, v: Int) { b[off] = (v ushr 8).toByte(); b[off + 1] = v.toByte() }
}
